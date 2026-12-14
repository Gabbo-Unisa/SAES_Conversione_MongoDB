import { currentTelemetry, observedJob, traceFailure, type Telemetry } from '@eventflow/telemetry';

const retryDelaysMs = [5_000, 30_000, 120_000];
const maxAttempts = retryDelaysMs.length + 1;
const jobLeaseSeconds = 60;
const workerPollIntervalMs = 500;
type Send = (id: string) => Promise<'SENT' | 'SKIPPED'>;
export type MailJob = {
  id: string;
  lease: string;
  attempts: number;
  traceparent: string | null;
  /** Le attese tra i tentativi di questo invio, se diverse da quelle solite. */
  retryDelaysMs?: readonly number[];
};

/** Tentativi e attese delle email. */
export const mailDelivery = { retryDelaysMs, maxAttempts, jobLeaseSeconds } as const;

/**
 * Quello che serve al MailWorker: prendere un invio da fare (claim) e chiuderlo (settle).
 * Lo fa la coda di Notification su MongoDB (services/notification/src/queue.ts).
 */
export interface MailJobs {
  claim(): Promise<MailJob | undefined>;
  settle(job: MailJob, result?: 'SENT' | 'SKIPPED'): Promise<void>;
}

export class MailWorker {
  private telemetry: Telemetry | undefined;
  private stopped = true;
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly queue: MailJobs,
    private readonly send: Send,
    private readonly enabled = true,
  ) {}

  onModuleInit() {
    if (!this.enabled) return;
    this.telemetry = currentTelemetry();
    this.stopped = false;
    this.schedule();
  }

  private schedule(delayMs = workerPollIntervalMs) {
    if (!this.stopped)
      this.timer = setTimeout(() => {
        this.running = this.tick();
      }, delayMs);
  }

  private async tick() {
    // Finché c'è da spedire si va avanti senza pause: gli avvisi di un evento sono tanti.
    let next = workerPollIntervalMs;
    try {
      const job = await this.queue.claim();
      if (!job) return;
      next = 0;
      await observedJob(
        this.telemetry,
        'mail.delivery',
        async () => {
          const result = await this.send(job.id).catch(() => {
            traceFailure();
            return undefined;
          });
          await this.queue.settle(job, result);
          this.telemetry?.metrics?.delivery(
            result === 'SENT'
              ? 'sent'
              : result === 'SKIPPED'
                ? 'skipped'
                : job.attempts > (job.retryDelaysMs ?? retryDelaysMs).length
                  ? 'dead'
                  : 'retry',
          );
          if (!result)
            console.warn(
              JSON.stringify({
                kind: 'mail_delivery_failed',
                jobId: job.id,
                attempt: job.attempts,
              }),
            );
        },
        { parent: job.traceparent, attempt: job.attempts - 1 },
      );
    } catch {
      this.telemetry?.metrics?.delivery('queue_error');
      console.warn(JSON.stringify({ kind: 'mail_queue_unavailable' }));
    } finally {
      this.schedule(next);
    }
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }
}
