import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  announcedEventSchema,
  eventEventTypes,
  eventState,
  staffEventTypes,
  staffMemberSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections, type EventDocument, type StaffDocument } from './collections';

const isOneOf = (types: readonly string[], type: string) => types.includes(type);

/**
 * Tiene aggiornate le copie locali di eventi (messaggi evento.* del servizio Event) e addetti
 * (messaggi addetto.* di Identity). Ogni messaggio porta lo stato completo e una versione: un
 * messaggio vecchio arrivato dopo uno nuovo non cambia nulla.
 */
export class Projections {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  handles(event: EventEnvelope) {
    return (
      (event.producer === 'identity' && isOneOf(staffEventTypes, event.eventType)) ||
      (event.producer === 'events' && isOneOf(eventEventTypes, event.eventType))
    );
  }

  async handle(event: EventEnvelope) {
    if (event.producer === 'identity') return this.staff(event);
    return this.event(event);
  }

  private async event(message: EventEnvelope) {
    const parsed = announcedEventSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.eventId !== message.aggregateId)
      throw new PermanentMessageError('Messaggio dell’evento non valido');
    const { eventId, organizerId, title, status, schedule } = parsed.data;
    const { events } = collections(this.db);
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      const current = await events.findOne({ _id: eventId }, { session });
      if (current && current.version >= message.aggregateVersion) return;
      if (current && current.organizerId !== organizerId)
        throw new PermanentMessageError('Un evento non cambia organizzatore');
      const fields: Omit<EventDocument, '_id'> = {
        organizerId,
        title,
        status,
        schedule: schedule && {
          startsAt: new Date(schedule.startsAt),
          endsAt: new Date(schedule.endsAt),
          timeZone: schedule.timeZone,
          ...(schedule.venueName ? { venueName: schedule.venueName } : {}),
          city: schedule.city,
          address: schedule.address,
        },
        version: message.aggregateVersion,
        updatedAt: new Date(),
      };
      if (current) await events.updateOne({ _id: eventId }, { $set: fields }, { session });
      else await events.insertOne({ _id: eventId, ...fields }, { session });
    });
  }

  private async staff(message: EventEnvelope) {
    const parsed = staffMemberSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.organizerId !== message.aggregateId)
      throw new PermanentMessageError('Messaggio dell’addetto non valido');
    const { userId, ...data } = parsed.data;
    const { staff } = collections(this.db);
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      const current = await staff.findOne({ _id: userId }, { session });
      if (current && current.version >= message.aggregateVersion) return;
      const fields: Omit<StaffDocument, '_id' | 'touchedAt'> = {
        ...data,
        version: message.aggregateVersion,
        updatedAt: new Date(),
      };
      if (current) await staff.updateOne({ _id: userId }, { $set: fields }, { session });
      else await staff.insertOne({ _id: userId, ...fields }, { session });
      if (!data.active) await this.leaveOpenEvents(userId, session);
    });
  }

  /**
   * UC-STF-01, flusso 3b: l'addetto disattivato esce dagli eventi non ancora conclusi. Le
   * assegnazioni degli eventi conclusi restano, come gli ingressi che ha registrato. Alla
   * riattivazione le assegnazioni vanno rifatte (flusso 3c).
   */
  private async leaveOpenEvents(userId: string, session: ClientSession) {
    const { assignments, events } = collections(this.db);
    const eventIds = (await assignments.find({ userId }, { session }).toArray()).map(
      (assignment) => assignment.eventId,
    );
    if (!eventIds.length) return;
    const now = new Date();
    const concluded = (await events.find({ _id: { $in: eventIds } }, { session }).toArray())
      .filter((event) => eventState(event, now) === 'CONCLUSO')
      .map((event) => event._id);
    await assignments.deleteMany({ userId, eventId: { $nin: concluded } }, { session });
  }
}
