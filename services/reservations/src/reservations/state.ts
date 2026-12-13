import type { Filter } from 'mongodb';
import type { ReservationDocument, SaleDocument } from '../collections';
import { eventFacts } from '../sales/state';

/**
 * Fuori tempo (UC-ACQ-04): una prenotazione Attiva oltre la sua scadenza, oppure In pagamento
 * senza esito oltre l'attesa massima. Resta solo da registrarlo, e lo fa chi arriva per primo: il
 * Timer oppure un altro cliente che vuole quei posti.
 */
export const overdueFilter = (now: Date): Filter<ReservationDocument> => ({
  $or: [
    { state: 'ATTIVA', expiresAt: { $lte: now } },
    { state: 'IN_PAGAMENTO', 'payment.deadline': { $lte: now } },
  ],
});

export function isOverdue(reservation: ReservationDocument, now: Date) {
  if (reservation.state === 'ATTIVA') return reservation.expiresAt <= now;
  if (reservation.state === 'IN_PAGAMENTO')
    return !!reservation.payment && reservation.payment.deadline <= now;
  return false;
}

/**
 * La prenotazione come la vede il cliente, con i dati attuali dell'evento (`event`) e quelli che
 * aveva confermato prenotando (`confirmed`): se sono diversi, la pagina mostra la variazione.
 */
export function reservationView(
  reservation: ReservationDocument,
  sale: SaleDocument | null | undefined,
  now: Date,
) {
  if (!sale) throw new Error('Prenotazione di un evento che non è in vendita');
  // Attiva ma fuori tempo: è già scaduta, anche se il Timer non è ancora passato. In pagamento
  // invece si aspetta: un esito positivo arrivato in tempo può ancora concludere l'acquisto.
  const expired = reservation.state === 'ATTIVA' && isOverdue(reservation, now);
  return {
    id: reservation._id,
    eventId: reservation.eventId,
    title: sale.title,
    event: eventFacts(sale),
    confirmed: reservation.confirmed
      ? { ...reservation.confirmed, startsAt: reservation.confirmed.startsAt.toISOString() }
      : null,
    state: expired ? ('SCADUTA' as const) : reservation.state,
    currency: reservation.currency,
    totalMinor: reservation.totalMinor,
    items: reservation.items,
    createdAt: reservation.createdAt.toISOString(),
    expiresAt: reservation.expiresAt.toISOString(),
    payment: reservation.payment && {
      orderId: reservation.payment.orderId,
      deadline: reservation.payment.deadline.toISOString(),
    },
    serverNow: now.toISOString(),
  };
}
export type ReservationView = ReturnType<typeof reservationView>;
