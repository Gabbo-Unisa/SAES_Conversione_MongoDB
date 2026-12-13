import type { Db } from 'mongodb';
import type {
  ReservationState,
  ReservedSeat,
  SeatState,
  VenueMap,
} from '@eventflow/event-contracts';

/** Una categoria di biglietto (UC-EVT-03) con il suo prezzo. */
export type TicketCategory = { id: string; name: string; priceMinor: number };

/** Un evento in vendita: l'id è quello dell'evento. */
export type SaleDocument = {
  _id: string;
  organizerId: string;
  title: string;
  currency: 'EUR';
  timeZone: string;
  startsAt: Date;
  endsAt: Date;
  salesStartsAt: Date;
  salesEndsAt: Date;
  categories: TicketCategory[];
  paused: boolean;
  /** Versione dell'ultimo comando di sospensione o ripresa ricevuto da Event. */
  commandVersion: number;
  version: number;
  /** Impronta dei dati ricevuti da Event: lo stesso evento non si può mettere in vendita due volte con posti diversi. */
  snapshotHash: string;
  createdAt: Date;
};

/** La piantina della sala. Può essere grande, quindi sta a parte e si legge solo per mostrarla. */
export type SeatMapDocument = { _id: string; map: VenueMap };

/** Un posto in vendita: Libero, Riservato (di una prenotazione) o Venduto. */
export type SeatDocument = {
  /** «evento:posto», vedi seatKey. */
  _id: string;
  eventId: string;
  seatId: string;
  sectorName: string;
  row: number;
  number: number;
  categoryId: string;
  state: SeatState;
  /** Di quale prenotazione è il posto; null solo se è Libero. */
  reservationId: string | null;
};

/** Il pagamento in corso (o concluso) di una prenotazione. */
export type ReservationPaymentFields = { orderId: string; startedAt: Date; deadline: Date };

/**
 * Una prenotazione. La decisione contesa «venduta o scaduta» sta tutta in questo documento: il
 * suo stato cambia una volta sola, e i posti cambiano nella stessa transazione.
 */
export type ReservationDocument = {
  _id: string;
  eventId: string;
  organizerId: string;
  title: string;
  buyerSubject: string;
  /** Chiave scelta dal browser e impronta della scelta: una richiesta ripetuta non crea doppioni. */
  requestKey: string;
  requestHash: string;
  state: ReservationState;
  /** Posti e prezzi fissati al momento della prenotazione. */
  items: ReservedSeat[];
  currency: 'EUR';
  totalMinor: number;
  createdAt: Date;
  /** Scadenza originaria: non cambia mai, nemmeno dopo un pagamento rifiutato. */
  expiresAt: Date;
  payment: ReservationPaymentFields | null;
  closedAt: Date | null;
  version: number;
};

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    sales: db.collection<SaleDocument>('sales'),
    seatMaps: db.collection<SeatMapDocument>('seat_maps'),
    seats: db.collection<SeatDocument>('seats'),
    reservations: db.collection<ReservationDocument>('reservations'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}
export type Collections = ReturnType<typeof collections>;

export const seatKey = (eventId: string, seatId: string) => `${eventId}:${seatId}`;
