import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Db, MongoClient } from 'mongodb';
import { enqueue, runTransaction } from '@eventflow/mongo';
import { collections } from '../collections';
import { configurationSchema, storedView } from '../events/configuration';
import { changeRequest } from './change';

const BATCH = 20;
const INTERVAL_MS = 60_000;
/** RabbitMQ ritenta un messaggio per circa 13 minuti, poi lo scarta: prima di allora si aspetta. */
export const RESEND_AFTER_MS = 15 * 60_000;

/**
 * Rete di sicurezza: se la risposta di Reservation a una modifica non arriva, si ripete la domanda.
 * Senza, un messaggio scartato lascerebbe l'evento in attesa per sempre, e il gestore non potrebbe
 * più cambiarlo. Ripetere non fa danni: Reservation decide ogni modifica una volta sola e, se l'ha
 * già decisa, ridà la stessa risposta.
 */
export class StaleChanges implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StaleChanges.name);
  private stopped = true;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly automatic: boolean,
  ) {}

  async sweep(now = new Date()) {
    const before = new Date(+now - RESEND_AFTER_MS);
    const due = {
      'saleChange.state': 'PENDING' as const,
      'saleChange.requestedAt': { $lte: before },
      $or: [
        { 'saleChange.resentAt': { $exists: false } },
        { 'saleChange.resentAt': { $lte: before } },
      ],
    };
    const { events } = collections(this.db);
    const stale = await events
      .find(due, { projection: { _id: 1 } })
      .limit(BATCH)
      .toArray();
    let failed = 0;
    for (const { _id } of stale)
      try {
        await this.resend({ ...due, _id }, now);
      } catch {
        // Un evento che non si riesce a riprendere non deve fermare gli altri.
        failed++;
      }
    if (failed) throw new Error(`${failed} modifiche non sono ripartite`);
  }

  private resend(filter: { _id: string }, now: Date) {
    return runTransaction(this.client, async (session) => {
      const { events, pendingLayouts } = collections(this.db);
      // Il filtro si ripete qui: un'altra copia del servizio, o la risposta, può essere arrivata prima.
      const event = await events.findOneAndUpdate(
        filter,
        { $set: { 'saleChange.resentAt': now } },
        { session, returnDocument: 'after' },
      );
      if (!event?.saleChange?.next) return;
      const { next, version } = event.saleChange;
      const pending = await pendingLayouts.findOne({ _id: event._id }, { session });
      if (!pending) throw new Error('Manca la disposizione dei posti da applicare');
      const configuration = configurationSchema.parse({
        ...storedView(next.configuration),
        ...(pending.layout ? { layout: pending.layout } : {}),
      });
      const { request } = changeRequest(event, next.title, configuration, version);
      await enqueue(this.db, session, request);
    });
  }

  private schedule() {
    this.timer = setTimeout(() => {
      this.running = this.sweep()
        .catch(() => this.logger.warn('Modifiche in attesa non ripartite: si riprova.'))
        .finally(() => {
          if (!this.stopped) this.schedule();
        });
    }, INTERVAL_MS);
    this.timer.unref();
  }

  onModuleInit() {
    if (!this.automatic) return;
    this.stopped = false;
    this.schedule();
  }
  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }
}
