import type { Db } from 'mongodb';

/** Un evento pubblicato, copiato dai messaggi evento.* del servizio Event. */
export type EventDocument = {
  _id: string;
  organizerId: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  /** Giorno dell'inizio nel fuso orario del luogo (AAAA-MM-GG): il «periodo di svolgimento». */
  localDate: string;
  capacity: number;
  version: number;
  updatedAt: Date;
};

/** La denominazione di un organizzatore, dai messaggi organizzatore.* di Identity. */
export type OrganizerDocument = { _id: string; name: string; version: number; updatedAt: Date };

/** Un ordine completato (messaggio ordine.completato): sono gli unici che contano nei report. */
export type OrderDocument = {
  _id: string;
  eventId: string;
  organizerId: string;
  ticketCount: number;
  currency: 'EUR';
  totalMinor: number;
  commissionMinor: number;
  netMinor: number;
  paidAt: Date;
  recordedAt: Date;
};

/** Un ingresso registrato dallo staff (messaggio ingresso.registrato); l'id è quello del biglietto. */
export type EntryDocument = { _id: string; eventId: string; organizerId: string; enteredAt: Date };

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    events: db.collection<EventDocument>('events'),
    organizers: db.collection<OrganizerDocument>('organizers'),
    completedOrders: db.collection<OrderDocument>('completed_orders'),
    entries: db.collection<EntryDocument>('entries'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}
