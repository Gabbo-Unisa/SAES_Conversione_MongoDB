/**
 * Installazione di Identity (container "setup"). Si può rieseguire: quello che esiste già resta.
 *
 * 1. Primo amministratore (requisito: «il primo amministratore è creato all'installazione»), con
 *    password temporanea da cambiare al primo accesso, salvata in ADMIN_CREDENTIALS_FILE.
 * 2. Account di prova, come prima (DEMO_USERS_FILE), con un organizzatore di prova: "owner" ne è
 *    il gestore e "staff" il suo addetto. Così le prove e i test di prima continuano a valere.
 * 3. Una volta sola: annuncia di nuovo gli addetti già esistenti, per Ticket (passo 4a).
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Db, MongoClient, WithId, Document } from 'mongodb';
import { createMongoClient, databaseName, runTransaction } from '@eventflow/mongo';
import { IDENTITY_EVENTS } from '@eventflow/event-contracts';
import { z } from 'zod';
import { createAuth, ROLES, type Auth } from './auth';
import { readIdentityConfig, type IdentityConfig } from './config';
import { hashPassword, insertAccount, newStaffCode, temporaryPassword } from './accounts';
import { publish } from './messages';

const DEMO_ORGANIZER = { name: 'Organizzatore Demo', contactEmail: 'demo@eventflow.test' };

const demoUserSchema = z.array(
  z.object({ username: z.string(), email: z.email(), password: z.string().min(8) }),
);

/** Ruoli degli account di prova. */
function demoRoles(username: string): (typeof ROLES)[keyof typeof ROLES][] {
  if (username === 'operator') return [ROLES.opsView, ROLES.opsRecover];
  if (username === 'ops-viewer') return [ROLES.opsView];
  if (username === 'owner') return [ROLES.organizer];
  if (username === 'staff') return [ROLES.staff];
  return [ROLES.customer];
}

async function seedAdmin(db: Db, client: MongoClient, auth: Auth, config: IdentityConfig) {
  const email = config.ADMIN_EMAIL.toLowerCase();
  if (await db.collection('user').findOne({ email })) return;
  const password = temporaryPassword();
  const passwordHash = await hashPassword(auth, password);
  const path = resolve(process.env['ADMIN_CREDENTIALS_FILE'] ?? 'work/local/admin.json');
  mkdirSync(dirname(path), { recursive: true });
  await runTransaction(client, (session) =>
    insertAccount(db, session, {
      email,
      givenName: 'Amministratore',
      familyName: 'Piattaforma',
      role: ROLES.admin,
      passwordHash,
    }),
  );
  writeFileSync(path, JSON.stringify({ email, temporaryPassword: password }, null, 2) + '\n', {
    mode: 0o600,
  });
  console.log(`Primo amministratore creato: ${email}. Password temporanea in ${path}.`);
}

async function seedDemoUsers(db: Db, auth: Auth) {
  const path = resolve(process.env['DEMO_USERS_FILE'] ?? 'work/local/demo-users.json');
  mkdirSync(dirname(path), { recursive: true });
  const users = existsSync(path)
    ? demoUserSchema.parse(JSON.parse(readFileSync(path, 'utf8')))
    : [];
  for (const username of ['owner', 'manager', 'staff', 'outsider', 'ops-viewer', 'operator'])
    if (!users.some((user) => user.username === username))
      users.push({
        username,
        email: `${username}@eventflow.test`,
        password: randomBytes(18).toString('base64url'),
      });
  // Le password si salvano prima di creare gli account: un'installazione interrotta riparte.
  writeFileSync(path, JSON.stringify(users, null, 2) + '\n', { mode: 0o600 });
  const accounts = db.collection('user');
  for (const user of users) {
    const roles = demoRoles(user.username);
    const existing = await accounts.findOne({ email: user.email });
    if (existing) {
      // Better Auth salva più ruoli come testo separato da virgole.
      const role = roles.join(',');
      if (existing['role'] !== role)
        await accounts.updateOne({ _id: existing._id }, { $set: { role, updatedAt: new Date() } });
      continue;
    }
    await auth.api.createUser({
      body: {
        email: user.email,
        password: user.password,
        name: `${user.username} Demo`,
        role: roles,
        data: { emailVerified: true, givenName: user.username, familyName: 'Demo' },
      },
    });
  }
  console.log(`Account di prova pronti. Credenziali: ${path}`);
}

/** L'organizzatore di prova, con owner come gestore e staff come addetto. */
async function seedDemoOrganizer(db: Db, client: MongoClient) {
  const accounts = db.collection('user');
  const owner = await accounts.findOne({ email: 'owner@eventflow.test' });
  const staff = await accounts.findOne({ email: 'staff@eventflow.test' });
  if (!owner || !staff) return;
  const organizers = db.collection('organizer');
  let organizer = await organizers.findOne({ managerId: owner._id });
  if (!organizer) {
    const id = randomUUID();
    await runTransaction(client, async (session) => {
      const now = new Date();
      await organizers.insertOne(
        {
          _id: id as never,
          ...DEMO_ORGANIZER,
          managerId: owner._id,
          version: 1,
          createdAt: now,
          updatedAt: now,
        },
        { session },
      );
      await accounts.updateOne({ _id: owner._id }, { $set: { organizerId: id } }, { session });
      await publish(db, session, IDENTITY_EVENTS.organizerRegistered, id, 1, {
        organizerId: id,
        ...DEMO_ORGANIZER,
        manager: {
          userId: owner._id.toHexString(),
          email: String(owner['email']),
          givenName: String(owner['givenName'] ?? 'owner'),
          familyName: String(owner['familyName'] ?? 'Demo'),
        },
      });
    });
    organizer = await organizers.findOne({ _id: id as never });
  }
  if (organizer && !staff['staffCode'])
    await seedDemoStaff(db, client, staff, String(organizer._id));
}

async function seedDemoStaff(
  db: Db,
  client: MongoClient,
  staff: WithId<Document>,
  organizerId: string,
) {
  await runTransaction(client, async (session) => {
    const staffCode = newStaffCode();
    await db
      .collection('user')
      .updateOne(
        { _id: staff._id },
        { $set: { organizerId, staffCode, staffVersion: 1, updatedAt: new Date() } },
        { session },
      );
    await publish(db, session, IDENTITY_EVENTS.staffCreated, organizerId, 1, {
      organizerId,
      userId: staff._id.toHexString(),
      staffCode,
      email: String(staff['email']),
      givenName: String(staff['givenName'] ?? 'staff'),
      familyName: String(staff['familyName'] ?? 'Demo'),
      active: staff['banned'] !== true,
    });
  });
}

const STAFF_BACKFILL = 'passo-4a-addetti-a-ticket';

/**
 * Dal passo 4a Ticket tiene una copia degli addetti, per le assegnazioni e gli ingressi. Gli
 * addetti creati prima non gli sono mai arrivati: si annunciano di nuovo, una volta sola, con la
 * versione che hanno già. Il catalogo li conosce già e li ignora (versione non più nuova); Ticket
 * li salva. Il documento in «backfills» dice che il lavoro è fatto.
 */
async function announceExistingStaff(db: Db, client: MongoClient) {
  const backfills = db.collection<{ _id: string; doneAt: Date; count: number }>('backfills');
  if (await backfills.findOne({ _id: STAFF_BACKFILL })) return;
  await runTransaction(client, async (session) => {
    if (await backfills.findOne({ _id: STAFF_BACKFILL }, { session })) return;
    const staff = await db
      .collection('user')
      .find({ staffCode: { $type: 'string' }, organizerId: { $type: 'string' } }, { session })
      .toArray();
    for (const member of staff)
      await publish(
        db,
        session,
        IDENTITY_EVENTS.staffUpdated,
        String(member['organizerId']),
        Number(member['staffVersion'] ?? 1),
        {
          organizerId: String(member['organizerId']),
          userId: member._id.toHexString(),
          staffCode: String(member['staffCode']),
          email: String(member['email']),
          givenName: String(member['givenName'] ?? 'staff'),
          familyName: String(member['familyName'] ?? 'Demo'),
          active: member['banned'] !== true,
        },
      );
    await backfills.insertOne(
      { _id: STAFF_BACKFILL, doneAt: new Date(), count: staff.length },
      { session },
    );
  });
}

export async function seedIdentity(env: NodeJS.ProcessEnv) {
  const config = readIdentityConfig(env);
  const client = await createMongoClient(config.IDENTITY_MONGODB_URL, 'identity-seed').connect();
  try {
    const db = client.db(databaseName(config.IDENTITY_MONGODB_URL));
    const auth = createAuth(config, db, client);
    await seedAdmin(db, client, auth, config);
    await seedDemoUsers(db, auth);
    await seedDemoOrganizer(db, client);
    await announceExistingStaff(db, client);
  } finally {
    await client.close();
  }
}

if (require.main === module)
  seedIdentity(process.env).catch((error: unknown) => {
    console.error('Installazione di Identity non riuscita.', error);
    process.exitCode = 1;
  });
