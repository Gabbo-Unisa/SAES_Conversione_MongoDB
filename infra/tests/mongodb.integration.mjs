/**
 * MongoDB come lo prepara il deploy con docker compose: replica set di tre copie, accesso solo con
 * credenziali, e ogni servizio chiuso nel proprio database (nessuno legge quello di un altro).
 * Si lancia con: docker compose run --rm test-mongo
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';

const UNAUTHORIZED = 13;
const services = [
  'identity',
  'events',
  'reservations',
  'orders',
  'payments',
  'tickets',
  'analytics',
  'notification',
  'reviews',
];
const { MONGO_ROOT_PASSWORD, MONGO_HOSTS, MONGO_REPLICA_SET } = process.env;
const hosts = (MONGO_HOSTS ?? '').split(',').filter(Boolean);
const connect = (url) => new MongoClient(url, { serverSelectionTimeoutMS: 10_000 }).connect();

test('MongoDB è un replica set con una copia principale e due secondarie', async () => {
  assert.equal(hosts.length, 3);
  const client = await connect(
    `mongodb://root:${MONGO_ROOT_PASSWORD}@${MONGO_HOSTS}/?replicaSet=${MONGO_REPLICA_SET}&authSource=admin`,
  );
  try {
    const status = await client.db('admin').command({ replSetGetStatus: 1 });
    assert.equal(status.set, MONGO_REPLICA_SET);
    assert.deepEqual(status.members.map((member) => member.stateStr).sort(), [
      'PRIMARY',
      'SECONDARY',
      'SECONDARY',
    ]);
    assert.deepEqual(status.members.map((member) => member.name).sort(), [...hosts].sort());
  } finally {
    await client.close();
  }
});

test('senza credenziali MongoDB non mostra i dati', async () => {
  const client = await connect(`mongodb://${hosts[0]}/?directConnection=true`);
  try {
    await assert.rejects(client.db('admin').command({ listDatabases: 1 }), {
      code: UNAUTHORIZED,
    });
    await assert.rejects(client.db('tickets').collection('probe').findOne({}), {
      code: UNAUTHORIZED,
    });
  } finally {
    await client.close();
  }
});

test('ogni servizio legge e scrive solo nel proprio database', async () => {
  for (const service of services) {
    const url = process.env[`${service.toUpperCase()}_MONGODB_URL`];
    assert.ok(url, `manca ${service.toUpperCase()}_MONGODB_URL`);
    const client = await connect(url);
    try {
      const probe = client.db(service).collection(`probe-${randomUUID()}`);
      const { insertedId } = await probe.insertOne({ at: new Date() });
      assert.ok(await probe.findOne({ _id: insertedId }));
      await probe.drop();
      for (const other of services.filter((name) => name !== service)) {
        const foreign = client.db(other).collection('probe');
        await assert.rejects(
          foreign.findOne({}),
          { code: UNAUTHORIZED },
          `${service} legge il database di ${other}`,
        );
        await assert.rejects(
          foreign.insertOne({}),
          { code: UNAUTHORIZED },
          `${service} scrive nel database di ${other}`,
        );
      }
      // Niente amministrazione: né il replica set né gli utenti.
      await assert.rejects(client.db('admin').command({ replSetGetStatus: 1 }), {
        code: UNAUTHORIZED,
      });
      await assert.rejects(
        client
          .db(service)
          .command({ createUser: `intruso-${randomUUID()}`, pwd: randomUUID(), roles: [] }),
        { code: UNAUTHORIZED },
      );
    } finally {
      await client.close();
    }
  }
});

test('la password di root di MongoDB non è nella configurazione dei servizi', () => {
  assert.ok(MONGO_ROOT_PASSWORD, 'manca MONGO_ROOT_PASSWORD');
  const leaks = Object.entries(process.env)
    .filter(
      ([name, value]) => name !== 'MONGO_ROOT_PASSWORD' && value?.includes(MONGO_ROOT_PASSWORD),
    )
    .map(([name]) => name);
  assert.deepEqual(leaks, []);
});
