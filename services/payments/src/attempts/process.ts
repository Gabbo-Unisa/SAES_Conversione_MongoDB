import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Db, MongoClient } from 'mongodb';
import { realtimeInvalidation } from '@eventflow/event-contracts';
import { enqueue, runTransaction } from '@eventflow/mongo';
import { CircuitBreaker } from '@eventflow/service-runtime';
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
import {
  PROCESSING_LEASE_MS,
  recheckAt,
  resendWindowExpired,
  retryAt,
  startTimeLeft,
  startWindowExpired,
} from '../processing-policy';
import { announceOutcome } from './outcome';
import {
  ProviderMismatch,
  ProviderUnavailable,
  type PaymentInput,
  type PaymentProvider,
  type ProviderPayment,
} from '../providers/provider';
import type { PaymentProviders } from '../providers/registry';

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

/** Il risultato di `call`, oppure ProviderUnavailable se non arriva entro `ms`. */
async function within<T>(ms: number, call: () => Promise<T>) {
  const timer = new AbortController();
  const expired = sleep(ms, undefined, { signal: timer.signal }).then(() => {
    throw new ProviderUnavailable();
  });
  try {
    return await Promise.race([Promise.resolve().then(call), expired]);
  } finally {
    timer.abort();
  }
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
  /**
   * Un circuito per provider: quando non risponde, le chiamate falliscono subito invece di aspettare
   * il timeout, così i tentativi in coda ricevono presto il loro esito.
   */
  private readonly circuits = new Map<string, CircuitBreaker>();
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly providers: PaymentProviders,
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
      await this.record(attempt, lease, ...(await this.ask(attempt)));
    } catch (error) {
      traceFailure();
      const mismatch = error instanceof ProviderMismatch;
      // Il provider non ha creato il pagamento in tempo: il cliente lo sa subito (QA-DSP-03).
      if (
        !mismatch &&
        attempt.state === 'IN_PREPARAZIONE' &&
        !attempt.providerPaymentId &&
        startWindowExpired(attempt.createdAt, retryAt(attempt.failures))
      )
        return this.notStarted(attempt, lease);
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
    // Se il metodo del tentativo non è più configurato, serve una persona (DA_VERIFICARE).
    const provider = this.guarded(this.providers.of(attempt.provider), attempt);
    let payment = id
      ? await operation('payment.provider.retrieve', () => provider.retrieve(id))
      : await operation('payment.provider.create', () =>
          provider.create({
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
      payment = await operation('payment.provider.cancel', () => provider.cancel(paymentId));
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

  /** Il provider attraverso il suo circuito: contano come guasti solo le mancate risposte. */
  private guarded(provider: PaymentProvider, attempt: AttemptDocument) {
    let circuit = this.circuits.get(provider.name);
    if (!circuit) {
      // Stessa regola delle altre chiamate: 5 guasti di fila lo aprono per 10 secondi.
      circuit = new CircuitBreaker(`payment-provider-${provider.name}`);
      this.circuits.set(provider.name, circuit);
    }
    const breaker = circuit;
    const through = <T>(call: () => Promise<T>) =>
      breaker.run(call, { isFailure: (error) => error instanceof ProviderUnavailable });
    return {
      // Il cliente sta aspettando: per creare il pagamento c'è solo il tempo che resta.
      create: (input: PaymentInput) =>
        through(() => within(startTimeLeft(attempt.createdAt), () => provider.create(input))),
      retrieve: (id: string) => through(() => provider.retrieve(id)),
      cancel: (id: string) => through(() => provider.cancel(id)),
    };
  }

  /**
   * Il pagamento non è partito presso il provider (UC-ACQ-03, eccezione 6b): il tentativo si chiude
   * e Order annulla l'ordine, così la prenotazione torna Attiva. Se il provider l'avesse creato
   * senza rispondere, nessuno lo può pagare: la pagina riceve i dati per pagare solo da DA_PAGARE.
   * Un ordine già annullato non aspetta nessun esito: il tentativo si chiude e basta.
   */
  private notStarted(attempt: AttemptDocument, lease: string) {
    return runTransaction(this.client, async (session) => {
      const now = new Date();
      const closing = attempt.closeRequested;
      const providerPaymentId = closing ? null : `non_avviato_${attempt._id}`;
      const { matchedCount } = await this.c.attempts.updateOne(
        { _id: attempt._id, lease },
        {
          $set: {
            state: closing ? 'CHIUSO' : 'RIFIUTATO',
            providerPaymentId,
            lease: null,
            nextRunAt: now,
            updatedAt: now,
          },
          $inc: { failures: 1 },
        },
        { session },
      );
      if (!matchedCount) return;
      if (providerPaymentId)
        await announceOutcome(
          this.db,
          session,
          { ...attempt, providerPaymentId },
          'RIFIUTATO',
          now,
          true,
        );
      await enqueue(this.db, session, realtimeInvalidation('payments', attempt.orderId));
    });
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
        await announceOutcome(
          this.db,
          session,
          { ...attempt, providerPaymentId: payment.id },
          state,
          now,
        );
      if (state !== attempt.state)
        await enqueue(this.db, session, realtimeInvalidation('payments', attempt.orderId));
    });
  }
}
