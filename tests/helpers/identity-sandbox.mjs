/**
 * Identity di prova per i test d'integrazione, separato dal sito:
 *   node --env-file=/config/.env tests/helpers/identity-sandbox.mjs <file di test...>
 * (lo lanciano i servizi test-identity e test-realtime di compose.yaml).
 *
 * 1. Crea due database MongoDB temporanei (Identity e BFF), ognuno con un utente che vede solo
 *    il suo, e applica gli stessi schemi dello script di installazione.
 * 2. Prepara gli account di prova (seed) nel database temporaneo, con file delle password
 *    temporanei.
 * 3. Avvia una copia di Identity su 127.0.0.1, con code RabbitMQ di un namespace temporaneo: i
 *    messaggi dei test non arrivano al catalogo del sito.
 * 4. Lancia i test con le variabili che puntano a questa copia.
 * 5. Alla fine ferma Identity e cancella database, utenti, code e file temporanei.
 *
 * Serve la password di root di MongoDB (MONGO_ROOT_PASSWORD), come per test-mongo.
 */
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { MongoClient } from 'mongodb';
import { cleanBroker } from './broker.mjs';

const IDENTITY_PORT = 14005;
const READY_TIMEOUT_MS = 60_000;
const files = process.argv.slice(2);
if (!files.length) throw new Error('Indica i file di test da lanciare');

const hosts = process.env.MONGO_HOSTS;
const replicaSet = process.env.MONGO_REPLICA_SET || 'rs0';
const rootPassword = process.env.MONGO_ROOT_PASSWORD;
if (!hosts || !rootPassword) throw new Error('Servono MONGO_HOSTS e MONGO_ROOT_PASSWORD');

const suffix = randomBytes(4).toString('hex');
const namespace = `eventflow-test-${randomUUID()}`;
const work = mkdtempSync(join(tmpdir(), 'identity-sandbox-'));
const databases = {
  identity: { name: `identity_t${suffix}`, schema: 'services/identity/dist/mongo-schema.js' },
  bff: { name: `bff_t${suffix}`, schema: 'apps/bff/dist/mongo-schema.js' },
};

const root = new MongoClient(
  `mongodb://root:${encodeURIComponent(rootPassword)}@${hosts}/?replicaSet=${replicaSet}&authSource=admin`,
  { writeConcern: { w: 'majority' } },
);
const urls = {};
let identity;

/** Avvia un programma Node con le variabili date; restituisce il processo. */
function run(args, env, options = {}) {
  return spawn(process.execPath, args, { env, stdio: 'inherit', ...options });
}
const exited = (child) =>
  new Promise((done) => {
    if (child.exitCode !== null || child.signalCode !== null) done(child.exitCode ?? 1);
    else child.once('exit', (code, signal) => done(code ?? (signal ? 1 : 0)));
  });

async function prepareDatabases() {
  await root.connect();
  for (const { name, schema } of Object.values(databases)) {
    const password = randomBytes(18).toString('hex');
    const db = root.db(name);
    await db.command({ createUser: name, pwd: password, roles: [{ role: 'readWrite', db: name }] });
    const module = await import(pathToFileURL(resolve(schema)).href);
    await (module.applyMongoSchema ?? module.default.applyMongoSchema)(db);
    urls[name] =
      `mongodb://${name}:${password}@${hosts}/${name}?replicaSet=${replicaSet}&authSource=${name}`;
  }
}

async function waitReady(url) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (identity.exitCode !== null) throw new Error('Identity di prova si è fermato');
    const ok = await fetch(url, { signal: AbortSignal.timeout(2_000) }).then(
      (response) => response.ok,
      () => false,
    );
    if (ok) return;
    await sleep(500);
  }
  throw new Error('Identity di prova non è pronto');
}

async function cleanup() {
  if (identity && identity.exitCode === null && identity.signalCode === null) {
    identity.kill('SIGTERM');
    const stopped = await Promise.race([exited(identity).then(() => true), sleep(10_000)]);
    // Se non si ferma entro 10 secondi, lo si ferma a forza: i dati di prova si cancellano comunque.
    if (!stopped) {
      identity.kill('SIGKILL');
      await exited(identity);
    }
    console.log('Identity di prova fermato.');
  }
  for (const { name } of Object.values(databases)) {
    const db = root.db(name);
    await db.dropDatabase().catch(() => {});
    await db.command({ dropUser: name }).catch(() => {});
  }
  await root.close().catch(() => {});
  await cleanBroker(namespace).catch(() => {});
  rmSync(work, { recursive: true, force: true });
  console.log('Database, utenti e code di prova cancellati.');
}

let code = 1;
try {
  await prepareDatabases();
  const origin = `http://127.0.0.1:${IDENTITY_PORT}`;
  const env = {
    ...process.env,
    MESSAGE_NAMESPACE: namespace,
    IDENTITY_MONGODB_URL: urls[databases.identity.name],
    BFF_MONGODB_URL: urls[databases.bff.name],
    IDENTITY_URL: origin,
    IDENTITY_INTERNAL_URL: `${origin}/api/v1/identity`,
    DEMO_USERS_FILE: join(work, 'demo-users.json'),
    ADMIN_CREDENTIALS_FILE: join(work, 'admin.json'),
    // Un secondo nome del sito, e un client Google finto: i test leggono solo l'indirizzo a cui
    // Google rimanderebbe, senza mai chiamare Google.
    PUBLIC_ORIGINS: `${process.env.PUBLIC_ORIGIN},${new URL(process.env.PUBLIC_ORIGIN).protocol}//localhost:18999`,
    GOOGLE_CLIENT_ID: 'client-di-prova',
    GOOGLE_CLIENT_SECRET: 'segreto-di-prova',
  };
  delete env.MONGO_ROOT_PASSWORD;
  const seeded = await exited(run(['services/identity/dist/seed.js'], env));
  if (seeded !== 0) throw new Error('Account di prova non creati');
  identity = run(
    ['dist/main.js'],
    { ...env, PORT: String(IDENTITY_PORT), HOST: '127.0.0.1' },
    {
      cwd: resolve('services/identity'),
    },
  );
  await waitReady(`${origin}/health/ready`);
  console.log(`Identity di prova pronto (database ${databases.identity.name}).`);
  code = await exited(
    run(['--test', '--test-concurrency=1', '--test-timeout=120000', ...files], env),
  );
} catch (error) {
  console.error(error);
} finally {
  await cleanup();
}
process.exitCode = code;
