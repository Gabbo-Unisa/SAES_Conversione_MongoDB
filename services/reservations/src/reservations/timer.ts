import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Db } from 'mongodb';
import { collections } from '../collections';
import type { ReservationLifecycle } from './lifecycle';
import { overdueFilter } from './state';

const BATCH = 50;
const INTERVAL_MS = 5_000;

/**
 * Il Timer della traccia (UC-ACQ-04): ogni 5 secondi fa scadere le prenotazioni fuori tempo. Può
 * girare in più copie del servizio: chi arriva secondo trova la prenotazione già scaduta.
 */
export class ReservationTimer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReservationTimer.name);
  private stopped = true;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(
    private readonly db: Db,
    private readonly lifecycle: ReservationLifecycle,
    private readonly automatic: boolean,
  ) {}

  async sweep() {
    for (;;) {
      const due = await collections(this.db)
        .reservations.find(overdueFilter(new Date()), { projection: { _id: 1 } })
        .limit(BATCH)
        .toArray();
      let failed = 0;
      for (const { _id } of due)
        try {
          await this.lifecycle.expire(_id);
        } catch {
          // Una prenotazione che non si riesce a chiudere non deve fermare le altre.
          failed++;
        }
      if (failed) throw new Error(`${failed} prenotazioni non sono scadute`);
      if (due.length < BATCH) return;
    }
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.schedule();
  }

  private schedule() {
    this.timer = setTimeout(() => {
      this.running = this.sweep()
        .catch(() => this.logger.warn('Scadenza non riuscita: si riprova al prossimo giro.'))
        .finally(() => {
          if (!this.stopped) this.schedule();
        });
    }, INTERVAL_MS);
    this.timer.unref();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  onModuleInit() {
    if (this.automatic) this.start();
  }
  onModuleDestroy() {
    return this.stop();
  }
}
