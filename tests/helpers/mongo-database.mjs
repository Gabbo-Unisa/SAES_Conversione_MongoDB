/**
 * Database MongoDB temporaneo per i test di un servizio, con il suo schema (raccolte, regole e
 * indici, come li prepara mongo-setup all'avvio). I test si collegano come amministratore a un
 * database nuovo, cancellato alla fine: i dati del sito non vengono toccati.
 */
import { randomUUID } from 'node:crypto';
import { createMongoClient } from '../../packages/mongo/dist/index.js';

function rootUrl(database) {
  const { MONGO_ROOT_PASSWORD, MONGO_HOSTS, MONGO_REPLICA_SET } = process.env;
  if (!MONGO_ROOT_PASSWORD || !MONGO_HOSTS || !MONGO_REPLICA_SET)
    throw new Error(
      'Mancano le variabili di MongoDB: lancia i test con un servizio test-* di Compose',
    );
  return `mongodb://root:${encodeURIComponent(MONGO_ROOT_PASSWORD)}@${MONGO_HOSTS}/${database}?replicaSet=${MONGO_REPLICA_SET}&authSource=admin`;
}

export async function mongoDatabase(service, applyMongoSchema) {
  const name = `test-${service}-${randomUUID()}`;
  const url = rootUrl(name);
  const client = await createMongoClient(url, 'saes-test').connect();
  const db = client.db(name);
  async function close() {
    try {
      await db.dropDatabase();
    } finally {
      await client.close();
    }
  }
  try {
    await applyMongoSchema(db);
    return { client, db, url, close };
  } catch (error) {
    await close();
    throw error;
  }
}
