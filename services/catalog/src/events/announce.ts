import { z } from 'zod';
import {
  announcedEventSchema,
  EVENT_EVENTS,
  message,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import type { Prisma } from '../generated/client';
import type { Database } from '../database';
import { lockOrganization } from '../organizations/access';

type EventMessage = (typeof EVENT_EVENTS)[keyof typeof EVENT_EVENTS];

// Dalla configurazione servono solo data, luogo e fuso orario; il resto (posti, prezzi) resta qui.
const scheduleSchema = z.object({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  timeZone: z.string(),
  city: z.string(),
  address: z.string(),
});

/**
 * Annuncia l'evento agli altri servizi (evento.creato, evento.modificato, evento.pubblicato) con
 * lo stato completo. Va chiamata nella stessa transazione della modifica: il messaggio entra
 * nell'outbox insieme al dato. Il contatore announcedVersion dà a ogni messaggio una versione più
 * alta della precedente, così chi riceve scarta i messaggi vecchi arrivati in ritardo.
 */
export async function announceEvent(
  tx: Prisma.TransactionClient,
  eventId: string,
  eventType: EventMessage,
) {
  const event = await tx.eventDraft.update({
    where: { id: eventId },
    data: { announcedVersion: { increment: 1 } },
    include: { publication: { select: { state: true } } },
  });
  const schedule = scheduleSchema.safeParse(event.configuration);
  const data = announcedEventSchema.parse({
    eventId: event.id,
    organizerId: event.organizationId,
    title: event.title,
    status: event.publication?.state === 'PUBLISHED' ? 'PUBBLICATO' : 'BOZZA',
    schedule: schedule.success
      ? {
          startsAt: schedule.data.startsAt,
          endsAt: schedule.data.endsAt,
          timeZone: schedule.data.timeZone,
          city: schedule.data.city,
          address: schedule.data.address,
        }
      : null,
  }) as EventEnvelope['data'];
  const envelope = message('catalog', eventType, event.id, event.announcedVersion, data);
  await tx.outbox.create({ data: { id: envelope.eventId, envelope } });
}

/**
 * Gli eventi creati prima del passo 4a non sono mai stati annunciati: all'avvio il catalogo li
 * annuncia una volta, così Ticket li conosce (assegnazioni dello staff e ingressi). Il blocco
 * dell'organizzatore e il nuovo controllo dentro la transazione evitano doppioni tra più copie.
 */
export async function announcePendingEvents(db: Database) {
  const pending = await db.eventDraft.findMany({
    where: { announcedVersion: 0 },
    select: { id: true, organizationId: true },
    take: 1000,
  });
  for (const { id, organizationId } of pending)
    await db.$transaction(async (tx) => {
      await lockOrganization(tx, organizationId);
      const event = await tx.eventDraft.findUnique({
        where: { id },
        select: { announcedVersion: true, publication: { select: { state: true } } },
      });
      if (!event || event.announcedVersion > 0) return;
      await announceEvent(
        tx,
        id,
        event.publication?.state === 'PUBLISHED' ? EVENT_EVENTS.published : EVENT_EVENTS.created,
      );
    });
  return pending.length;
}
