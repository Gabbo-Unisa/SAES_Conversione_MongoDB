import { z } from 'zod';
import { MAX_EVENT_TITLE_LENGTH } from './event-content.js';

/**
 * Messaggi pubblicati dal servizio Event (oggi il catalogo). Le chiavi seguono la convenzione del
 * gruppo: <entità>.<evento>, in italiano. Ticket li usa per sapere quali eventi esistono, di quale
 * organizzatore sono, quando iniziano e finiscono (UC-STF-02, UC-ACS-01, finestra di ingresso).
 */
export const EVENT_EVENTS = {
  created: 'evento.creato',
  updated: 'evento.modificato',
  published: 'evento.pubblicato',
} as const;

export const eventEventTypes = Object.values(EVENT_EVENTS);

/** Stato dell'evento scritto dal servizio Event. In corso e Concluso li calcola chi legge. */
export const announcedEventStatus = z.enum(['BOZZA', 'PUBBLICATO']);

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
        city: z.string().min(1).max(100),
        address: z.string().min(1).max(250),
      })
      .nullable(),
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
