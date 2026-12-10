import { randomInt } from 'node:crypto';
import { ObjectId, type ClientSession, type Db } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import type { Auth } from './auth';

/** Lettere e cifre senza quelle che si confondono a voce o a mano (0/O, 1/I/L). */
const READABLE = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const pick = (alphabet: string, length: number) =>
  Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('');

/** Password temporanea da comunicare a voce o per iscritto: 3 gruppi di 4 caratteri. */
export const temporaryPassword = () =>
  [pick(READABLE, 4), pick(READABLE, 4), pick(READABLE, 4)].join('-');

/** Codice dell'addetto (UC-STF-01): ADD- e 6 caratteri, unico grazie a un indice di MongoDB. */
export const newStaffCode = () => `ADD-${pick(CODE_LETTERS, 6)}`;

export type NewAccount = {
  email: string;
  givenName: string;
  familyName: string;
  role: string;
  passwordHash: string;
  organizerId?: string;
  staffCode?: string;
};

export const emailInUse = () =>
  new ApiError(409, 'EMAIL_IN_USE', 'Questo indirizzo email è già associato a un account.');

/** La password si cifra fuori dalla transazione: è lenta apposta e può servire una volta sola. */
export async function hashPassword(auth: Auth, password: string) {
  return (await auth.$context).password.hash(password);
}

/**
 * Crea un account con password temporanea dentro una transazione di chi chiama, nello stesso
 * formato di Better Auth (raccolte user e account). Così l'organizzatore e il suo gestore, o
 * l'addetto e il suo messaggio, nascono insieme oppure non nascono (UC-ADM-01, eccezione 6a).
 *
 * L'email è unica grazie all'indice user_email: se due richieste usano la stessa email insieme,
 * una sola va a buon fine. runTransaction fa ripartire l'altra, che qui trova l'account e si ferma
 * con EMAIL_IN_USE.
 */
export async function insertAccount(db: Db, session: ClientSession, account: NewAccount) {
  const email = account.email.trim().toLowerCase();
  if (await db.collection('user').findOne({ email }, { session, projection: { _id: 1 } }))
    throw emailInUse();
  const id = new ObjectId();
  const now = new Date();
  await db.collection('user').insertOne(
    {
      _id: id,
      name: `${account.givenName} ${account.familyName}`,
      email,
      // L'email l'ha scritta chi crea l'account, e le credenziali arrivano a mano a quella persona.
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
      role: account.role,
      banned: false,
      givenName: account.givenName,
      familyName: account.familyName,
      mustChangePassword: true,
      ...(account.organizerId ? { organizerId: account.organizerId } : {}),
      ...(account.staffCode ? { staffCode: account.staffCode } : {}),
    },
    { session },
  );
  await db.collection('account').insertOne(
    {
      _id: new ObjectId(),
      accountId: id.toHexString(),
      providerId: 'credential',
      userId: id,
      password: account.passwordHash,
      createdAt: now,
      updatedAt: now,
    },
    { session },
  );
  return id.toHexString();
}
