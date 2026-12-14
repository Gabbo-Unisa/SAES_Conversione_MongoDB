import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  announcedEventSchema,
  eventEventTypes,
  IDENTITY_EVENTS,
  ORDER_EVENTS,
  orderCompletedSchema,
  organizerEventTypes,
  organizerRegisteredSchema,
  organizerUpdatedSchema,
  entryRegisteredSchema,
  TICKET_EVENTS,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections } from './collections';

const isOneOf = (types: readonly string[], type: string) => types.includes(type);
const invalid = (what: string) => new PermanentMessageError(`${what} non valido`);

/** Il giorno (AAAA-MM-GG) di un istante nel fuso orario del luogo. */
export const dayIn = (instant: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);

/**
 * Tiene aggiornate le copie che servono ai cruscotti. Analytics non chiede niente agli altri
 * servizi: riceve eventi, organizzatori, ordini completati e ingressi con i messaggi, e ognuno ha
 * effetto una volta sola.
 */
export class AnalyticsMessages {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(message: EventEnvelope) {
    const { producer, eventType } = message;
    if (producer === 'events' && isOneOf(eventEventTypes, eventType)) return this.event(message);
    if (producer === 'identity' && isOneOf(organizerEventTypes, eventType))
      return this.organizer(message);
    if (producer === 'orders' && eventType === ORDER_EVENTS.completed) return this.order(message);
    if (producer === 'tickets' && eventType === TICKET_EVENTS.entered) return this.entry(message);
    throw new PermanentMessageError('Messaggio non previsto per Analytics');
  }

  private once(message: EventEnvelope, apply: (session: ClientSession) => Promise<void>) {
    return runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      await apply(session);
    });
  }

  /** Solo gli eventi pubblicati entrano nei cruscotti: le bozze non contano (UC-REP-03). */
  private event(message: EventEnvelope) {
    const parsed = announcedEventSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.eventId !== message.aggregateId)
      throw invalid('Messaggio dell’evento');
    const { eventId, organizerId, title, status, schedule, capacity } = parsed.data;
    return this.once(message, async (session) => {
      if (status !== 'PUBBLICATO' || !schedule) return;
      const { events } = collections(this.db);
      const current = await events.findOne({ _id: eventId }, { session });
      // Un messaggio vecchio arrivato dopo uno nuovo non cambia nulla.
      if (current && current.version >= message.aggregateVersion) return;
      if (current && current.organizerId !== organizerId)
        throw new PermanentMessageError('Un evento non cambia organizzatore');
      const startsAt = new Date(schedule.startsAt);
      const fields = {
        organizerId,
        title,
        startsAt,
        endsAt: new Date(schedule.endsAt),
        localDate: dayIn(startsAt, schedule.timeZone),
        capacity: capacity ?? current?.capacity ?? 0,
        version: message.aggregateVersion,
        updatedAt: new Date(),
      };
      if (current) await events.updateOne({ _id: eventId }, { $set: fields }, { session });
      else await events.insertOne({ _id: eventId, ...fields }, { session });
    });
  }

  private organizer(message: EventEnvelope) {
    const schema =
      message.eventType === IDENTITY_EVENTS.organizerRegistered
        ? organizerRegisteredSchema
        : organizerUpdatedSchema;
    const parsed = schema.safeParse(message.data);
    if (!parsed.success || parsed.data.organizerId !== message.aggregateId)
      throw invalid('Messaggio dell’organizzatore');
    const { organizerId, name } = parsed.data;
    return this.once(message, async (session) => {
      const { organizers } = collections(this.db);
      const current = await organizers.findOne({ _id: organizerId }, { session });
      if (current && current.version >= message.aggregateVersion) return;
      const fields = { name, version: message.aggregateVersion, updatedAt: new Date() };
      if (current) await organizers.updateOne({ _id: organizerId }, { $set: fields }, { session });
      else await organizers.insertOne({ _id: organizerId, ...fields }, { session });
    });
  }

  private order(message: EventEnvelope) {
    const parsed = orderCompletedSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.orderId !== message.aggregateId)
      throw invalid('Ordine completato');
    const { orderId, eventId, organizerId, ticketCount, currency, ...order } = parsed.data;
    return this.once(message, async (session) => {
      const { completedOrders } = collections(this.db);
      // Un ordine completato non cambia più: se c'è già, il messaggio è una ripetizione.
      if (await completedOrders.findOne({ _id: orderId }, { session })) return;
      await completedOrders.insertOne(
        {
          _id: orderId,
          eventId,
          organizerId,
          ticketCount,
          currency,
          totalMinor: order.totalMinor,
          commissionMinor: order.commissionMinor,
          netMinor: order.netMinor,
          paidAt: new Date(order.paidAt),
          recordedAt: new Date(),
        },
        { session },
      );
    });
  }

  private entry(message: EventEnvelope) {
    const parsed = entryRegisteredSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.ticketId !== message.aggregateId)
      throw invalid('Ingresso registrato');
    const { ticketId, eventId, organizerId, enteredAt } = parsed.data;
    return this.once(message, async (session) => {
      const { entries } = collections(this.db);
      // Un biglietto entra una volta sola: un secondo annuncio è una ripetizione.
      if (await entries.findOne({ _id: ticketId }, { session })) return;
      await entries.insertOne(
        { _id: ticketId, eventId, organizerId, enteredAt: new Date(enteredAt) },
        { session },
      );
    });
  }
}
