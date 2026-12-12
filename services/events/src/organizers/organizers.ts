import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  IDENTITY_EVENTS,
  organizerRegisteredSchema,
  organizerUpdatedSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { ApiError, type UserIdentity } from '@eventflow/service-runtime';
import { collections } from '../collections';

const UNKNOWN_ORGANIZER = 'Organizzatore';

/** Le denominazioni degli organizzatori richiesti, per id. */
export async function organizerNames(db: Db, ids: string[]) {
  const found = ids.length
    ? await collections(db)
        .organizers.find({ _id: { $in: [...new Set(ids)] } })
        .toArray()
    : [];
  const names = new Map(found.map(({ _id, name }) => [_id, name]));
  // Il nome arriva da Identity con un messaggio: per qualche istante può ancora mancare.
  return (id: string) => names.get(id) ?? UNKNOWN_ORGANIZER;
}

/**
 * Gli organizzatori nascono e cambiano nome in Identity (UC-ADM-01): qui ne resta una copia con la
 * denominazione, aggiornata dai messaggi organizzatore.*. Ogni messaggio porta tutti i dati e una
 * versione: se due arrivano in ordine diverso vince il più recente. Chi sia il gestore non serve
 * salvarlo, perché lo dice il token.
 */
export class Organizers {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(event: EventEnvelope) {
    const schema =
      event.eventType === IDENTITY_EVENTS.organizerRegistered
        ? organizerRegisteredSchema
        : organizerUpdatedSchema;
    const parsed = schema.safeParse(event.data);
    if (!parsed.success || parsed.data.organizerId !== event.aggregateId)
      throw new PermanentMessageError('Messaggio dell’organizzatore non valido');
    const { organizerId, name } = parsed.data;
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      await this.save(session, organizerId, name, event.aggregateVersion);
    });
  }

  private async save(session: ClientSession, id: string, name: string, version: number) {
    const { organizers } = collections(this.db);
    const current = await organizers.findOne({ _id: id }, { session });
    if (current && current.version >= version) return;
    const fields = { name, version, updatedAt: new Date() };
    if (current) await organizers.updateOne({ _id: id }, { $set: fields }, { session });
    else await organizers.insertOne({ _id: id, ...fields }, { session });
  }

  /** L'organizzatore dell'account collegato: uno solo, quello scritto nel token. */
  async list(actor: UserIdentity) {
    const organizer = actor.organizerId
      ? await collections(this.db).organizers.findOne({ _id: actor.organizerId })
      : null;
    return { organizations: organizer ? [this.view(actor, organizer._id, organizer.name)] : [] };
  }

  async get(actor: UserIdentity, id: string) {
    const organizer =
      actor.organizerId === id ? await collections(this.db).organizers.findOne({ _id: id }) : null;
    if (!organizer) throw new ApiError(404, 'NOT_FOUND', 'Organizzatore non trovato.');
    return this.view(actor, id, organizer.name);
  }

  private view(actor: UserIdentity, id: string, name: string) {
    return { id, name, role: actor.roles.includes('organizer') ? 'OWNER' : 'STAFF' };
  }
}
