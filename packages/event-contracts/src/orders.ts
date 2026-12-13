import { z } from 'zod';
import { MAX_EVENT_TITLE_LENGTH } from './event-content.js';
import {
  eventCurrencySchema,
  orderTotalSchema,
  TICKETS_PER_RESERVATION_LIMIT,
} from './purchase.js';
import { reservedSeatsSchema } from './reservations.js';

/** Stati dell'ordine (traccia). L'ordine nasce all'avvio del pagamento, non alla prenotazione. */
export const ORDER_STATES = ['IN_ATTESA', 'PAGATO', 'COMPLETATO', 'ANNULLATO'] as const;
export type OrderState = (typeof ORDER_STATES)[number];

/** Perché un ordine in attesa è stato annullato. */
export const ORDER_CANCEL_REASONS = [
  // Il provider ha rifiutato il pagamento (UC-ACQ-03, eccezione 6b).
  'PAGAMENTO_RIFIUTATO',
  // Il pagamento non è partito: servizio dei pagamenti non raggiungibile o importo non ammesso.
  'PAGAMENTO_NON_AVVIATO',
  // L'esito non è arrivato entro il tempo massimo di attesa (UC-ACQ-03, eccezione 6c).
  'TEMPO_SCADUTO',
] as const;
export type OrderCancelReason = (typeof ORDER_CANCEL_REASONS)[number];

/** Messaggi pubblicati da Order. */
export const ORDER_EVENTS = {
  paid: 'ordine.pagato',
  completed: 'ordine.completato',
  cancelled: 'ordine.annullato',
} as const;

/** La commissione della piattaforma è in centesimi di punto percentuale: 500 = 5,00%. */
export const BASIS_POINTS = 10_000;
export const MAX_COMMISSION_BASIS_POINTS = 9_900;

/** Aliquota della commissione: da 0% a 99%, con al massimo due decimali (UC-ADM-03). */
export const commissionRateSchema = z.number().int().min(0).max(MAX_COMMISSION_BASIS_POINTS);

/** Commissione arrotondata al centesimo più vicino; il resto va all'organizzatore. */
export function commissionOf(totalMinor: number, basisPoints: number) {
  const commissionMinor = Math.round((totalMinor * basisPoints) / BASIS_POINTS);
  return { basisPoints, commissionMinor, netMinor: totalMinor - commissionMinor };
}

const amounts = {
  currency: eventCurrencySchema,
  /** Importo lordo, aliquota applicata, commissione e ricavo netto dell'organizzatore. */
  totalMinor: orderTotalSchema,
  commissionBasisPoints: commissionRateSchema,
  commissionMinor: z.number().int().min(0),
  netMinor: z.number().int().min(0),
};
const balanced = (order: { totalMinor: number; commissionMinor: number; netMinor: number }) =>
  order.commissionMinor + order.netMinor === order.totalMinor;
const unbalanced = { message: 'Commissione e ricavo netto devono dare l’importo lordo.' };

/** Il pagamento è confermato: Ticket emette i biglietti. */
export const orderPaidSchema = z
  .strictObject({
    orderId: z.uuid(),
    reservationId: z.uuid(),
    eventId: z.uuid(),
    organizerId: z.uuid(),
    buyerSubject: z.string().min(1).max(255),
    title: z.string().min(1).max(MAX_EVENT_TITLE_LENGTH),
    items: reservedSeatsSchema,
    ...amounts,
    paidAt: z.iso.datetime(),
    payment: z.strictObject({
      attemptId: z.uuid(),
      providerPaymentId: z.string().min(1).max(255),
    }),
  })
  .refine(balanced, unbalanced);

/** Tutti i biglietti sono emessi: solo questi ordini contano nei report. */
export const orderCompletedSchema = z
  .strictObject({
    orderId: z.uuid(),
    eventId: z.uuid(),
    organizerId: z.uuid(),
    ticketCount: z.number().int().min(1).max(TICKETS_PER_RESERVATION_LIMIT),
    ...amounts,
    paidAt: z.iso.datetime(),
    completedAt: z.iso.datetime(),
  })
  .refine(balanced, unbalanced);

/** L'ordine in attesa è annullato: Payment chiude il tentativo di pagamento. */
export const orderCancelledSchema = z.strictObject({
  orderId: z.uuid(),
  reservationId: z.uuid(),
  eventId: z.uuid(),
  reason: z.enum(ORDER_CANCEL_REASONS),
});
