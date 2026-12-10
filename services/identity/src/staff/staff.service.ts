import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import { IDENTITY_EVENTS } from '@eventflow/event-contracts';
import { runTransaction } from '@eventflow/mongo';
import { ROLES, type Auth } from '../auth';
import { hashPassword, insertAccount, newStaffCode, temporaryPassword } from '../accounts';
import { publish } from '../messages';

const LIST_LIMIT = 500;

type StaffDocument = {
  _id: ObjectId;
  email: string;
  givenName: string;
  familyName: string;
  staffCode: string;
  organizerId: string;
  banned?: boolean;
  staffVersion?: number;
};

export type StaffInput = { email: string; givenName: string; familyName: string };

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Addetto non trovato.');

/**
 * UC-STF-01: gli account dello staff di un organizzatore. Ogni richiesta riguarda solo gli
 * addetti dell'organizzatore di chi chiama: quelli degli altri risultano «non trovati».
 *
 * Gli account non si cancellano mai: si disattivano e si riattivano, e il codice resta lo stesso,
 * così gli ingressi già registrati restano attribuiti all'addetto.
 */
export class StaffService {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly auth: Auth,
  ) {}

  private get users() {
    return this.db.collection<StaffDocument>('user');
  }

  private scope(organizerId: string, userId?: string) {
    return {
      organizerId,
      role: ROLES.staff,
      ...(userId ? { _id: new ObjectId(userId) } : {}),
    };
  }

  async list(organizerId: string) {
    const staff = await this.users
      .find(this.scope(organizerId))
      .sort({ familyName: 1, givenName: 1 })
      .limit(LIST_LIMIT)
      .toArray();
    return { staff: staff.map(view) };
  }

  /** Passi 3-7: account con ruolo Staff, codice univoco e credenziali temporanee. */
  async create(organizerId: string, input: StaffInput) {
    const password = temporaryPassword();
    const passwordHash = await hashPassword(this.auth, password);
    const member = await runTransaction(this.client, async (session) => {
      // Il codice si sceglie a ogni tentativo: se un altro addetto l'ha appena preso, l'indice
      // unico user_staff_code rifiuta il doppione e la transazione riparte con un codice nuovo.
      const staffCode = newStaffCode();
      const userId = await insertAccount(this.db, session, {
        ...input,
        role: ROLES.staff,
        organizerId,
        staffCode,
        passwordHash,
      });
      await this.users.updateOne(
        { _id: new ObjectId(userId) },
        { $set: { staffVersion: 1 } },
        { session },
      );
      const created: StaffDocument = {
        _id: new ObjectId(userId),
        ...input,
        staffCode,
        organizerId,
        banned: false,
        staffVersion: 1,
      };
      await this.announce(session, IDENTITY_EVENTS.staffCreated, created);
      return created;
    });
    return {
      member: view(member),
      credentials: { email: input.email, temporaryPassword: password },
    };
  }

  /** Flusso 3a: solo nome e cognome. Email e codice non cambiano. */
  async rename(organizerId: string, userId: string, input: Omit<StaffInput, 'email'>) {
    return this.change(organizerId, userId, IDENTITY_EVENTS.staffUpdated, input);
  }

  /** Flusso 3b: niente più accessi, e le sessioni aperte si chiudono subito. */
  async deactivate(organizerId: string, userId: string) {
    return this.change(organizerId, userId, IDENTITY_EVENTS.staffDeactivated, { banned: true });
  }

  /** Flusso 3c: di nuovo accesso con la stessa email, la stessa password e lo stesso codice. */
  async reactivate(organizerId: string, userId: string) {
    return this.change(organizerId, userId, IDENTITY_EVENTS.staffReactivated, { banned: false });
  }

  private async change(
    organizerId: string,
    userId: string,
    eventType: string,
    changes: Partial<Pick<StaffDocument, 'givenName' | 'familyName' | 'banned'>>,
  ) {
    const member = await runTransaction(this.client, async (session) => {
      const current = await this.users.findOne(this.scope(organizerId, userId), { session });
      if (!current) throw notFound();
      const unchanged = Object.entries(changes).every(
        ([key, value]) => (current[key as keyof StaffDocument] ?? false) === value,
      );
      // Disattivare due volte (o riattivare chi è attivo) non cambia nulla e non manda messaggi.
      if (unchanged) return current;
      const version = (current.staffVersion ?? 1) + 1;
      const next: StaffDocument = { ...current, ...changes, staffVersion: version };
      await this.users.updateOne(
        { _id: current._id },
        {
          $set: {
            ...changes,
            ...(changes.givenName ? { name: `${next.givenName} ${next.familyName}` } : {}),
            staffVersion: version,
            updatedAt: new Date(),
          },
        },
        { session },
      );
      if (changes.banned === true)
        await this.db.collection('session').deleteMany({ userId: current._id }, { session });
      await this.announce(session, eventType, next);
      return next;
    });
    return view(member);
  }

  /** Ogni messaggio porta tutti i dati dell'addetto e la sua versione (vedi staffMemberSchema). */
  private announce(session: ClientSession, eventType: string, member: StaffDocument) {
    return publish(this.db, session, eventType, member.organizerId, member.staffVersion ?? 1, {
      organizerId: member.organizerId,
      userId: member._id.toHexString(),
      staffCode: member.staffCode,
      email: member.email,
      givenName: member.givenName,
      familyName: member.familyName,
      active: member.banned !== true,
    });
  }
}

function view(member: StaffDocument) {
  return {
    userId: member._id.toHexString(),
    staffCode: member.staffCode,
    email: member.email,
    givenName: member.givenName,
    familyName: member.familyName,
    active: member.banned !== true,
  };
}
