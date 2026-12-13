import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { ProcessAttempt } from './attempts/process';
import type { ProcessWebhooks } from './webhooks/process';

const MAX_ATTEMPTS_PER_PASS = 20;
const INTERVAL_MS = 1_000;

/** Ogni secondo elabora le notifiche ricevute e i tentativi da ricontrollare. */
export class Reconciler implements OnModuleInit, OnModuleDestroy {
  private stopped = true;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> = Promise.resolve();
  constructor(
    private readonly attempts: ProcessAttempt,
    private readonly webhooks: ProcessWebhooks,
  ) {}

  onModuleInit() {
    this.start();
  }
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.schedule(0);
  }
  private schedule(delay: number) {
    if (!this.stopped)
      this.timer = setTimeout(() => {
        this.running = this.tick();
      }, delay);
  }
  private async tick() {
    try {
      await this.webhooks.run();
      for (let i = 0; i < MAX_ATTEMPTS_PER_PASS && !this.stopped; i++)
        if (!(await this.attempts.run())) break;
    } catch {
      console.warn(JSON.stringify({ kind: 'payment_reconciliation_unavailable' }));
    } finally {
      this.schedule(INTERVAL_MS);
    }
  }
  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }
  async onModuleDestroy() {
    await this.stop();
  }
}
