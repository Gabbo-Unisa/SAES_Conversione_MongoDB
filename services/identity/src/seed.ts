/**
 * Account di prova, creati dallo script di installazione (container "setup").
 *
 * Prende il posto della parte "utenti" di scripts/keycloak-seed.mjs: stessi utenti, stesse password
 * salvate nello stesso file (DEMO_USERS_FILE), così le prove e i test di prima continuano a valere.
 * Si può rieseguire: gli account che esistono già non vengono ricreati, i ruoli vengono riallineati.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createMongoClient, databaseName } from '@eventflow/mongo';
import { z } from 'zod';
import { createAuth, ROLES } from './auth';
import { readIdentityConfig } from './config';

const demoUserSchema = z.array(
  z.object({ username: z.string(), email: z.email(), password: z.string().min(8) }),
);

/** Ruoli degli account di prova: gli operatori vedono (e uno anche ripara) i servizi. */
function demoRoles(username: string): (typeof ROLES)[keyof typeof ROLES][] {
  if (username === 'operator') return [ROLES.opsView, ROLES.opsRecover];
  if (username === 'ops-viewer') return [ROLES.opsView];
  return [ROLES.customer];
}

export async function seedIdentity(env: NodeJS.ProcessEnv) {
  const config = readIdentityConfig(env);
  const client = await createMongoClient(config.IDENTITY_MONGODB_URL, 'identity-seed').connect();
  try {
    const db = client.db(databaseName(config.IDENTITY_MONGODB_URL));
    const auth = createAuth(config, db, client);
    const path = resolve(env['DEMO_USERS_FILE'] ?? 'work/local/demo-users.json');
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
          await accounts.updateOne(
            { _id: existing._id },
            { $set: { role, updatedAt: new Date() } },
          );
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
  } finally {
    await client.close();
  }
}

if (require.main === module)
  seedIdentity(process.env).catch((error: unknown) => {
    console.error('Creazione degli account di prova non riuscita.', error);
    process.exitCode = 1;
  });
