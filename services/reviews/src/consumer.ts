import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  announcedEventSchema,
  entryRegisteredSchema,
  eventEventTypes,
  TICKET_EVENTS,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections } from './collections';

const invalid = (what: string) => new PermanentMessageError(`${what} non valido`);

/**
 * Tiene aggiornate le due copie che servono a Review. Non chiede niente agli altri servizi:
 * riceve le date degli eventi (Event) e gli ingressi (Ticket), e ognuno ha effetto una volta sola.
 */
export class ReviewsMessages {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(message: EventEnvelope) {
    const { producer, eventType } = message;
    if (producer === 'events' && (eventEventTypes as readonly string[]).includes(eventType))
      return this.event(message);
    if (producer === 'tickets' && eventType === TICKET_EVENTS.entered) return this.entry(message);
    throw new PermanentMessageError('Messaggio non previsto per Review');
  }

  private once(message: EventEnvelope, apply: (session: ClientSession) => Promise<void>) {
    return runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      await apply(session);
    });
  }

  /** Solo gli eventi pubblicati: le bozze non hanno una data e non si possono recensire. */
  private event(message: EventEnvelope) {
    const parsed = announcedEventSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.eventId !== message.aggregateId)
      throw invalid('Messaggio dell’evento');
    const { eventId, title, status, schedule } = parsed.data;
    return this.once(message, async (session) => {
      if (status !== 'PUBBLICATO' || !schedule) return;
      const { events } = collections(this.db);
      const current = await events.findOne({ _id: eventId }, { session });
      // Un messaggio vecchio arrivato dopo uno nuovo non cambia nulla.
      if (current && current.version >= message.aggregateVersion) return;
      const fields = {
        title,
        startsAt: new Date(schedule.startsAt),
        endsAt: new Date(schedule.endsAt),
        version: message.aggregateVersion,
        updatedAt: new Date(),
      };
      if (current) await events.updateOne({ _id: eventId }, { $set: fields }, { session });
      else await events.insertOne({ _id: eventId, ...fields }, { session });
    });
  }

  private entry(message: EventEnvelope) {
    const parsed = entryRegisteredSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.ticketId !== message.aggregateId)
      throw invalid('Ingresso registrato');
    const { ticketId, eventId, customerId, enteredAt } = parsed.data;
    return this.once(message, async (session) => {
      // Un messaggio del formato di prima non dice chi ha comprato il biglietto: non si può usare.
      if (!customerId) return;
      const { attendances } = collections(this.db);
      // Un biglietto entra una volta sola: un secondo annuncio è una ripetizione.
      if (await attendances.findOne({ _id: ticketId }, { session })) return;
      await attendances.insertOne(
        { _id: ticketId, eventId, customerId, enteredAt: new Date(enteredAt) },
        { session },
      );
    });
  }
}
