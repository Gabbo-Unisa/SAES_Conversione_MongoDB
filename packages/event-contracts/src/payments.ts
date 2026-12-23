import { z } from 'zod';
import { EVENT_EVENTS, eventEventTypes } from './events.js';
import { organizerEventTypes, staffEventTypes } from './identity.js';
import { NOTIFICATION_EVENTS } from './notifications.js';
import { ORDER_EVENTS } from './orders.js';
import { eventCurrencySchema, orderTotalSchema } from './purchase.js';
import { RESERVATION_EVENTS } from './reservations.js';
import { saleRoutes } from './sales.js';
import { reviewEventTypes } from './reviews.js';
import { analyticsEventTypes } from './statistics.js';
import { TICKET_EVENTS } from './tickets.js';

const subject = z.string().min(1).max(255);
const provider = z.enum(['fake', 'stripe']);
/** Il metodo di pagamento: il simulato, oppure Stripe (carta e PayPal) in modalità di prova. */
export const paymentMethodSchema = provider;
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
/** I metodi che il cliente può scegliere adesso, con quello proposto per primo. */
export const paymentMethodsSchema = z.strictObject({
  methods: z.array(provider).min(1).max(2),
  preferred: provider,
});

/** Messaggi pubblicati da Payment. */
export const PAYMENT_EVENTS = { outcome: 'pagamento.esito' } as const;

/** Chiamata sincrona Order → Payment: apre il tentativo di pagamento di un ordine. */
export const startPaymentInput = z.strictObject({
  orderId: z.uuid(),
  buyerSubject: subject,
  amountMinor: orderTotalSchema,
  currency: eventCurrencySchema,
  /** Tempo massimo di attesa dell'esito: dopo, il tentativo si chiude. */
  deadline: z.iso.datetime(),
  /** Il metodo scelto dal cliente per questo tentativo; se manca vale quello proposto. */
  method: provider.optional(),
});
export const startPaymentSchema = z.strictObject({ attemptId: z.uuid(), orderId: z.uuid() });

/**
 * L'esito di un pagamento, verificato presso il provider. Order decide che cosa farne: un esito
 * positivo arrivato dopo il tempo massimo non riapre l'ordine (UC-ACQ-03, eccezione 6c).
 */
export const paymentOutcomeSchema = z.strictObject({
  orderId: z.uuid(),
  attemptId: z.uuid(),
  outcome: z.enum(['ACCETTATO', 'RIFIUTATO']),
  provider,
  providerPaymentId: z.string().min(1).max(255),
  buyerSubject: subject,
  amountMinor: orderTotalSchema,
  currency: eventCurrencySchema,
  verifiedAt: z.iso.datetime(),
  /** Il provider non ha creato il pagamento in tempo: nessun addebito, il cliente può riprovare. */
  notStarted: z.literal(true).exactOptional(),
});
export type PaymentOutcome = z.infer<typeof paymentOutcomeSchema>;

/**
 * Code durevoli dei servizi e messaggi che ricevono. Il tempo reale del BFF non c'è: ogni copia
 * del BFF ha una sua coda temporanea (apps/bff/src/realtime/bus.ts).
 */
export const commerceRoutes = {
  // Event: esito della messa in vendita (Reservation), organizzatori (Identity) ed esito degli
  // avvisi di variazione (Notification).
  events: [...saleRoutes.events, ...organizerEventTypes, NOTIFICATION_EVENTS.alerts],
  // Identity pubblica e basta: la sua coda resta vuota.
  identity: [],
  // Reservation: posti da mettere in vendita, vendite da sospendere o riprendere (Event).
  reservations: saleRoutes.reservations,
  // Order: esito del pagamento, prenotazioni scadute, biglietti pronti.
  orders: [PAYMENT_EVENTS.outcome, RESERVATION_EVENTS.expired, TICKET_EVENTS.issued],
  // Payment: ordini annullati, di cui va chiuso il pagamento.
  payments: [ORDER_EVENTS.cancelled],
  // Ticket: ordini da trasformare in biglietti, addetti (Identity) ed eventi (servizio Event).
  tickets: [ORDER_EVENTS.paid, ...staffEventTypes, ...eventEventTypes],
  // Analytics: eventi, organizzatori, ordini completati e ingressi, per i cruscotti.
  analytics: analyticsEventTypes,
  // Review: date degli eventi e ingressi, per sapere chi può recensire (UC-CAT-02).
  reviews: reviewEventTypes,
  // Notification: ordini completati (conferma d'acquisto) ed eventi modificati (avvisi).
  notification: [ORDER_EVENTS.completed, EVENT_EVENTS.updated],
};
