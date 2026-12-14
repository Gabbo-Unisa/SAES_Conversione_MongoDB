import { randomUUID } from 'node:crypto';
import {
  currentTraceparent,
  observedJob,
  traceContext,
  validTraceparent,
  SpanKind,
  type Telemetry,
} from '@eventflow/telemetry';
import {
  connect,
  type Channel,
  type ChannelModel,
  type ConfirmChannel,
  type ConsumeMessage,
  type Options,
} from 'amqplib';
import {
  bestEffortEventTypes,
  eventEnvelopeSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';

export class PermanentMessageError extends Error {}
export const retryDelays = [5_000, 30_000, 120_000, 600_000] as const;
const brokerConnectTimeoutMs = 5_000;
const publishConfirmTimeoutMs = 5_000;
const queueMessageLimit = 10_000;
const consumerPrefetch = 4;
// La pubblicazione di una sala da 20.000 posti pesa circa 4 MB: con 1 MB finiva tra gli scarti.
const maximumMessageBytes = 8 * 1024 * 1024;
const retryJitterRatio = 0.2;
export type BrokerConfig = {
  url: string;
  namespace: string;
  consumer: string;
  routes: Record<string, readonly string[]>;
  /**
   * Consumatori dismessi: le loro code (con scarti e riprove) si cancellano a ogni apertura.
   * Nessuno le legge più: se restassero, si riempirebbero fino al massimo e da lì RabbitMQ
   * rifiuterebbe i messaggi destinati anche a loro (reject-publish), pure per chi li legge davvero.
   * Cancellare una coda che non c'è non è un errore.
   */
  retired?: readonly string[];
};

export class Broker {
  telemetry: Telemetry | undefined;
  private connection: ChannelModel | undefined;
  private channel: ConfirmChannel | undefined;
  private pending = new Map<string, { returned: boolean }>();
  private jobs = new Set<Promise<void>>();
  ready = false;
  constructor(readonly config: BrokerConfig) {
    const alive = config.retired?.find((consumer) => consumer in config.routes);
    if (alive) throw new Error(`Il consumatore ${alive} è sia attivo sia dismesso`);
  }
  get exchange() {
    return `${this.config.namespace}.events`;
  }
  queue(consumer = this.config.consumer) {
    return `${this.config.namespace}.${consumer}`;
  }
  async open(handle: (event: EventEnvelope) => Promise<void>) {
    const connection = await connect(this.config.url, { timeout: brokerConnectTimeoutMs });
    this.connection = connection;
    connection.on('error', () => {
      this.ready = false;
    });
    connection.on('close', () => {
      this.ready = false;
    });
    const channel = await connection.createConfirmChannel();
    this.channel = channel;
    channel.on('error', () => {
      this.ready = false;
    });
    channel.on('close', () => {
      this.ready = false;
    });
    channel.on('return', (message) => {
      const item = this.pending.get(message.properties.messageId ?? '');
      if (item) item.returned = true;
    });
    await this.topology(channel);
    await channel.prefetch(consumerPrefetch);
    await channel.consume(
      this.queue(),
      (message) => {
        if (!message) {
          this.ready = false;
          return;
        }
        const job = this.deliver(channel, message, handle).catch(() => {
          this.ready = false;
        });
        this.jobs.add(job);
        void job.finally(() => this.jobs.delete(job));
      },
      { noAck: false },
    );
    this.ready = true;
  }
  /**
   * Crea scambio, code e collegamenti senza cominciare a leggere: serve all'installazione, quando
   * chi leggerà non è ancora partito e i messaggi pubblicati nel frattempo devono arrivargli.
   */
  async declare() {
    const connection = await connect(this.config.url, { timeout: brokerConnectTimeoutMs });
    try {
      await this.topology(await connection.createChannel());
    } finally {
      await connection.close();
    }
  }
  private async topology(channel: Channel) {
    await channel.assertExchange(this.exchange, 'topic', { durable: true });
    for (const consumer of this.config.retired ?? []) {
      const queue = this.queue(consumer);
      for (const name of [queue, `${queue}.dlq`, ...retryDelays.map((d) => `${queue}.retry.${d}`)])
        await channel.deleteQueue(name);
    }
    for (const [consumer, types] of Object.entries(this.config.routes)) {
      const queue = this.queue(consumer);
      const args = {
        'x-queue-type': 'quorum',
        'x-overflow': 'reject-publish',
        'x-max-length': queueMessageLimit,
      };
      await channel.assertQueue(queue, { durable: true, arguments: args });
      await channel.assertQueue(`${queue}.dlq`, { durable: true, arguments: args });
      for (const type of types) await channel.bindQueue(queue, this.exchange, type);
      for (const delay of retryDelays)
        await channel.assertQueue(`${queue}.retry.${delay}`, {
          durable: true,
          arguments: {
            ...args,
            'x-message-ttl': Math.ceil(delay * (1 + retryJitterRatio)),
            'x-dead-letter-exchange': '',
            'x-dead-letter-routing-key': queue,
            'x-dead-letter-strategy': 'at-least-once',
          },
        });
    }
  }
  async publish(event: EventEnvelope) {
    const send = async () => {
      const parent = currentTraceparent() ?? validTraceparent(event.traceparent);
      try {
        await this.confirm(this.exchange, event.eventType, Buffer.from(JSON.stringify(event)), {
          messageId: event.eventId,
          // Un messaggio senza coda di destinazione è un errore, tranne gli avvisi del tempo
          // reale: se nessuna copia del BFF è collegata, possono andare persi.
          mandatory: !bestEffortEventTypes.includes(event.eventType),
          ...(parent ? { headers: { traceparent: parent } } : {}),
        });
        this.telemetry?.metrics?.message('send', 'ok', this.config.consumer);
      } catch (error) {
        this.telemetry?.metrics?.message('send', 'error', this.config.consumer);
        throw error;
      }
    };
    if (this.telemetry?.config.enabled)
      await this.telemetry.run(
        'messaging.send',
        send,
        {
          kind: SpanKind.PRODUCER,
          attributes: {
            'eventflow.consumer': this.config.consumer,
            'eventflow.event_type': event.eventType,
          },
        },
        traceContext(event.traceparent),
      );
    else await send();
  }
  private async confirm(exchange: string, route: string, body: Buffer, options: Options.Publish) {
    const channel = this.channel;
    if (!channel) throw new Error('Broker not connected');
    // A unique publish ID also distinguishes a redelivery racing the original outbox relay.
    const id = randomUUID();
    const item = { returned: false };
    this.pending.set(id, item);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Publisher confirmation timed out')),
          publishConfirmTimeoutMs,
        );
        try {
          channel.publish(
            exchange,
            route,
            body,
            {
              mandatory: true,
              ...options,
              messageId: id,
              persistent: true,
              contentType: 'application/json',
            },
            (error) => {
              clearTimeout(timer);
              if (error || item.returned) reject(error ?? new Error('Unroutable message'));
              else resolve();
            },
          );
        } catch (error) {
          clearTimeout(timer);
          reject(error);
        }
      });
    } finally {
      this.pending.delete(id);
    }
  }
  private async deliver(
    channel: ConfirmChannel,
    message: ConsumeMessage,
    handle: (event: EventEnvelope) => Promise<void>,
  ) {
    const raw = message.properties.headers?.['x-attempt'];
    const attempt = typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : 0;
    let retryParent = validTraceparent(message.properties.headers?.traceparent);
    try {
      if (message.content.length > maximumMessageBytes)
        throw new PermanentMessageError('Oversized message');
      let event: EventEnvelope;
      try {
        event = eventEnvelopeSchema.parse(JSON.parse(message.content.toString('utf8')));
      } catch {
        throw new PermanentMessageError('Invalid envelope');
      }
      retryParent ??= validTraceparent(event.traceparent);
      await observedJob(
        this.telemetry,
        'messaging.process',
        async () => {
          retryParent = currentTraceparent() ?? retryParent;
          await handle(event);
          this.telemetry?.metrics?.message('consume', 'ok', this.config.consumer);
        },
        { parent: retryParent, attempt, kind: SpanKind.CONSUMER },
      );
    } catch (error) {
      this.telemetry?.metrics?.message('consume', 'error', this.config.consumer);
      const delay = retryDelays[attempt];
      const dead = error instanceof PermanentMessageError || delay === undefined;
      const target = dead ? `${this.queue()}.dlq` : `${this.queue()}.retry.${delay}`;
      // Confirm the copy before acknowledging the original, including on the DLQ path.
      await this.confirm('', target, message.content, {
        headers: {
          'x-attempt': attempt + 1,
          ...(typeof retryParent === 'string' ? { traceparent: retryParent } : {}),
        },
        ...(!dead && delay !== undefined
          ? { expiration: String(delay + Math.floor(Math.random() * delay * retryJitterRatio)) }
          : {}),
      });
      console.warn(
        JSON.stringify({
          kind: dead ? 'message_dead_lettered' : 'message_retry',
          consumer: this.config.consumer,
          attempt: attempt + 1,
        }),
      );
      this.telemetry?.metrics?.message(dead ? 'dead' : 'retry', 'ok', this.config.consumer);
    }
    channel.ack(message);
  }
  async close() {
    this.ready = false;
    await this.connection?.close().catch(() => {});
    this.connection = undefined;
    this.channel = undefined;
    await Promise.allSettled(this.jobs);
  }
}
