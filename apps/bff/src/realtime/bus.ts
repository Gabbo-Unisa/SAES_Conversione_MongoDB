import { connect, type Channel, type ChannelModel, type ConsumeMessage } from 'amqplib';
import { currentTelemetry } from '@eventflow/telemetry';
import { retryDelays } from '@eventflow/messaging';
import {
  eventEnvelopeSchema,
  realtimeEventTypes,
  type RealtimeHint,
} from '@eventflow/event-contracts';
import type { AuthConfig } from '../auth/config';
import { realtimeHints, realtimeTopic } from './events';

const RECONNECT_INTERVAL_MS = 2_000;
const CONNECT_TIMEOUT_MS = 5_000;
/** Se una copia resta indietro, tiene solo gli ultimi 1000 avvisi (i più vecchi si scartano). */
const QUEUE_MESSAGE_LIMIT = 1_000;
const MAXIMUM_MESSAGE_BYTES = 64 * 1024;

/**
 * Aggiornamenti in tempo reale per i browser collegati a questa copia del BFF.
 *
 * Ogni copia ha una coda RabbitMQ tutta sua, legata all'exchange degli eventi: RabbitMQ consegna
 * ogni evento a tutte le code legate, quindi a tutte le copie. La coda è temporanea (exclusive e
 * auto-delete): nasce quando la copia si collega e sparisce quando si scollega. Prima del passo 3
 * c'era una sola coda comune e Redis ridistribuiva gli avvisi alle copie.
 *
 * Gli avvisi dicono solo «ricarica questi dati» e si consumano senza conferma: se uno va perso
 * (copia ferma, collegamento caduto), il browser si ricollega e rilegge comunque i dati. Quando il
 * collegamento cade, le connessioni dei browser si chiudono, così si ricollegano e rileggono.
 */
export class RealtimeBus {
  private readonly listeners = new Map<string, Set<() => void>>();
  private readonly disconnects = new Set<() => void>();
  // Visibili ai test, che simulano la caduta del collegamento con RabbitMQ.
  connection: ChannelModel | undefined;
  channel: Channel | undefined;
  private consuming = false;
  private legacyRemoved = false;
  private stopped = true;
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private removeMetrics: (() => void) | undefined;

  constructor(private readonly config: AuthConfig) {}
  get exchange() {
    return `${this.config.MESSAGE_NAMESPACE}.events`;
  }
  get ready() {
    return this.consuming;
  }
  private lost() {
    this.consuming = false;
    for (const close of [...this.disconnects]) close();
  }
  private readonly receive = (message: ConsumeMessage | null) => {
    // null: RabbitMQ ha cancellato la coda o il consumatore.
    if (!message) return this.lost();
    if (message.content.length > MAXIMUM_MESSAGE_BYTES) return;
    try {
      const event = eventEnvelopeSchema.parse(JSON.parse(message.content.toString('utf8')));
      for (const hint of realtimeHints(event))
        for (const notify of this.listeners.get(realtimeTopic(hint)) ?? []) notify();
    } catch {
      /* Un evento malformato o non ammesso non arriva a nessun browser. */
    }
  };
  listen(hint: RealtimeHint, notify: () => void, close: () => void) {
    const key = realtimeTopic(hint),
      listeners = this.listeners.get(key) ?? new Set<() => void>();
    listeners.add(notify);
    this.listeners.set(key, listeners);
    this.disconnects.add(close);
    return () => {
      listeners.delete(notify);
      if (!listeners.size) this.listeners.delete(key);
      this.disconnects.delete(close);
    };
  }
  onModuleInit() {
    this.removeMetrics = currentTelemetry()?.metrics?.supply(['eventflow_dependency_up'], () => [
      {
        name: 'eventflow_dependency_up',
        value: Number(this.consuming),
        attributes: { component: 'rabbitmq-realtime' },
      },
    ]);
    if (!this.config.AMQP_URL) return;
    this.stopped = false;
    this.schedule(0);
  }
  private schedule(ms: number) {
    if (!this.stopped)
      this.timer = setTimeout(() => {
        this.running = this.tick();
      }, ms);
  }
  private async tick() {
    try {
      if (!this.consuming) {
        await this.disconnect();
        await this.open();
      }
    } catch {
      this.lost();
    } finally {
      this.schedule(RECONNECT_INTERVAL_MS);
    }
  }
  private async open() {
    const connection = await connect(this.config.AMQP_URL ?? '', { timeout: CONNECT_TIMEOUT_MS });
    this.connection = connection;
    connection.on('error', () => this.lost());
    connection.on('close', () => this.lost());
    if (!this.legacyRemoved) await this.removeLegacyQueue(connection);
    const channel = await connection.createChannel();
    this.channel = channel;
    channel.on('error', () => this.lost());
    channel.on('close', () => this.lost());
    await channel.assertExchange(this.exchange, 'topic', { durable: true });
    // Nome scelto da RabbitMQ; exclusive: solo questa connessione la usa e la coda sparisce con
    // lei. drop-head: se la coda si riempie si scartano gli avvisi più vecchi, mai i nuovi eventi.
    const { queue } = await channel.assertQueue('', {
      exclusive: true,
      autoDelete: true,
      durable: false,
      arguments: { 'x-max-length': QUEUE_MESSAGE_LIMIT, 'x-overflow': 'drop-head' },
    });
    for (const type of realtimeEventTypes) await channel.bindQueue(queue, this.exchange, type);
    await channel.consume(queue, this.receive, { noAck: true });
    this.consuming = true;
  }
  /**
   * Fino al passo 3 il tempo reale aveva una coda durevole comune (<namespace>.realtime). Nessuno
   * la legge più: se restasse, si riempirebbe e RabbitMQ comincerebbe a rifiutare gli eventi
   * destinati anche a lei. Cancellare una coda che non c'è non è un errore.
   */
  private async removeLegacyQueue(connection: ChannelModel) {
    const queue = `${this.config.MESSAGE_NAMESPACE}.realtime`;
    const channel = await connection.createChannel();
    try {
      for (const name of [queue, `${queue}.dlq`, ...retryDelays.map((d) => `${queue}.retry.${d}`)])
        await channel.deleteQueue(name);
      this.legacyRemoved = true;
    } finally {
      await channel.close().catch(() => {});
    }
  }
  private async disconnect() {
    const connection = this.connection;
    this.connection = undefined;
    this.channel = undefined;
    await connection?.close().catch(() => {});
  }
  async onModuleDestroy() {
    this.removeMetrics?.();
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running?.catch(() => {});
    this.lost();
    await this.disconnect();
  }
}
