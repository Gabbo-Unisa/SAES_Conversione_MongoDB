import type { Db } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import { collections, type AttemptDocument, type Collections } from '../collections';
import type { PaymentProviders } from '../providers/registry';
import { matches, type ProcessAttempt } from './process';

const isPayable = (attempt: AttemptDocument) =>
  !attempt.closeRequested && attempt.deadline > new Date();

/** Lo stato del pagamento per chi ha fatto l'ordine, con quello che serve alla pagina per pagare. */
export class ReadPayment {
  private readonly c: Collections;
  constructor(
    db: Db,
    private readonly providers: PaymentProviders,
    private readonly processor: ProcessAttempt,
    private readonly publishableKey?: string,
  ) {
    this.c = collections(db);
  }

  async owned(orderId: string, buyerSubject: string) {
    const attempt = await this.c.attempts.findOne({ orderId, buyerSubject });
    if (!attempt) throw new ApiError(404, 'NOT_FOUND', 'Pagamento non trovato.');
    return attempt;
  }

  async run(orderId: string, buyerSubject: string) {
    const attempt = await this.owned(orderId, buyerSubject);
    const result = {
      attemptId: attempt._id,
      orderId,
      provider: attempt.provider,
      state: attempt.state,
      amountMinor: attempt.amountMinor,
      currency: attempt.currency,
      deadline: attempt.deadline.toISOString(),
      canPay: false,
      clientSecret: null as string | null,
      publishableKey: attempt.provider === 'stripe' ? (this.publishableKey ?? null) : null,
    };
    const { providerPaymentId } = attempt;
    if (
      attempt.state !== 'DA_PAGARE' ||
      !providerPaymentId ||
      !isPayable(attempt) ||
      !this.providers.has(attempt.provider)
    )
      return result;
    const provider = this.providers.of(attempt.provider);
    const payment = await provider.retrieve(providerPaymentId).catch(async () => {
      await this.processor.wake(attempt._id);
      throw new ApiError(
        503,
        'PROVIDER_UNAVAILABLE',
        'Verifico lo stato del pagamento. Non pagare di nuovo.',
      );
    });
    // Il tempo si ricontrolla dopo la risposta del provider, che può essere lenta.
    result.canPay =
      matches(attempt, payment) && payment.status === 'requires_action' && isPayable(attempt);
    if (result.canPay) result.clientSecret = payment.clientSecret ?? null;
    else await this.processor.wake(attempt._id);
    return result;
  }
}
