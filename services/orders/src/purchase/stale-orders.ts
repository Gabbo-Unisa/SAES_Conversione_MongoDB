import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Db, MongoClient } from 'mongodb';
import { collections } from '../collections';
import { abandon } from './abandon';
import type { ReservationsClient } from './clients';

const BATCH = 50;
const INTERVAL_MS = 30_000;
/** Ben oltre il limite per pagare: prima di allora ci pensano l'esito o la scadenza. */
const STALE_AFTER_MS = 2 * 60_000;

/**
 * Rete di sicurezza: chiude gli ordini rimasti In attesa dopo il tempo massimo. Succede se Order si
 * ferma a metà di un pagamento non partito, o se un messaggio si perde. Può girare in più copie del
 * servizio: chi arriva secondo trova l'ordine già chiuso.
 */
export class StaleOrders implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StaleOrders.name);
  private stopped = true;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly reservations: ReservationsClient,
    private readonly automatic: boolean,
  ) {}

  async sweep() {
    const due = await collections(this.db)
      .orders.find(
        {
          state: 'IN_ATTESA',
          paymentDeadline: { $lte: new Date(Date.now() - STALE_AFTER_MS) },
        },
        { projection: { _id: 1, reservationId: 1 } },
      )
      .limit(BATCH)
      .toArray();
    let failed = 0;
    for (const order of due)
      try {
        await abandon(this.db, this.client, this.reservations, order);
      } catch {
        // Un ordine che non si riesce a chiudere non deve fermare gli altri.
        failed++;
      }
    if (failed) throw new Error(`${failed} ordini non si sono chiusi`);
  }

  private schedule() {
    this.timer = setTimeout(() => {
      this.running = this.sweep()
        .catch(() => this.logger.warn('Ordini in attesa non chiusi: si riprova al prossimo giro.'))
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
