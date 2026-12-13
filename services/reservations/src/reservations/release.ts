import type { ClientSession, Db, Filter } from 'mongodb';
import {
  message,
  realtimeInvalidation,
  RESERVATION_EVENTS,
  reservationExpiredSchema,
  type SeatState,
} from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';
import { collections, seatKey, type ReservationDocument } from '../collections';
import { overdueFilter } from './state';

/**
 * Cambia stato a una prenotazione letta in questa transazione. Se un'altra transazione l'ha
 * cambiata nel frattempo, MongoDB interrompe questa e la fa ripartire da capo.
 */
export async function changeReservation(
  db: Db,
  session: ClientSession,
  reservation: ReservationDocument,
  changes: Partial<Pick<ReservationDocument, 'state' | 'payment' | 'closedAt' | 'confirmed'>>,
) {
  const version = reservation.version + 1;
  const { modifiedCount } = await collections(db).reservations.updateOne(
    { _id: reservation._id, version: reservation.version },
    { $set: { ...changes, version } },
    { session },
  );
  if (modifiedCount !== 1) throw new Error('La prenotazione è cambiata durante la transazione');
  return { ...reservation, ...changes, version };
}

/** Cambia stato a tutti i posti riservati della prenotazione: tutti o nessuno. */
export async function changeSeats(
  db: Db,
  session: ClientSession,
  reservation: ReservationDocument,
  state: Exclude<SeatState, 'RISERVATO'>,
) {
  const { modifiedCount } = await collections(db).seats.updateMany(
    {
      _id: { $in: reservation.items.map(({ seatId }) => seatKey(reservation.eventId, seatId)) },
      reservationId: reservation._id,
      state: 'RISERVATO',
    },
    { $set: state === 'LIBERO' ? { state, reservationId: null } : { state } },
    { session },
  );
  if (modifiedCount !== reservation.items.length)
    throw new Error('I posti non corrispondono alla prenotazione');
}

/**
 * Chiude la prenotazione senza vendita e libera i posti (UC-ACQ-04). Il rilascio ha effetto una
 * volta sola: lo stato e i posti cambiano nella stessa transazione, e da Scaduta o Annullata non
 * si torna indietro. Solo la scadenza si annuncia: se c'era un ordine in attesa, Order lo annulla.
 */
export async function release(
  db: Db,
  session: ClientSession,
  reservation: ReservationDocument,
  state: 'SCADUTA' | 'ANNULLATA',
  now: Date,
) {
  const closed = await changeReservation(db, session, reservation, { state, closedAt: now });
  await changeSeats(db, session, reservation, 'LIBERO');
  if (state === 'SCADUTA')
    await enqueue(
      db,
      session,
      message(
        'reservations',
        RESERVATION_EVENTS.expired,
        reservation._id,
        closed.version,
        reservationExpiredSchema.parse({
          reservationId: reservation._id,
          eventId: reservation.eventId,
          orderId: reservation.payment?.orderId ?? null,
        }),
      ),
    );
  // Chi sta guardando la mappa vede i posti di nuovo liberi.
  await enqueue(db, session, realtimeInvalidation('reservations', reservation.eventId));
  return closed;
}

/** Quante prenotazioni fuori tempo si chiudono, al massimo, per accontentare una richiesta. */
const MAX_OVERDUE = 50;

/** Chiude le prenotazioni fuori tempo che corrispondono al filtro e restituisce i loro id. */
export async function releaseOverdue(
  db: Db,
  session: ClientSession,
  filter: Filter<ReservationDocument>,
  now: Date,
) {
  const overdue = await collections(db)
    .reservations.find({ ...filter, ...overdueFilter(now) }, { session })
    .limit(MAX_OVERDUE)
    .toArray();
  for (const reservation of overdue) await release(db, session, reservation, 'SCADUTA', now);
  return overdue.map(({ _id }) => _id);
}
