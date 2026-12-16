import type { ClientSession, Db } from 'mongodb';
import type {
  AlertOutcome,
  OrganizerImageKind,
  OrganizerPageInput,
  SaleChangeRefusal,
  TicketTemplateInput,
} from '@eventflow/event-contracts';
import type {
  EventConfiguration,
  PartialEventConfiguration,
  SeatLayout,
} from './events/configuration';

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

/**
 * Una categoria di biglietto (UC-EVT-03). Senza un periodo di vendita proprio vale quello
 * dell'evento.
 */
export type TicketCategory = {
  id: string;
  name: string;
  description?: string;
  priceMinor: number;
  /** Solo senza posti numerati: quanti biglietti ci sono. Con la mappa la quantità sono i suoi posti. */
  quantity?: number;
  salesStartsAt?: Date;
  salesEndsAt?: Date;
};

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
  ticketCategories: { id: string; name: string; priceMinor: number; seats: number }[];
};

/**
 * Modifica di un evento già in vendita (UC-EVT-02, UC-EVT-03). Vale solo quando Reservation, che
 * conosce i posti prenotati e venduti, l'ha applicata: fino ad allora l'evento resta com'è.
 */
export type SaleChange = {
  /** Cresce a ogni richiesta: la risposta di Reservation porta lo stesso numero. */
  version: number;
  state: 'PENDING' | 'APPLIED' | 'REFUSED';
  requestedAt: Date;
  /** L'ultima volta che la domanda è stata ripetuta, perché la risposta non arrivava. */
  resentAt?: Date;
  /** I dati nuovi, solo durante l'attesa; la disposizione dei posti sta in «pending_layouts». */
  next: { title: string; configuration: StoredConfiguration; listing: ListingFields } | null;
  /** Perché la modifica è stata rifiutata, con i posti che la impediscono. */
  refusal: SaleChangeRefusal | null;
};

/**
 * Gli avvisi ai clienti per l'ultima modifica di data, ora o luogo (UC-EVT-02, flussi 3a e 8a).
 * outcome è null finché Notification non ha finito di spedirli.
 */
export type ChangeAlert = {
  /** Il numero della modifica (saleChange.version). */
  version: number;
  changedAt: Date;
  outcome: AlertOutcome | null;
  recipients: number;
  sent: number;
};

export type EventDocument = {
  _id: string;
  organizerId: string;
  title: string;
  description: string;
  categoryId: string | null;
  coverId: string | null;
  configuration: StoredConfiguration | null;
  /**
   * La bozza incompleta salvata dall'organizzatore (UC-EVT-01, 3a): i campi compilati finora, come
   * nelle API. C'è solo mentre `configuration` manca; la pubblicazione richiede quella completa.
   */
  draftConfiguration?: PartialEventConfiguration | null;
  /** Cresce a ogni modifica: la pubblicazione vale solo per la revisione confermata. */
  revision: number;
  /** Versione dell'ultimo messaggio evento.* inviato agli altri servizi. */
  announcedVersion: number;
  publication: PublicationFields | null;
  listing: ListingFields | null;
  /** Manca finché l'evento non è mai stato modificato dopo la pubblicazione. */
  saleChange?: SaleChange;
  changeAlert?: ChangeAlert;
  createdAt: Date;
  updatedAt: Date;
};

/** La disposizione dei posti; null se l'evento non ha posti numerati (tutte le categorie hanno la quantità). */
export type LayoutDocument = { _id: string; layout: SeatLayout | null };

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

/** Un'immagine dell'organizzatore (logo, testata della pagina, logo dei biglietti), già controllata. */
export type OrganizerImageDocument = {
  _id: string;
  organizerId: string;
  kind: OrganizerImageKind;
  objectKey: string;
  width: number;
  height: number;
  bytes: number;
  createdAt: Date;
};

/** La pagina pubblica dell'organizzatore (UC-EVT-06); l'id è quello dell'organizzatore. */
export type OrganizerPageDocument = OrganizerPageInput & { _id: string; updatedAt: Date };

/** Il modello dei biglietti dell'organizzatore (UC-EVT-06, flusso 1a). */
export type TicketTemplateDocument = TicketTemplateInput & { _id: string; updatedAt: Date };

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    organizers: db.collection<OrganizerDocument>('organizers'),
    categories: db.collection<CategoryDocument>('categories'),
    events: db.collection<EventDocument>('events'),
    layouts: db.collection<LayoutDocument>('layouts'),
    pendingLayouts: db.collection<LayoutDocument>('pending_layouts'),
    covers: db.collection<CoverDocument>('covers'),
    organizerImages: db.collection<OrganizerImageDocument>('organizer_images'),
    organizerPages: db.collection<OrganizerPageDocument>('organizer_pages'),
    ticketTemplates: db.collection<TicketTemplateDocument>('ticket_templates'),
    retries: db.collection<PublicationRetryDocument>('publication_retries'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}

/** Opzioni con la sessione solo se c'è (le letture fuori transazione non ne hanno). */
export const inSession = (session?: ClientSession) => (session ? { session } : {});
