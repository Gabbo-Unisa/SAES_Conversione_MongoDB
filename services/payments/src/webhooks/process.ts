import type { Db } from 'mongodb';
import {
  currentTelemetry,
  linkTrace,
  observedJob,
  operation,
  traceFailure,
  type Telemetry,
} from '@eventflow/telemetry';
import { matches, type ProcessAttempt } from '../attempts/process';
import { collections, type Collections, type WebhookDocument } from '../collections';
import { retryAt } from '../processing-policy';
import { ProviderMismatch } from '../providers/provider';
import type { PaymentProviders } from '../providers/registry';

const MAX_WEBHOOKS_PER_PASS = 20;
/** Dopo questi errori la notifica si mette da parte: il tentativo si ricontrolla comunque da solo. */
const MAX_FAILURES = 7;

/**
 * Una notifica non decide nulla: dice solo quale tentativo ricontrollare subito. Se si perde, lo
 * stesso controllo avviene comunque, qualche secondo più tardi.
 */
export class ProcessWebhooks {
  private readonly c: Collections;
  private telemetry: Telemetry | undefined;
  constructor(
    db: Db,
    private readonly providers: PaymentProviders,
    private readonly attempts: ProcessAttempt,
  ) {
    this.c = collections(db);
  }
  onModuleInit() {
    this.telemetry = currentTelemetry();
  }

  async run() {
    const pending = await this.c.webhooks
      .find({ processedAt: null, nextRunAt: { $lte: new Date() } })
      .sort({ nextRunAt: 1, _id: 1 })
      .limit(MAX_WEBHOOKS_PER_PASS)
      .toArray();
    for (const webhook of pending)
      await observedJob(
        this.telemetry ?? currentTelemetry(),
        'payment.webhook',
        () => this.process(webhook),
        { parent: webhook.traceparent, attempt: webhook.failures },
      );
  }

  private async process(webhook: WebhookDocument) {
    try {
      const attempt = await this.attemptOf(webhook.objectId);
      if (!attempt || attempt.provider !== 'stripe') throw new ProviderMismatch();
      linkTrace(attempt.traceparent);
      // Prima si sveglia il tentativo, poi si chiude la notifica: svegliarlo due volte è innocuo.
      await this.attempts.wake(attempt._id);
      await this.c.webhooks.updateOne({ _id: webhook._id }, { $set: { processedAt: new Date() } });
    } catch (error) {
      traceFailure();
      const mismatch = error instanceof ProviderMismatch;
      const review = mismatch || webhook.failures >= MAX_FAILURES;
      await this.c.webhooks.updateOne(
        { _id: webhook._id, processedAt: null },
        {
          $set: {
            nextRunAt: retryAt(webhook.failures),
            ...(review
              ? {
                  processedAt: new Date(),
                  reviewCode: mismatch ? 'UNKNOWN_OR_MISMATCHED_PAYMENT' : 'RETRY_LIMIT',
                }
              : {}),
          },
          $inc: { failures: 1 },
        },
      );
    }
  }

  private async attemptOf(providerPaymentId: string) {
    const known = await this.c.attempts.findOne({ providerPaymentId });
    if (known) return known;
    // La notifica può arrivare prima che il tentativo abbia salvato il suo pagamento.
    const payment = await operation('payment.provider.retrieve', () =>
      this.providers.of('stripe').retrieve(providerPaymentId),
    );
    const attempt = await this.c.attempts.findOne({ _id: payment.attemptId });
    if (attempt && !matches(attempt, payment)) throw new ProviderMismatch();
    return attempt;
  }
}
