import { randomUUID } from 'node:crypto';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import { IDENTITY_EVENTS } from '@eventflow/event-contracts';
import { runTransaction } from '@eventflow/mongo';
import { ROLES, type Auth } from '../auth';
import { hashPassword, insertAccount, temporaryPassword } from '../accounts';
import { publish } from '../messages';

/**
 * Confronto dei nomi senza distinguere maiuscole e minuscole (UC-ADM-01, passo 5): è la stessa
 * collation dell'indice unico organizer_name, che impedisce i doppioni anche con richieste insieme.
 */
export const NAME_COLLATION = { locale: 'it', strength: 2 } as const;
const LIST_LIMIT = 200;

export type OrganizerDocument = {
  _id: string;
  name: string;
  contactEmail: string;
  managerId: ObjectId;
  version: number;
  createdAt: Date;
  updatedAt: Date;
};

export type OrganizerInput = {
  name: string;
  contactEmail: string;
  manager: { givenName: string; familyName: string; email: string };
};

const nameTaken = () =>
  new ApiError(409, 'NAME_TAKEN', 'Esiste già un organizzatore con questa denominazione.');
const notFound = () => new ApiError(404, 'NOT_FOUND', 'Organizzatore non trovato.');
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class OrganizersService {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly auth: Auth,
  ) {}

  private get organizers() {
    return this.db.collection<OrganizerDocument>('organizer');
  }

  private async assertNameFree(session: ClientSession, name: string, except?: string) {
    const other = await this.organizers.findOne(
      { name, ...(except ? { _id: { $ne: except } } : {}) },
      { session, collation: NAME_COLLATION, projection: { _id: 1 } },
    );
    if (other) throw nameTaken();
  }

  /**
   * UC-ADM-01: organizzatore e account del gestore in un'unica operazione (passo 6). Le
   * credenziali temporanee si vedono solo in questa risposta (requisito speciale).
   */
  async register(input: OrganizerInput) {
    const password = temporaryPassword();
    const passwordHash = await hashPassword(this.auth, password);
    const organizer = await runTransaction(this.client, async (session) => {
      await this.assertNameFree(session, input.name);
      const id = randomUUID();
      const managerId = await insertAccount(this.db, session, {
        ...input.manager,
        role: ROLES.organizer,
        organizerId: id,
        passwordHash,
      });
      const now = new Date();
      const document: OrganizerDocument = {
        _id: id,
        name: input.name,
        contactEmail: input.contactEmail,
        managerId: new ObjectId(managerId),
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      await this.organizers.insertOne(document, { session });
      await publish(this.db, session, IDENTITY_EVENTS.organizerRegistered, id, 1, {
        organizerId: id,
        name: input.name,
        contactEmail: input.contactEmail,
        manager: { userId: managerId, ...input.manager },
      });
      return document;
    });
    return {
      organizer: await this.view(organizer),
      credentials: { email: input.manager.email, temporaryPassword: password },
    };
  }

  /** UC-ADM-01, flusso 1a: elenco con ricerca per denominazione. */
  async list(query?: string) {
    const filter = query ? { name: { $regex: escapeRegex(query), $options: 'i' } } : {};
    const found = await this.organizers
      .find(filter, { collation: NAME_COLLATION })
      .sort({ name: 1 })
      .limit(LIST_LIMIT)
      .toArray();
    return { organizers: await Promise.all(found.map((organizer) => this.view(organizer))) };
  }

  async get(id: string) {
    const organizer = await this.organizers.findOne({ _id: id });
    if (!organizer) throw notFound();
    return this.view(organizer);
  }

  /** UC-ADM-01, flusso 1b: denominazione ed email di contatto. */
  async update(id: string, input: Pick<OrganizerInput, 'name' | 'contactEmail'>) {
    const organizer = await runTransaction(this.client, async (session) => {
      const current = await this.organizers.findOne({ _id: id }, { session });
      if (!current) throw notFound();
      await this.assertNameFree(session, input.name, id);
      const version = current.version + 1;
      await this.organizers.updateOne(
        { _id: id },
        { $set: { ...input, version, updatedAt: new Date() } },
        { session },
      );
      await publish(this.db, session, IDENTITY_EVENTS.organizerUpdated, id, version, {
        organizerId: id,
        ...input,
      });
      return { ...current, ...input, version };
    });
    return this.view(organizer);
  }

  private async view(organizer: OrganizerDocument) {
    const manager = await this.db
      .collection('user')
      .findOne(
        { _id: organizer.managerId },
        { projection: { email: 1, givenName: 1, familyName: 1 } },
      );
    return {
      id: organizer._id,
      name: organizer.name,
      contactEmail: organizer.contactEmail,
      manager: {
        userId: organizer.managerId.toHexString(),
        email: String(manager?.['email'] ?? ''),
        givenName: String(manager?.['givenName'] ?? ''),
        familyName: String(manager?.['familyName'] ?? ''),
      },
      createdAt: organizer.createdAt.toISOString(),
    };
  }
}
