import type { ClientSession, Db, MongoClient } from 'mongodb';
import { eventState } from '@eventflow/event-contracts';
import { runTransaction } from '@eventflow/mongo';
import { ApiError } from '@eventflow/service-runtime';
import {
  assignmentId,
  collections,
  inSession,
  type Collections,
  type EventDocument,
  type StaffDocument,
} from './collections';

const STAFF_LIST_LIMIT = 500;

const staffView = (member: StaffDocument) => ({
  userId: member._id,
  staffCode: member.staffCode,
  givenName: member.givenName,
  familyName: member.familyName,
  email: member.email,
  active: member.active,
});

const eventNotFound = () =>
  new ApiError(
    404,
    'EVENT_NOT_FOUND',
    'Evento non trovato. Se l’hai appena creato, riprova tra qualche secondo.',
  );
const concluded = () =>
  new ApiError(409, 'EVENT_CONCLUDED', 'L’evento è concluso: lo staff si può solo consultare.');

/**
 * UC-STF-02: il gestore assegna gli addetti a un evento e revoca le assegnazioni. Vale per gli
 * eventi in Bozza, Pubblicato e In corso; per quelli conclusi l'elenco si può solo consultare.
 * Ogni richiesta resta dentro l'organizzatore del gestore (isolamento dei tenant).
 */
export class StaffAssignments {
  private readonly c: Collections;

  constructor(
    db: Db,
    private readonly client: MongoClient,
  ) {
    this.c = collections(db);
  }

  async view(organizerId: string, eventId: string) {
    const event = await this.requireEvent(organizerId, eventId);
    return this.describe(event, new Date());
  }

  async assign(organizerId: string, eventId: string, userId: string, assignedBy: string) {
    return runTransaction(this.client, async (session) => {
      const now = new Date();
      const event = await this.requireEvent(organizerId, eventId, session);
      if (eventState(event, now) === 'CONCLUSO') throw concluded();
      // La scrittura sull'addetto fa entrare in conflitto l'assegnazione con una disattivazione
      // nello stesso istante: MongoDB le mette una dopo l'altra, e nessun addetto disattivato
      // resta assegnato (UC-STF-01, flusso 3b).
      const member = await this.c.staff.findOneAndUpdate(
        { _id: userId, organizerId },
        { $set: { touchedAt: now } },
        { session, returnDocument: 'after' },
      );
      if (!member)
        throw new ApiError(404, 'STAFF_NOT_FOUND', 'Addetto non trovato tra i tuoi addetti.');
      if (!member.active)
        throw new ApiError(
          409,
          'STAFF_DEACTIVATED',
          'L’addetto è disattivato: riattivalo prima di assegnarlo a un evento.',
        );
      await this.c.assignments.updateOne(
        { _id: assignmentId(eventId, userId) },
        {
          $setOnInsert: {
            eventId,
            organizerId,
            userId,
            assignedAt: now,
            assignedBy,
            touchedAt: now,
          },
        },
        { session, upsert: true },
      );
      return this.describe(event, now, session);
    });
  }

  /** La revoca vale da subito: gli ingressi già registrati restano. */
  async unassign(organizerId: string, eventId: string, userId: string) {
    return runTransaction(this.client, async (session) => {
      const now = new Date();
      const event = await this.requireEvent(organizerId, eventId, session);
      if (eventState(event, now) === 'CONCLUSO') throw concluded();
      await this.c.assignments.deleteOne(
        { _id: assignmentId(eventId, userId), organizerId },
        { session },
      );
      return this.describe(event, now, session);
    });
  }

  private async requireEvent(organizerId: string, eventId: string, session?: ClientSession) {
    const event = await this.c.events.findOne({ _id: eventId, organizerId }, inSession(session));
    if (!event) throw eventNotFound();
    return event;
  }

  /** Gli assegnati e gli addetti attivi che si possono ancora assegnare. */
  private async describe(event: EventDocument, now: Date, session?: ClientSession) {
    const state = eventState(event, now);
    const assigned = new Set(
      (await this.c.assignments.find({ eventId: event._id }, inSession(session)).toArray()).map(
        (assignment) => assignment.userId,
      ),
    );
    const people = await this.c.staff
      .find({ organizerId: event.organizerId }, inSession(session))
      .sort({ familyName: 1, givenName: 1, _id: 1 })
      .limit(STAFF_LIST_LIMIT)
      .toArray();
    return {
      event: {
        eventId: event._id,
        title: event.title,
        state,
        startsAt: event.schedule?.startsAt.toISOString() ?? null,
        endsAt: event.schedule?.endsAt.toISOString() ?? null,
        readOnly: state === 'CONCLUSO',
      },
      assigned: people.filter((member) => assigned.has(member._id)).map(staffView),
      available:
        state === 'CONCLUSO'
          ? []
          : people.filter((member) => member.active && !assigned.has(member._id)).map(staffView),
    };
  }
}
