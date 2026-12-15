import type { Db } from 'mongodb';
import type {
  ConfirmedEvent,
  ReservationState,
  ReservedSeat,
  SaleChangeRefusal,
  SeatState,
  VenueMap,
} from '@eventflow/event-contracts';

/**
 * Una categoria di biglietto (UC-EVT-03). Il periodo di vendita proprio è facoltativo: se manca vale
 * quello dell'evento.
 */
export type TicketCategory = {
  id: string;
  name: string;
  description?: string;
  priceMinor: number;
  /** Solo nelle categorie senza posti numerati: i biglietti si contano (vedi StockDocument). */
  quantity?: number;
  salesStartsAt?: Date;
  salesEndsAt?: Date;
};

/** Il luogo dell'evento, che il cliente conferma insieme alla data. */
export type Place = Omit<ConfirmedEvent, 'startsAt'>;

/** Un evento in vendita: l'id è quello dell'evento. */
export type SaleDocument = {
  _id: string;
  organizerId: string;
  title: string;
  currency: 'EUR';
  timeZone: string;
  /** Manca solo negli eventi messi in vendita quando Reservation non riceveva il luogo. */
  place?: Place;
  startsAt: Date;
  endsAt: Date;
  salesStartsAt: Date;
  salesEndsAt: Date;
  categories: TicketCategory[];
  paused: boolean;
  /** Versione dell'ultimo comando di sospensione o ripresa ricevuto da Event. */
  commandVersion: number;
  /** Versione dell'ultima modifica applicata su richiesta di Event (UC-EVT-02, UC-EVT-03). */
  changeVersion?: number;
  /** L'ultima modifica rifiutata: se Event ripete la domanda, riceve la stessa risposta. */
  refusedChange?: { version: number; refusal: SaleChangeRefusal };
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

/**
 * I biglietti di una categoria senza posti numerati (UC-EVT-03): quanti ce ne sono, quanti sono
 * riservati (held) e quanti venduti (sold). Prenotare, scadere, vendere e cambiare la quantità sono
 * aggiornamenti condizionati di questo solo documento, nella stessa transazione della prenotazione.
 * Il validatore di MongoDB rifiuta qualunque scrittura che porti held + sold sopra la quantità.
 */
export type StockDocument = {
  /** «evento:categoria», vedi stockKey. */
  _id: string;
  eventId: string;
  categoryId: string;
  quantity: number;
  held: number;
  sold: number;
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
  /** Data e luogo confermati dal cliente: se poi cambiano, la pagina mostra prima e dopo. */
  confirmed?: Place & { startsAt: Date; timeZone: string };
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
    stock: db.collection<StockDocument>('stock'),
    reservations: db.collection<ReservationDocument>('reservations'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}
export type Collections = ReturnType<typeof collections>;

export const seatKey = (eventId: string, seatId: string) => `${eventId}:${seatId}`;
export const stockKey = (eventId: string, categoryId: string) => `${eventId}:${categoryId}`;
