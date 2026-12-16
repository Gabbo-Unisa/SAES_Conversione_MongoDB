import type { ClientSession, Db } from 'mongodb';
import {
  announcedEventSchema,
  EVENT_EVENTS,
  message,
  type AnnouncedEvent,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';
import type { EventDocument } from '../collections';

type EventMessage = (typeof EVENT_EVENTS)[keyof typeof EVENT_EVENTS];

/**
 * Annuncia l'evento agli altri servizi (evento.creato, evento.modificato, evento.pubblicato) con
 * lo stato completo. Va chiamata nella stessa transazione della modifica, con il documento già
 * aggiornato: il messaggio entra nell'outbox insieme al dato. Chi modifica l'evento fa crescere
 * announcedVersion: ogni messaggio ha così una versione più alta del precedente, e chi riceve
 * scarta i messaggi vecchi arrivati in ritardo.
 */
export async function announceEvent(
  db: Db,
  session: ClientSession,
  event: EventDocument,
  eventType: EventMessage,
  /** Data, ora o luogo appena cambiati: Notification avvisa i clienti. */
  change?: AnnouncedEvent['change'],
) {
  const { configuration } = event;
  const data = announcedEventSchema.parse({
    eventId: event._id,
    organizerId: event.organizerId,
    title: event.title,
    status: event.publication?.state === 'PUBLISHED' ? 'PUBBLICATO' : 'BOZZA',
    schedule: configuration && {
      startsAt: configuration.startsAt.toISOString(),
      endsAt: configuration.endsAt.toISOString(),
      timeZone: configuration.timeZone,
      venueName: configuration.venueName,
      city: configuration.city,
      address: configuration.address,
    },
    ...(event.listing ? { capacity: event.listing.capacity } : {}),
    ...(change ? { change } : {}),
  }) as EventEnvelope['data'];
  await enqueue(db, session, message('events', eventType, event._id, event.announcedVersion, data));
}
