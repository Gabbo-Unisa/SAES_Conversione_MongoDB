import type { ClientSession, Db } from 'mongodb';
import { message, PAYMENT_EVENTS, paymentOutcomeSchema } from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';
import type { AttemptDocument } from '../collections';

/** Annuncia a Order l'esito definitivo di un tentativo, nella transazione che lo salva. */
export function announceOutcome(
  db: Db,
  session: ClientSession,
  attempt: AttemptDocument,
  outcome: 'ACCETTATO' | 'RIFIUTATO',
  now: Date,
  notStarted = false,
) {
  return enqueue(
    db,
    session,
    message(
      'payments',
      PAYMENT_EVENTS.outcome,
      attempt.orderId,
      1,
      paymentOutcomeSchema.parse({
        orderId: attempt.orderId,
        attemptId: attempt._id,
        outcome,
        provider: attempt.provider,
        providerPaymentId: attempt.providerPaymentId,
        buyerSubject: attempt.buyerSubject,
        amountMinor: attempt.amountMinor,
        currency: attempt.currency,
        verifiedAt: now.toISOString(),
        ...(notStarted ? { notStarted } : {}),
      }),
    ),
  );
}
