import { randomUUID } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import { realtimeInvalidation, startPaymentInput } from '@eventflow/event-contracts';
import { enqueue, runTransaction } from '@eventflow/mongo';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import { currentTraceparent } from '@eventflow/telemetry';
import { collections, type AttemptDocument, type Collections } from '../collections';
import type { PaymentProviders } from '../providers/registry';
import { announceOutcome } from './outcome';

/**
 * Apre il tentativo di pagamento di un ordine, su richiesta di Order. Una richiesta ripetuta
 * ritrova lo stesso tentativo: un ordine ne ha uno solo. Il pagamento presso il provider lo crea
 * subito dopo ProcessAttempt.
 *
 * Biglietti gratuiti (UC-EVT-03: il prezzo può essere zero): non c'è nulla da pagare, quindi il
 * provider non serve e il tentativo nasce già accettato. Il resto dell'acquisto è uguale.
 */
export class StartPayment {
  private readonly c: Collections;
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly providers: PaymentProviders,
  ) {
    this.c = collections(db);
  }

  run(body: unknown) {
    const { orderId, buyerSubject, amountMinor, currency, method, ...input } = parseInput(
      startPaymentInput,
      body,
    );
    const free = amountMinor === 0;
    // Il metodo si sceglie a ogni tentativo (UC-ACQ-03, passo 2); senza scelta vale quello proposto.
    const chosen = method ?? this.providers.preferred;
    if (!this.providers.has(chosen))
      throw new ApiError(
        422,
        'PAYMENT_METHOD_UNAVAILABLE',
        'Questo metodo di pagamento non è disponibile.',
      );
    const provider = this.providers.of(chosen);
    if (!free && amountMinor < provider.minimumMinor)
      throw new ApiError(
        422,
        'PAYMENT_AMOUNT_UNSUPPORTED',
        'L’importo è troppo basso per questo metodo di pagamento.',
      );
    const deadline = new Date(input.deadline);
    return runTransaction(this.client, async (session) => {
      const now = new Date();
      const existing = await this.c.attempts.findOne({ orderId }, { session });
      if (existing) {
        // Una richiesta ripetuta ritrova il tentativo com'è (UC-ACQ-03, eccezione 3a): vale il
        // metodo scelto la prima volta, anche se ora la richiesta ne indica un altro.
        if (
          existing.buyerSubject !== buyerSubject ||
          existing.amountMinor !== amountMinor ||
          existing.currency !== currency
        )
          throw new ApiError(409, 'PAYMENT_CONFLICT', 'Questo ordine ha già un altro pagamento.');
        return { attemptId: existing._id, orderId };
      }
      const gate = await this.c.orders.findOneAndUpdate(
        { _id: orderId },
        { $set: { updatedAt: now }, $setOnInsert: { closed: false } },
        { session, upsert: true, returnDocument: 'after' },
      );
      if (!gate || gate.closed || deadline <= now)
        throw new ApiError(409, 'ORDER_CLOSED', 'Questo ordine non si può più pagare.');
      const attemptId = randomUUID();
      const attempt: AttemptDocument = {
        _id: attemptId,
        orderId,
        buyerSubject,
        amountMinor,
        currency,
        deadline,
        provider: provider.name,
        providerPaymentId: free ? `gratuito_${attemptId}` : null,
        state: free ? 'ACCETTATO' : 'IN_PREPARAZIONE',
        reviewCode: null,
        closeRequested: false,
        nextRunAt: now,
        lease: null,
        failures: 0,
        traceparent: currentTraceparent() ?? null,
        createdAt: now,
        updatedAt: now,
      };
      await this.c.attempts.insertOne(attempt, { session });
      if (free) await announceOutcome(this.db, session, attempt, 'ACCETTATO', now);
      await enqueue(this.db, session, realtimeInvalidation('payments', orderId));
      return { attemptId, orderId };
    });
  }
}
