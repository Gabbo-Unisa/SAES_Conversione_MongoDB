import { z } from 'zod';
import { MAX_EVENT_TITLE_LENGTH } from './event-content.js';

/**
 * Messaggi pubblicati dal servizio Event. Le chiavi seguono la convenzione del
 * gruppo: <entità>.<evento>, in italiano. Ticket li usa per sapere quali eventi esistono, di quale
 * organizzatore sono, quando iniziano e finiscono (UC-STF-02, UC-ACS-01, finestra di ingresso).
 */
export const EVENT_EVENTS = {
  created: 'evento.creato',
  updated: 'evento.modificato',
  published: 'evento.pubblicato',
} as const;

export const eventEventTypes = Object.values(EVENT_EVENTS);

/** Stato dell'evento scritto dal servizio Event. In corso e Concluso si calcolano: eventState. */
export const announcedEventStatus = z.enum(['BOZZA', 'PUBBLICATO']);

/** Data, ora e luogo di un evento: quello che i clienti vengono a sapere se cambia. */
export const eventWhenWhereSchema = z.strictObject({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  timeZone: z.string().min(1).max(100),
  venueName: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  address: z.string().min(1).max(250),
});
export type EventWhenWhere = z.infer<typeof eventWhenWhereSchema>;

/**
 * Stato completo dell'evento: ogni messaggio porta tutti i dati, e la versione (aggregateVersion)
 * dice quale è il più recente se due messaggi arrivano in ordine diverso. Data, luogo e fuso orario
 * ci sono dalla pubblicazione; nelle bozze schedule è null.
 */
export const announcedEventSchema = z
  .strictObject({
    eventId: z.uuid(),
    organizerId: z.uuid(),
    title: z.string().min(1).max(MAX_EVENT_TITLE_LENGTH),
    status: announcedEventStatus,
    schedule: z
      .strictObject({
        startsAt: z.iso.datetime(),
        endsAt: z.iso.datetime(),
        timeZone: z.string().min(1).max(100),
        /** Facoltativo: i messaggi del formato di prima, ancora in coda, non lo hanno. */
        venueName: z.string().min(1).max(100).optional(),
        city: z.string().min(1).max(100),
        address: z.string().min(1).max(250),
      })
      .nullable(),
    /** Posti in vendita: c'è dalla pubblicazione. Serve ai cruscotti di Analytics. */
    capacity: z.number().int().min(0).optional(),
    /**
     * Solo quando cambiano data, ora o luogo di un evento pubblicato (UC-EVT-02, flusso 3a):
     * Notification avvisa i clienti. version cresce a ogni modifica.
     */
    change: z
      .strictObject({
        version: z.number().int().positive(),
        previous: eventWhenWhereSchema,
        current: eventWhenWhereSchema,
      })
      .optional(),
  })
  .refine((event) => event.status === 'BOZZA' || event.schedule !== null, {
    message: 'Un evento pubblicato ha sempre data e luogo.',
    path: ['schedule'],
  })
  .refine(
    (event) =>
      !event.schedule || new Date(event.schedule.endsAt) > new Date(event.schedule.startsAt),
    { message: 'La fine deve venire dopo l’inizio.', path: ['schedule', 'endsAt'] },
  );

export type AnnouncedEvent = z.infer<typeof announcedEventSchema>;

/** Gli stati della traccia: Bozza → Pubblicato → In corso → Concluso. */
export const eventStates = ['BOZZA', 'PUBBLICATO', 'IN_CORSO', 'CONCLUSO'] as const;
export type EventState = (typeof eventStates)[number];

/**
 * Stato dell'evento in un certo momento. Bozza e Pubblicato li decide l'organizzatore; In corso e
 * Concluso sono automatici: si ricavano dall'ora attuale, dall'inizio e dalla fine. Inizio e fine
 * sono istanti assoluti, calcolati dall'ora locale nel fuso orario del luogo: il confronto quindi
 * vale in quel fuso. Una bozza resta tale qualunque sia la sua data. La usano Event e Ticket, così
 * i due servizi danno sempre la stessa risposta.
 */
export function eventState(
  event: {
    status: z.infer<typeof announcedEventStatus>;
    schedule: { startsAt: Date; endsAt: Date } | null;
  },
  now: Date,
): EventState {
  if (event.status === 'BOZZA' || !event.schedule) return 'BOZZA';
  if (now >= event.schedule.endsAt) return 'CONCLUSO';
  if (now >= event.schedule.startsAt) return 'IN_CORSO';
  return 'PUBBLICATO';
}
