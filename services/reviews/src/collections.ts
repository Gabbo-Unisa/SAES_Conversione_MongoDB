import type { Db } from 'mongodb';

/**
 * Un evento pubblicato, copiato dai messaggi evento.* di Event. Review non chiede niente a Event:
 * da inizio e fine calcola da sola quando l'evento è Concluso (eventState).
 */
export type EventDocument = {
  _id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  version: number;
  updatedAt: Date;
};

/** Un biglietto usato (messaggio ingresso.registrato): l'id è quello del biglietto. */
export type AttendanceDocument = {
  _id: string;
  eventId: string;
  customerId: string;
  enteredAt: Date;
};

/** La recensione di un cliente per un evento: ce n'è una sola (indice unico su evento e cliente). */
export type ReviewDocument = {
  _id: string;
  eventId: string;
  customerId: string;
  /** Nome e iniziale del cognome, per esempio «Mario R.»: l'email non si mostra. */
  authorName: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
};

/** Somma e numero dei voti di un evento: la media si calcola da qui, aggiornata a ogni recensione. */
export type RatingDocument = { _id: string; count: number; sum: number };

/** Lavori da fare una volta sola all'installazione: un documento per ognuno già fatto. */
export type BackfillDocument = { _id: string; doneAt: Date; count: number };

export function collections(db: Db) {
  return {
    events: db.collection<EventDocument>('events'),
    attendances: db.collection<AttendanceDocument>('attendances'),
    reviews: db.collection<ReviewDocument>('reviews'),
    ratings: db.collection<RatingDocument>('ratings'),
    backfills: db.collection<BackfillDocument>('backfills'),
  };
}
