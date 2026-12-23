import Stripe from 'stripe';
import { EVENT_CURRENCY } from '@eventflow/event-contracts';
import { z } from 'zod';
import {
  InvalidWebhook,
  ProviderMismatch,
  ProviderUnavailable,
  type PaymentInput,
  type PaymentProvider,
  type ProviderPayment,
  type WebhookPointer,
} from './provider';

const stripeCurrency = EVENT_CURRENCY.toLowerCase();
/**
 * Metodi offerti al cliente: carte (Visa, Mastercard, American Express…) e PayPal. Stripe propone
 * solo quelli attivi sull'account: se PayPal non è attivato, il modulo mostra solo la carta.
 */
export const stripePaymentMethods = ['card', 'paypal'] as const;
const allowedMethods = new Set<string>(stripePaymentMethods);

/** Le notifiche che dicono «lo stato di un pagamento è cambiato: rileggilo». */
const paymentEvents = new Set<string>([
  'payment_intent.succeeded',
  'payment_intent.payment_failed',
  'payment_intent.processing',
  'payment_intent.canceled',
]);

/**
 * Stripe non ha uno stato «rifiutato»: dopo un rifiuto il pagamento torna ad aspettare un altro
 * metodo e ricorda l'ultimo errore. Per la traccia invece un rifiuto chiude il tentativo
 * (UC-ACQ-03, eccezione 6b): si riprova con un ordine nuovo, sulla stessa prenotazione.
 */
function statusOf(value: Stripe.PaymentIntent): ProviderPayment['status'] {
  if (value.status === 'succeeded') return 'succeeded';
  if (value.status === 'canceled') return 'cancelled';
  if (value.status === 'processing') return 'processing';
  return value.status === 'requires_payment_method' && value.last_payment_error
    ? 'declined'
    : 'requires_action';
}

export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe';
  /** Stripe non accetta pagamenti sotto 0,50 €. */
  readonly minimumMinor = 50;
  private readonly stripe: Stripe;
  constructor(
    secretKey: string,
    private readonly webhookSecret: string,
    client?: Stripe,
  ) {
    if (!secretKey.startsWith('sk_test_'))
      throw new Error('Sono ammesse solo le chiavi di prova di Stripe');
    this.stripe =
      client ??
      new Stripe(secretKey, {
        apiVersion: '2026-09-30.endive',
        timeout: 8000,
        maxNetworkRetries: 0,
        // Con questo client il limite vale per tutta la richiesta. Quello di Node lo conta solo a
        // connessione aperta: con Stripe irraggiungibile si aspettavano oltre 20 secondi.
        httpClient: Stripe.createFetchHttpClient(),
      });
  }
  private payment(value: Stripe.PaymentIntent): ProviderPayment {
    const metadata = z
      .object({ application: z.literal('eventflow'), orderId: z.uuid(), attemptId: z.uuid() })
      .safeParse(value.metadata);
    if (
      !metadata.success ||
      !Number.isSafeInteger(value.amount) ||
      value.amount <= 0 ||
      ![
        'requires_payment_method',
        'requires_confirmation',
        'requires_action',
        'processing',
        'succeeded',
        'canceled',
      ].includes(value.status) ||
      value.livemode ||
      value.currency !== stripeCurrency ||
      value.payment_method_types.length === 0 ||
      value.payment_method_types.some((method) => !allowedMethods.has(method)) ||
      value.capture_method !== 'automatic' ||
      value.status === 'requires_capture' ||
      (value.status === 'succeeded' && value.amount_received !== value.amount)
    )
      throw new ProviderMismatch();
    const status = statusOf(value);
    return {
      id: value.id,
      orderId: metadata.data.orderId,
      attemptId: metadata.data.attemptId,
      amountMinor: value.amount,
      currency: EVENT_CURRENCY,
      status,
      ...(status === 'requires_action' && value.client_secret
        ? { clientSecret: value.client_secret }
        : {}),
    };
  }
  private async call<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof ProviderMismatch) throw error;
      throw new ProviderUnavailable();
    }
  }
  create(input: PaymentInput) {
    return this.call(async () =>
      this.payment(
        await this.stripe.paymentIntents.create(
          {
            amount: input.amountMinor,
            currency: input.currency.toLowerCase(),
            allowed_payment_method_types: [...stripePaymentMethods],
            capture_method: 'automatic',
            metadata: {
              application: 'eventflow',
              orderId: input.orderId,
              attemptId: input.attemptId,
            },
          },
          { idempotencyKey: `eventflow:payment:${input.attemptId}` },
        ),
      ),
    );
  }
  retrieve(id: string) {
    return this.call(async () => this.payment(await this.stripe.paymentIntents.retrieve(id)));
  }
  async cancel(id: string) {
    try {
      // Senza chiave di idempotenza: con la stessa chiave Stripe ripeterebbe per 24 ore anche un suo
      // errore, senza riprovare. Chiudere due volte lo stesso pagamento è già innocuo.
      return this.payment(await this.stripe.paymentIntents.cancel(id));
    } catch (error) {
      if (error instanceof ProviderMismatch) throw error;
      // Un errore non dice com'è finita: il pagamento può essere già chiuso, oppure riuscito.
      const current = await this.retrieve(id);
      // Si può ancora pagare: la chiusura va riprovata, non c'è ancora un esito da annunciare.
      if (current.status === 'declined' || current.status === 'requires_action')
        throw new ProviderUnavailable();
      return current;
    }
  }
  /**
   * Controlla la firma della notifica e ne tiene solo gli identificativi: lo stato del pagamento si
   * rilegge sempre da Stripe. Le notifiche firmate che non riguardano un pagamento si ignorano.
   */
  verifyWebhook(raw: Buffer, signature: string | undefined): WebhookPointer | null {
    try {
      if (!signature || raw.length > 1024 * 1024) throw new InvalidWebhook();
      const event = this.stripe.webhooks.constructEvent(raw, signature, this.webhookSecret, 300);
      if (event.livemode !== false || event.account || !/^evt_[A-Za-z0-9]+$/.test(event.id))
        throw new InvalidWebhook();
      if (!paymentEvents.has(event.type)) return null;
      const object = z
        .object({
          id: z.string().regex(/^pi_[A-Za-z0-9]{1,250}$/),
          object: z.literal('payment_intent'),
          livemode: z.literal(false),
        })
        .parse(event.data.object);
      return { eventId: event.id, objectId: object.id, type: event.type };
    } catch {
      throw new InvalidWebhook();
    }
  }
}
