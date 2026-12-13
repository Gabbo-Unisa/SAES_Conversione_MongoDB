import type { AnyBulkWriteOperation, ClientSession, Db } from 'mongodb';
import {
  MAX_REFUSED_SEATS,
  realtimeInvalidation,
  type SaleChangeRefusal,
  type SaleSnapshot,
  type VenueMap,
} from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';
import {
  collections,
  seatKey,
  type SaleDocument,
  type SeatDocument,
  type TicketCategory,
} from '../collections';
import { releaseOverdue } from '../reservations/release';

type Seat = SaleSnapshot['seats'][number];

/** Titolo, date, luogo e categorie come arrivano da Event, pronti da salvare. */
export const saleFields = (snapshot: SaleSnapshot) => ({
  title: snapshot.title,
  currency: snapshot.currency,
  timeZone: snapshot.timeZone,
  place: { venueName: snapshot.venueName, city: snapshot.city, address: snapshot.address },
  startsAt: new Date(snapshot.startsAt),
  endsAt: new Date(snapshot.endsAt),
  salesStartsAt: new Date(snapshot.salesStartsAt),
  salesEndsAt: new Date(snapshot.salesEndsAt),
  categories: snapshot.categories.map(
    ({ id, name, description, priceMinor, salesStartsAt, salesEndsAt }): TicketCategory => ({
      id,
      name,
      priceMinor,
      ...(description ? { description } : {}),
      ...(salesStartsAt ? { salesStartsAt: new Date(salesStartsAt) } : {}),
      ...(salesEndsAt ? { salesEndsAt: new Date(salesEndsAt) } : {}),
    }),
  ),
});

/** Un posto nuovo, libero. */
export const seatDocument = (eventId: string, seat: Seat): SeatDocument => ({
  _id: seatKey(eventId, seat.seatId),
  eventId,
  seatId: seat.seatId,
  sectorName: seat.sectorName ?? '',
  row: seat.row,
  number: seat.number,
  categoryId: seat.categoryId,
  state: 'LIBERO',
  reservationId: null,
});

/**
 * Applica una modifica a un evento in vendita, oppure dice perché non si può (UC-EVT-02, passi 6 e
 * 7; UC-EVT-03, flussi 3a e 3b). Ogni posto Riservato o Venduto deve restare con lo stesso settore,
 * fila, numero e categoria.
 *
 * Controllo e salvataggio stanno nella stessa transazione, e ogni posto che cambia viene scritto:
 * se nello stesso momento un cliente lo prenota, MongoDB fa passare una sola delle due scritture e
 * ripete l'altra. Così la modifica non toglie mai un posto appena prenotato. Le prenotazioni già
 * fatte hanno il prezzo scritto dentro, quindi il nuovo prezzo vale solo per le successive.
 */
export async function applyChange(
  db: Db,
  session: ClientSession,
  sale: SaleDocument,
  snapshot: SaleSnapshot,
  changeVersion: number,
  now: Date,
): Promise<SaleChangeRefusal | null> {
  const c = collections(db);
  const eventId = sale._id;
  // Event lo ha già controllato, ma la richiesta può essere rimasta in coda.
  const fields = saleFields(snapshot);
  if (sale.startsAt <= now ? isMoved(sale, fields) : fields.startsAt <= now)
    return { code: 'EVENT_STARTED', seatCount: 0, seats: [], categories: [] };
  // Le prenotazioni già fuori tempo non devono bloccare la modifica: si chiudono, a gruppi.
  let released: string[];
  do released = await releaseOverdue(db, session, { eventId }, now);
  while (released.length);

  const wanted = new Map(snapshot.seats.map((seat) => [seat.seatId, seat]));
  const writes: AnyBulkWriteOperation<SeatDocument>[] = [];
  const held: SeatDocument[] = [];
  const seats = c.seats
    .find({ eventId }, { session, batchSize: 5000 })
    .sort({ sectorName: 1, row: 1, number: 1 });
  for await (const seat of seats) {
    const next = wanted.get(seat.seatId);
    wanted.delete(seat.seatId);
    const sectorName = next?.sectorName ?? '';
    // Fila e numero non si confrontano: fanno parte del codice del posto.
    if (next?.categoryId === seat.categoryId && sectorName === seat.sectorName) continue;
    if (seat.state !== 'LIBERO') held.push(seat);
    else if (!next) writes.push({ deleteOne: { filter: { _id: seat._id } } });
    else
      writes.push({
        updateOne: {
          filter: { _id: seat._id },
          update: { $set: { categoryId: next.categoryId, sectorName } },
        },
      });
  }
  if (held.length) return refusal(sale, snapshot, held);

  for (const seat of wanted.values())
    writes.push({ insertOne: { document: seatDocument(eventId, seat) } });
  if (writes.length) await c.seats.bulkWrite(writes, { session });
  if (snapshot.seatMap)
    await c.seatMaps.replaceOne(
      { _id: eventId },
      { map: snapshot.seatMap as VenueMap },
      { session, upsert: true },
    );
  else await c.seatMaps.deleteOne({ _id: eventId }, { session });
  await c.sales.updateOne({ _id: eventId }, { $set: { ...fields, changeVersion } }, { session });
  // Chi sta guardando l'evento vede subito i nuovi dati.
  await enqueue(db, session, realtimeInvalidation('reservations', eventId));
  return null;
}

/** Cambiano titolo, date o luogo: a evento iniziato non si può più (UC-EVT-02, flusso 2b). */
function isMoved(sale: SaleDocument, next: ReturnType<typeof saleFields>) {
  const { place } = sale;
  return (
    sale.title !== next.title ||
    sale.timeZone !== next.timeZone ||
    +sale.startsAt !== +next.startsAt ||
    +sale.endsAt !== +next.endsAt ||
    // Le vendite più vecchie non hanno il luogo: non c'è niente da confrontare.
    (place !== undefined &&
      (place.venueName !== next.place.venueName ||
        place.city !== next.place.city ||
        place.address !== next.place.address))
  );
}

function refusal(
  sale: SaleDocument,
  snapshot: SaleSnapshot,
  held: SeatDocument[],
): SaleChangeRefusal {
  const names = new Map(sale.categories.map(({ id, name }) => [id, name]));
  const kept = new Set(snapshot.categories.map(({ id }) => id));
  const removed = new Set(held.map(({ categoryId }) => categoryId).filter((id) => !kept.has(id)));
  return {
    code: 'SEATS_IN_USE',
    seatCount: held.length,
    seats: held.slice(0, MAX_REFUSED_SEATS).map((seat) => ({
      seatId: seat.seatId,
      sectorName: seat.sectorName,
      row: seat.row,
      number: seat.number,
      categoryName: names.get(seat.categoryId) ?? seat.categoryId,
      state: seat.state === 'VENDUTO' ? 'VENDUTO' : 'RISERVATO',
    })),
    categories: [...removed].map((id) => names.get(id) ?? id),
  };
}
