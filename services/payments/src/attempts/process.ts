import { randomUUID } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import {
  message,
  PAYMENT_EVENTS,
  paymentOutcomeSchema,
  realtimeInvalidation,
} from '@eventflow/event-contracts';
import { enqueue, runTransaction } from '@eventflow/mongo';
import {
  currentTelemetry,
  observedJob,
  operation,
  traceFailure,
  type Telemetry,
} from '@eventflow/telemetry';
import {
  collections,
  OPEN_ATTEMPT_STATES,
  type AttemptDocument,
  type AttemptState,
  type Collections,
} from '../collections';
import { PROCESSING_LEASE_MS, recheckAt, resendWindowExpired, retryAt } from '../processing-policy';
import {
  ProviderMismatch,
  type PaymentProvider,
  type ProviderPayment,
} from '../providers/provider';

/** Il pagamento del provider è proprio quello di questo tentativo, con lo stesso importo. */
export function matches(attempt: AttemptDocument, payment: ProviderPayment) {
  return (
    payment.attemptId === attempt._id &&
    payment.orderId === attempt.orderId &&
    payment.amountMinor === attempt.amountMinor &&
    payment.currency === attempt.currency &&
    (!attempt.providerPaymentId || attempt.providerPaymentId === payment.id)
  );
}

/** Il pagamento non si può più fare: ordine annullato, o tempo massimo passato. */
const isClosing = (attempt: AttemptDocument) =>
  attempt.closeRequested || attempt.deadline <= new Date();

/**
 * Porta avanti i tentativi aperti confrontandoli con il provider: lo stato si legge sempre da lui,
 * mai dalla notifica né dalla pagina del cliente. Ogni passo si può ripetere senza doppi effetti.
 */
export class ProcessAttempt {
  private readonly c: Collections;
  private telemetry: Telemetry | undefined;
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly provider: PaymentProvider,
  ) {
    this.c = collections(db);
  }
  onModuleInit() {
    this.telemetry = currentTelemetry();
  }

  /** Controlla un tentativo (quello indicato, o il più urgente). false se non c'è nulla da fare. */
  async run(id?: string) {
    const now = new Date();
    const lease = randomUUID();
    // Prenotare il tentativo è un'operazione indivisibile: due copie non prendono mai lo stesso.
    const attempt = await this.c.attempts.findOneAndUpdate(
      {
        ...(id ? { _id: id } : {}),
        state: { $in: OPEN_ATTEMPT_STATES },
        nextRunAt: { $lte: now },
      },
      { $set: { lease, nextRunAt: new Date(+now + PROCESSING_LEASE_MS) } },
      { sort: { nextRunAt: 1, _id: 1 }, returnDocument: 'after' },
    );
    if (!attempt) return false;
    await observedJob(
      this.telemetry ?? currentTelemetry(),
      'payment.process',
      () => this.check(attempt, lease),
      {
        parent: attempt.traceparent,
        attempt: attempt.state === 'IN_PREPARAZIONE' ? 0 : Math.max(1, attempt.failures),
      },
    );
    return true;
  }

  /** Qualcosa è cambiato presso il provider: il tentativo va ricontrollato subito. */
  async wake(id: string) {
    // Si toglie anche la prenotazione: chi lo stava controllando ha letto uno stato ormai vecchio.
    await this.c.attempts.updateOne(
      { _id: id, state: { $in: OPEN_ATTEMPT_STATES } },
      { $set: { nextRunAt: new Date(0), lease: null } },
    );
  }

  private async check(attempt: AttemptDocument, lease: string) {
    try {
      if (attempt.provider !== this.provider.name) throw new ProviderMismatch();
      await this.record(attempt, lease, ...(await this.ask(attempt)));
    } catch (error) {
      traceFailure();
      const mismatch = error instanceof ProviderMismatch;
      await this.c.attempts.updateOne(
        { _id: attempt._id, lease },
        {
          $set: {
            lease: null,
            nextRunAt: retryAt(attempt.failures),
            updatedAt: new Date(),
            ...(mismatch
              ? { state: 'DA_VERIFICARE' as const, reviewCode: 'PROVIDER_BINDING_MISMATCH' }
              : {}),
          },
          $inc: { failures: 1 },
        },
      );
      if (mismatch)
        console.warn(JSON.stringify({ kind: 'payment_review_required', attemptId: attempt._id }));
    }
  }

  /** Crea o rilegge il pagamento presso il provider, e lo chiude se non si può più fare. */
  private async ask(attempt: AttemptDocument): Promise<[ProviderPayment, AttemptState]> {
    const id = attempt.providerPaymentId;
    // Oltre questo tempo il provider non riconosce più una creazione ripetuta.
    if (!id && resendWindowExpired(attempt.createdAt)) throw new ProviderMismatch();
    let payment = id
      ? await operation('payment.provider.retrieve', () => this.provider.retrieve(id))
      : await operation('payment.provider.create', () =>
          this.provider.create({
            attemptId: attempt._id,
            orderId: attempt.orderId,
            amountMinor: attempt.amountMinor,
            currency: attempt.currency,
          }),
        );
    if (!matches(attempt, payment)) throw new ProviderMismatch();
    const declined = payment.status === 'declined';
    if (declined || (payment.status === 'requires_action' && isClosing(attempt))) {
      const paymentId = payment.id;
      // La chiusura può incrociarsi con il pagamento: vale quello che risponde il provider.
      payment = await operation('payment.provider.cancel', () => this.provider.cancel(paymentId));
      if (!matches(attempt, payment)) throw new ProviderMismatch();
    }
    switch (payment.status) {
      case 'succeeded':
        return [payment, 'ACCETTATO'];
      case 'processing':
        return [payment, 'IN_ELABORAZIONE'];
      case 'requires_action':
        return [payment, 'DA_PAGARE'];
      case 'declined':
        return [payment, 'RIFIUTATO'];
      case 'cancelled':
        return [payment, !declined && isClosing(attempt) ? 'CHIUSO' : 'RIFIUTATO'];
    }
  }

  /** Salva lo stato e, se è un esito definitivo, lo annuncia a Order nella stessa transazione. */
  private record(
    attempt: AttemptDocument,
    lease: string,
    payment: ProviderPayment,
    state: AttemptState,
  ) {
    return runTransaction(this.client, async (session) => {
      const now = new Date();
      const { matchedCount } = await this.c.attempts.updateOne(
        { _id: attempt._id, lease },
        {
          $set: {
            state,
            providerPaymentId: payment.id,
            failures: 0,
            nextRunAt: recheckAt(attempt.deadline),
            lease: null,
            updatedAt: now,
          },
        },
        { session },
      );
      // Nel frattempo il tentativo è stato svegliato o ripreso da un'altra copia: decide lei.
      if (!matchedCount) return;
      if (state === 'ACCETTATO' || state === 'RIFIUTATO')
        await enqueue(
          this.db,
          session,
          message(
            'payments',
            PAYMENT_EVENTS.outcome,
            attempt.orderId,
            1,
            paymentOutcomeSchema.parse({
              orderId: attempt.orderId,
              attemptId: attempt._id,
              outcome: state,
              provider: attempt.provider,
              providerPaymentId: payment.id,
              buyerSubject: attempt.buyerSubject,
              amountMinor: attempt.amountMinor,
              currency: attempt.currency,
              verifiedAt: now.toISOString(),
            }),
          ),
        );
      if (state !== attempt.state)
        await enqueue(this.db, session, realtimeInvalidation('payments', attempt.orderId));
    });
  }
}
