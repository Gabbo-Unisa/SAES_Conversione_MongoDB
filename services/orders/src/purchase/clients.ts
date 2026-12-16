import { z } from 'zod';
import {
  reservationOutcomeSchema,
  reservationPaymentSchema,
  startPaymentSchema,
  type ConfirmedEvent,
  type ReservationOutcome,
  type startPaymentInput,
} from '@eventflow/event-contracts';
import { ApiError, CircuitBreaker, type ClientCredentials } from '@eventflow/service-runtime';

const REQUEST_TIMEOUT_MS = 5000;
const errorSchema = z.object({ code: z.string(), message: z.string() });

/**
 * Chiamata sincrona a un altro servizio, con il token di Order. I rifiuti (4xx) arrivano a chi
 * chiama così come sono; tutto il resto diventa «non disponibile, riprova». Se il servizio non
 * risponde più, il Circuit Breaker apre il circuito e le chiamate falliscono subito con lo stesso
 * messaggio, senza aspettare il timeout.
 */
async function call<T>(
  breaker: CircuitBreaker,
  credentials: ClientCredentials,
  url: URL,
  body: unknown,
  answer: z.ZodType<T>,
  unavailable: () => ApiError,
): Promise<T> {
  let response: Response;
  let data: unknown;
  try {
    // Il token si chiede fuori dal circuito: se Identity non risponde non deve aprire quello di
    // Reservation o Payment.
    const token = await credentials.token();
    ({ response, data } = await breaker.run(async () => {
      const reply = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const content: unknown = await reply.json();
      // Un 5xx è un guasto del servizio e conta per il circuito; un 4xx è una risposta valida. Il 503
      // è il servizio che dice che un'altra cosa non funziona: non apre il circuito.
      if (reply.status >= 500 && reply.status !== 503) throw unavailable();
      return { response: reply, data: content };
    }));
  } catch {
    throw unavailable();
  }
  if (response.ok) {
    const result = answer.safeParse(data);
    if (result.success) return result.data;
    throw unavailable();
  }
  const refusal = errorSchema.safeParse(data);
  if (refusal.success && [404, 409, 422].includes(response.status))
    throw new ApiError(response.status, refusal.data.code, refusal.data.message);
  throw unavailable();
}

/** «Stato prenotazione» nel diagramma: Reservation decide di chi sono i posti. */
export class ReservationsClient {
  private readonly breaker = new CircuitBreaker('reservations');

  constructor(
    private readonly url: string,
    private readonly credentials: ClientCredentials,
  ) {}

  startPayment(
    reservationId: string,
    orderId: string,
    buyerSubject: string,
    event: ConfirmedEvent,
  ) {
    return this.post(
      `/internal/reservations/${reservationId}/payment`,
      { orderId, buyerSubject, event },
      reservationPaymentSchema,
    );
  }

  settle(reservationId: string, outcome: ReservationOutcome) {
    return this.post(
      `/internal/reservations/${reservationId}/payment-outcome`,
      outcome,
      reservationOutcomeSchema,
    );
  }

  private post<T>(path: string, body: unknown, answer: z.ZodType<T>) {
    return call(
      this.breaker,
      this.credentials,
      new URL(path, this.url),
      body,
      answer,
      () =>
        new ApiError(
          503,
          'RESERVATIONS_UNAVAILABLE',
          'Le prenotazioni non sono raggiungibili in questo momento. Riprova tra poco.',
        ),
    );
  }
}

/** Payment: apre il tentativo di pagamento di un ordine. */
export class PaymentsClient {
  private readonly breaker = new CircuitBreaker('payments');

  constructor(
    private readonly url: string,
    private readonly credentials: ClientCredentials,
  ) {}

  start(input: z.infer<typeof startPaymentInput>) {
    return call(
      this.breaker,
      this.credentials,
      new URL('/internal/payment-attempts', this.url),
      input,
      startPaymentSchema,
      () =>
        new ApiError(503, 'PAYMENTS_UNAVAILABLE', 'I pagamenti non sono raggiungibili. Riprova.'),
    );
  }
}
