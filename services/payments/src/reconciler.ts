import { setTimeout as sleep } from 'node:timers/promises';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { ProcessAttempt } from './attempts/process';
import type { ProcessWebhooks } from './webhooks/process';

/** Quanti tentativi si controllano insieme. */
const PARALLEL_CHECKS = 5;
const INTERVAL_MS = 1_000;

/**
 * Elabora le notifiche ricevute e i tentativi da ricontrollare. Le corsie sono indipendenti: chi
 * aspetta un provider lento non tiene fermi gli altri pagamenti, nemmeno quelli arrivati dopo. Una
 * corsia senza nulla da fare guarda di nuovo dopo un secondo.
 */
export class Reconciler implements OnModuleInit, OnModuleDestroy {
  private running: AbortController | undefined;
  private lanes: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly attempts: ProcessAttempt,
    private readonly webhooks: ProcessWebhooks,
  ) {}

  onModuleInit() {
    this.start();
  }
  start() {
    if (this.running) return;
    const { signal } = (this.running = new AbortController());
    this.lanes = Promise.all([
      this.lane(signal, async () => {
        await this.webhooks.run();
        return false;
      }),
      // Ogni tentativo è di una sola corsia alla volta: run lo prenota in modo indivisibile.
      ...Array.from({ length: PARALLEL_CHECKS }, () =>
        this.lane(signal, () => this.attempts.run()),
      ),
    ]);
  }
  /** Ripete `work` finché c'è altro da fare, poi aspetta il prossimo giro. */
  private async lane(signal: AbortSignal, work: () => Promise<boolean>) {
    while (!signal.aborted) {
      let more = false;
      try {
        more = await work();
      } catch {
        console.warn(JSON.stringify({ kind: 'payment_reconciliation_unavailable' }));
      }
      if (!more) await sleep(INTERVAL_MS, undefined, { signal }).catch(() => undefined);
    }
  }
  /** Non prende altro lavoro e aspetta le corsie che stanno finendo il loro. */
  async stop() {
    this.running?.abort();
    this.running = undefined;
    await this.lanes;
  }
  async onModuleDestroy() {
    await this.stop();
  }
}
