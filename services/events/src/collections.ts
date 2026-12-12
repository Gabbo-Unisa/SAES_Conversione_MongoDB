import type { ClientSession, Db } from 'mongodb';
import type { EventConfiguration } from './events/configuration';

/** Copia locale degli organizzatori, aggiornata dai messaggi organizzatore.* di Identity. */
export type OrganizerDocument = { _id: string; name: string; version: number; updatedAt: Date };

/** Una categoria di evento (UC-ADM-02), per esempio «Concerti». */
export type CategoryDocument = {
  _id: string;
  name: string;
  /** Il nome in minuscolo: due categorie non possono differire solo per le maiuscole. */
  nameKey: string;
  description: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  /**
   * Scritto da ogni pubblicazione che usa la categoria: così una pubblicazione e una disattivazione
   * (o eliminazione) nello stesso momento toccano lo stesso documento e non si incrociano.
   */
  touchedAt: Date;
};

export type TicketCategory = { id: string; name: string; priceMinor: number };

/**
 * Luogo, date e categorie di biglietto, senza la disposizione dei posti: quella può avere 20.000
 * posti, quindi sta nella raccolta «layouts» e si legge solo quando serve.
 */
export type StoredConfiguration = {
  venueName: string;
  city: string;
  address: string;
  timeZone: string;
  startsAt: Date;
  endsAt: Date;
  salesStartsAt: Date;
  salesEndsAt: Date;
  currency: EventConfiguration['currency'];
  categories: TicketCategory[];
};

/** La messa in vendita dell'evento (UC-EVT-04), confermata da Reservation. */
export type PublicationFields = {
  /** PROVISIONING: posti in preparazione. FAILED: preparazione rifiutata, si può ripetere. */
  state: 'PROVISIONING' | 'PUBLISHED' | 'FAILED';
  version: number;
  attempt: number;
  requestId: string;
  failureCode: string | null;
  snapshotHash: string;
  requestedAt: Date;
  publishedAt: Date | null;
  desiredPaused: boolean;
  acknowledgedPaused: boolean;
  commandVersion: number;
  acknowledgedVersion: number;
};

/** Dati per il catalogo, calcolati una volta alla pubblicazione dalla mappa e dai prezzi. */
export type ListingFields = {
  /** Giorno dell'inizio nel fuso orario del luogo (AAAA-MM-GG), per i filtri sulle date. */
  localDate: string;
  minPriceMinor: number;
  capacity: number;
  /** Posti in vendita per ogni categoria di biglietto. */
  ticketCategories: (TicketCategory & { seats: number })[];
};

export type EventDocument = {
  _id: string;
  organizerId: string;
  title: string;
  description: string;
  categoryId: string | null;
  coverId: string | null;
  configuration: StoredConfiguration | null;
  /** Cresce a ogni modifica: la pubblicazione vale solo per la revisione confermata. */
  revision: number;
  /** Versione dell'ultimo messaggio evento.* inviato agli altri servizi. */
  announcedVersion: number;
  publication: PublicationFields | null;
  listing: ListingFields | null;
  createdAt: Date;
  updatedAt: Date;
};

/** La disposizione dei posti di un evento; l'id è quello dell'evento. */
export type LayoutDocument = { _id: string; layout: EventConfiguration['layout'] };

export type CoverDocument = {
  _id: string;
  eventId: string;
  objectKey: string;
  width: number;
  height: number;
  bytes: number;
  isPublic: boolean;
  createdAt: Date;
};

/** Una ripetizione della pubblicazione già eseguita; l'id è la chiave scelta dal browser. */
export type PublicationRetryDocument = { _id: string; eventId: string; attempt: number };

/** Fatti di vendita per i cruscotti: passeranno ad Analytics con il passo 6. */
export type SalesOrderDocument = {
  _id: string;
  eventId: string;
  organizerId: string;
  version: number;
  payloadHash: string;
  state: string;
  seatCount: number;
  totalMinor: number;
  currency: string;
  createdAt: Date;
  expiresAt: Date;
  confirmedAt: Date | null;
  updatedAt: Date;
};
export type SalesPaymentDocument = {
  _id: string;
  orderId: string;
  providerPaymentId: string;
  amountMinor: number;
  currency: string;
  verifiedAt: Date;
  payloadHash: string;
  updatedAt: Date;
};
export type SalesRefundDocument = {
  _id: string;
  attemptId: string;
  orderId: string;
  providerPaymentId: string;
  completedAt: Date;
  payloadHash: string;
  updatedAt: Date;
};

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    organizers: db.collection<OrganizerDocument>('organizers'),
    categories: db.collection<CategoryDocument>('categories'),
    events: db.collection<EventDocument>('events'),
    layouts: db.collection<LayoutDocument>('layouts'),
    covers: db.collection<CoverDocument>('covers'),
    retries: db.collection<PublicationRetryDocument>('publication_retries'),
    salesOrders: db.collection<SalesOrderDocument>('sales_orders'),
    salesPayments: db.collection<SalesPaymentDocument>('sales_payments'),
    salesRefunds: db.collection<SalesRefundDocument>('sales_refunds'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}

/** Opzioni con la sessione solo se c'è (le letture fuori transazione non ne hanno). */
export const inSession = (session?: ClientSession) => (session ? { session } : {});
