import type { Db } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import { currentTraceparent } from '@eventflow/telemetry';
import { collections } from '../collections';
import { InvalidWebhook, type PaymentProvider } from '../providers/provider';

const invalid = () => new ApiError(400, 'INVALID_WEBHOOK', 'Notifica non valida.');

/** Riceve una notifica di Stripe: controlla la firma, la mette da parte e risponde subito. */
export class ReceiveWebhook {
  constructor(
    private readonly db: Db,
    private readonly provider: PaymentProvider,
  ) {}

  async run(raw: Buffer | undefined, signature: string | undefined) {
    if (!raw || this.provider.name !== 'stripe') throw invalid();
    let pointer;
    try {
      pointer = this.provider.verifyWebhook(raw, signature);
    } catch (error) {
      if (error instanceof InvalidWebhook) throw invalid();
      throw error;
    }
    if (!pointer) return { received: true };
    const { eventId, objectId, type } = pointer;
    const now = new Date();
    // Stripe può mandare la stessa notifica più volte: si salva una volta sola.
    const saved = await collections(this.db).webhooks.findOneAndUpdate(
      { _id: eventId },
      {
        $setOnInsert: {
          objectId,
          type,
          receivedAt: now,
          processedAt: null,
          reviewCode: null,
          nextRunAt: now,
          failures: 0,
          traceparent: currentTraceparent() ?? null,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    if (saved?.objectId !== objectId || saved.type !== type) throw invalid();
    return { received: true };
  }
}
