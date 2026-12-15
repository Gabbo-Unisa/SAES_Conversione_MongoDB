/**
 * Prepara MongoDB. Gira a ogni avvio, nel container «setup», prima dei microservizi.
 *
 * 1. La prima volta unisce le tre copie in un «replica set»: una copia principale riceve le
 *    scritture, le altre due la seguono. Se la principale si guasta, le altre due ne eleggono una
 *    nuova, perché insieme sono la maggioranza (2 su 3).
 * 2. Crea per ogni microservizio un utente che legge e scrive solo nel proprio database. A ogni
 *    avvio gli rimette la password di secrets.json e i permessi previsti.
 * 3. Per i servizi che usano già MongoDB applica il loro schema: raccolte, regole e indici
 *    (funzione applyMongoSchema in services/<servizio>/dist/mongo-schema.js).
 *
 * È l'unico programma che usa l'amministratore (root): la sua password resta in secrets.json e
 * non compare nel file .env letto dai servizi. Deriva dallo script di preparazione della
 * simulazione dell'ultimo posto (simulazioni/ultimo-posto-mongodb/src/setup.mjs).
 */
import { existsSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { MongoClient } from 'mongodb';

// Servizio e cartella con dist/mongo-schema.js. Il BFF (l'API Gateway) ha il suo database dal
// passo 3: contatori dei limiti e connessioni del tempo reale, al posto di Redis.
const folders = {
  identity: 'services/identity',
  events: 'services/events',
  reservations: 'services/reservations',
  orders: 'services/orders',
  payments: 'services/payments',
  tickets: 'services/tickets',
  analytics: 'services/analytics',
  notification: 'services/notification',
  reviews: 'services/reviews',
  bff: 'apps/bff',
};
const services = Object.keys(folders);
const READY_TIMEOUT_MS = 120_000;
const RETRY_INTERVAL_MS = 500;

const hosts = (process.env.MONGO_HOSTS ?? '').split(',').filter(Boolean);
if (hosts.length !== 3) throw new Error('MONGO_HOSTS deve elencare le tre copie di MongoDB');
const replicaSet = process.env.MONGO_REPLICA_SET || 'rs0';
const directory = process.env.CONFIG_DIR ?? '/config';
const secrets = JSON.parse(readFileSync(`${directory}/secrets.json`, 'utf8'));
if (!secrets.MONGO_ROOT_PASSWORD) throw new Error('Manca la password di root di MongoDB');
const root = `root:${secrets.MONGO_ROOT_PASSWORD}`;

/** Ripete il controllo finché non va a buon fine, per al massimo due minuti. */
async function until(describe, check) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let last;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    if (Date.now() > deadline)
      throw new Error(`Tempo scaduto: ${describe}. ${last?.message ?? ''}`);
    await sleep(RETRY_INTERVAL_MS);
  }
}

// 1. Il replica set. Collegamento diretto alla prima copia, perché il replica set potrebbe non
//    esistere ancora. La prima copia è quella preferita come principale (priorità più alta).
const direct = new MongoClient(
  `mongodb://${root}@${hosts[0]}/?directConnection=true&authSource=admin`,
  { serverSelectionTimeoutMS: 5000 },
);
try {
  const admin = direct.db('admin');
  await until('la prima copia di MongoDB non risponde', () => admin.command({ ping: 1 }));
  const initialized = await admin.command({ replSetGetStatus: 1 }).then(
    () => true,
    (error) => {
      if (error.codeName === 'NotYetInitialized') return false;
      throw error;
    },
  );
  if (!initialized) {
    const config = {
      _id: replicaSet,
      members: hosts.map((host, index) => ({ _id: index, host, priority: index === 0 ? 2 : 1 })),
    };
    await until('le copie di MongoDB non riescono a unirsi', async () => {
      try {
        await admin.command({ replSetInitiate: config });
      } catch (error) {
        if (error.codeName !== 'AlreadyInitialized') throw error;
      }
      return true;
    });
    console.log('Replica set di MongoDB creato.');
  }
  const status = await until('manca la copia principale o una copia secondaria', async () => {
    const current = await admin.command({ replSetGetStatus: 1 });
    const states = current.members.map((member) => member.stateStr);
    const ready =
      states.filter((state) => state === 'PRIMARY').length === 1 &&
      states.filter((state) => state === 'SECONDARY').length === hosts.length - 1;
    return ready ? current : null;
  });
  for (const member of status.members) console.log(`  ${member.name}  ${member.stateStr}`);
} finally {
  await direct.close();
}

// 2 e 3. Utenti e schemi, attraverso il replica set: le scritture valgono quando le ha salvate
//    la maggioranza delle copie.
const client = new MongoClient(
  `mongodb://${root}@${hosts.join(',')}/?replicaSet=${replicaSet}&authSource=admin`,
  { writeConcern: { w: 'majority', journal: true }, serverSelectionTimeoutMS: 30_000 },
);
try {
  for (const service of services) {
    const password = secrets[`${service.toUpperCase()}_MONGO_PASSWORD`];
    if (!password) throw new Error(`Manca la password di MongoDB del servizio ${service}`);
    const db = client.db(service);
    // readWrite: leggere e scrivere i dati del proprio database. Niente altro: né gli altri
    // database, né la gestione degli utenti o del replica set.
    const roles = [{ role: 'readWrite', db: service }];
    const { users } = await db.command({ usersInfo: service });
    await db.command(
      users.length
        ? { updateUser: service, pwd: password, roles }
        : { createUser: service, pwd: password, roles },
    );
    const schema = `${folders[service]}/dist/mongo-schema.js`;
    if (existsSync(schema)) {
      const module = await import(pathToFileURL(schema).href);
      await (module.applyMongoSchema ?? module.default.applyMongoSchema)(db);
      console.log(`Schema di MongoDB del servizio ${service} aggiornato.`);
    }
  }
  console.log(
    `Utenti di MongoDB pronti (${services.join(', ')}): ognuno vede solo il suo database.`,
  );
} finally {
  await client.close();
}
