/**
 * Outbox e inbox su MongoDB, e il percorso completo: outbox → MessageWorker → RabbitMQ.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Broker, MessageWorker } from '@eventflow/messaging';
import {
  applySchema,
  enqueue,
  firstDelivery,
  messagingSchema,
  MongoOutbox,
  runTransaction,
} from '../dist/index.js';
import { cleanBroker } from '../../../tests/helpers/broker.mjs';
import { envelope, eventually, temporaryDatabase, within } from './helpers.mjs';

let mongo;
const outboxDocument = (id) => mongo.db.collection('outbox').findOne({ _id: id });
const makeAvailable = (id) =>
  mongo.db.collection('outbox').updateOne({ _id: id }, { $set: { availableAt: new Date(0) } });

before(async () => {
  mongo = await temporaryDatabase();
  await applySchema(mongo.db, {
    ...messagingSchema,
    effects: { validator: {}, indexes: [] },
  });
});

after(() => mongo?.drop());

test('outbox: 6 copie pubblicano insieme 30 messaggi, ognuno una volta sola', async () => {
  const ids = [];
  for (let index = 0; index < 30; index++) {
    const event = envelope();
    ids.push(event.eventId);
    await runTransaction(mongo.client, (session) => enqueue(mongo.db, session, event));
  }
  const outbox = new MongoOutbox(mongo.db);
  const claimed = [];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (;;) {
        const message = await outbox.claim();
        if (!message) return;
        claimed.push(message.id);
        await outbox.settle(message.id, message.lease, true, message.attempts);
      }
    }),
  );
  assert.equal(claimed.length, 30, 'nessun messaggio preso due volte');
  assert.deepEqual([...claimed].sort(), [...ids].sort());
  assert.equal(await mongo.db.collection('outbox').countDocuments({ sentAt: null }), 0);
});

test('outbox: prenotazione scaduta, chiusura in ritardo e tentativo fallito', async () => {
  const event = envelope();
  await runTransaction(mongo.client, (session) => enqueue(mongo.db, session, event));
  const outbox = new MongoOutbox(mongo.db);

  const first = await outbox.claim();
  assert.equal(first.id, event.eventId);
  assert.equal(first.attempts, 1);
  // Finché la prenotazione vale, nessun altro prende il messaggio.
  assert.equal(await outbox.claim(), null);
  // Chi non ha la prenotazione non può chiudere il tentativo.
  await outbox.settle(event.eventId, randomUUID(), true, first.attempts);
  assert.equal((await outboxDocument(event.eventId)).sentAt, null);

  // Chi l'aveva preso si è fermato: scaduta la prenotazione, il messaggio torna disponibile.
  await makeAvailable(event.eventId);
  const second = await outbox.claim();
  assert.equal(second.id, event.eventId);
  assert.equal(second.attempts, 2);
  // Il primo arriva in ritardo: la sua chiusura non vale più.
  await outbox.settle(event.eventId, first.lease, true, first.attempts);
  assert.equal((await outboxDocument(event.eventId)).sentAt, null);

  // Tentativo fallito: il messaggio torna in coda, ma solo più tardi.
  await outbox.settle(event.eventId, second.lease, false, second.attempts);
  const retried = await outboxDocument(event.eventId);
  assert.equal(retried.lease, null);
  assert.equal(retried.sentAt, null);
  assert.equal(await outbox.claim(), null);

  // Alla fine il messaggio viene pubblicato.
  await makeAvailable(event.eventId);
  const third = await outbox.claim();
  await outbox.settle(third.id, third.lease, true, third.attempts);
  const sent = await outboxDocument(event.eventId);
  assert.ok(sent.sentAt instanceof Date);
  assert.equal(sent.attempts, 3);
});

test('inbox: lo stesso messaggio consegnato 10 volte insieme ha effetto una volta', async () => {
  const eventId = randomUUID();
  const effects = mongo.db.collection('effects');
  await effects.insertOne({ _id: eventId, count: 0 });
  const handled = await Promise.all(
    Array.from({ length: 10 }, () =>
      runTransaction(mongo.client, async (session) => {
        if (!(await firstDelivery(mongo.db, session, eventId))) return false;
        await effects.updateOne({ _id: eventId }, { $inc: { count: 1 } }, { session });
        return true;
      }),
    ),
  );
  assert.equal(handled.filter(Boolean).length, 1);
  assert.equal((await effects.findOne({ _id: eventId })).count, 1);
  // Una consegna che arriva molto dopo viene riconosciuta e ignorata.
  const late = await runTransaction(mongo.client, (session) =>
    firstDelivery(mongo.db, session, eventId),
  );
  assert.equal(late, false);
});

test('MessageWorker: dall’outbox di MongoDB a RabbitMQ, poi segnato come pubblicato', async () => {
  const namespace = `eventflow-test-${randomUUID()}`;
  const event = envelope();
  let deliver;
  const delivered = new Promise((resolve) => {
    deliver = resolve;
  });
  const broker = new Broker({
    url: process.env.AMQP_URL,
    namespace,
    consumer: 'tickets',
    routes: { tickets: [event.eventType] },
  });
  const worker = new MessageWorker(broker, new MongoOutbox(mongo.db), async (message) => {
    if (message.eventId === event.eventId) deliver(message);
  });
  try {
    await runTransaction(mongo.client, (session) => enqueue(mongo.db, session, event));
    worker.start();
    const message = await within(30_000, delivered, 'Il messaggio non è arrivato da RabbitMQ');
    assert.deepEqual(message, event);
    const sentAt = await eventually(async () => (await outboxDocument(event.eventId))?.sentAt);
    assert.ok(sentAt instanceof Date);
  } finally {
    await worker.stop();
    await cleanBroker(namespace);
  }
});
