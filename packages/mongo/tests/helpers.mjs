/**
 * Strumenti comuni ai test di @eventflow/mongo. Si collegano come amministratore e lavorano su un
 * database temporaneo, cancellato alla fine: i dati del sito non vengono toccati.
 * Si lanciano con: docker compose run --rm test-mongo
 */
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createMongoClient } from '../dist/index.js';

export function rootUrl(database = '') {
  const { MONGO_ROOT_PASSWORD, MONGO_HOSTS, MONGO_REPLICA_SET } = process.env;
  if (!MONGO_ROOT_PASSWORD || !MONGO_HOSTS || !MONGO_REPLICA_SET)
    throw new Error('Mancano le variabili di MongoDB: lancia i test con il servizio test-mongo');
  return `mongodb://root:${MONGO_ROOT_PASSWORD}@${MONGO_HOSTS}/${database}?replicaSet=${MONGO_REPLICA_SET}&authSource=admin`;
}

/** Un database nuovo per ogni file di test. */
export async function temporaryDatabase() {
  const name = `test-${randomUUID()}`;
  const client = await createMongoClient(rootUrl(), 'saes-test').connect();
  return {
    client,
    db: client.db(name),
    async drop() {
      await client.db(name).dropDatabase();
      await client.close();
    },
  };
}

/** Un messaggio valido per @eventflow/event-contracts. */
export const envelope = (eventType = 'MongoProbe.v1') => ({
  eventId: randomUUID(),
  eventType,
  schemaVersion: 1,
  aggregateId: randomUUID(),
  aggregateVersion: 1,
  occurredAt: new Date().toISOString(),
  correlationId: randomUUID(),
  producer: 'tickets',
  data: { probe: true },
});

/** Aspetta la promessa, ma non oltre `ms` millisecondi. */
export async function within(ms, promise, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Ripete il controllo finché restituisce un valore, per al massimo `ms` millisecondi. */
export async function eventually(check, ms = 10_000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('Condizione non raggiunta in tempo');
    await sleep(100);
  }
}
