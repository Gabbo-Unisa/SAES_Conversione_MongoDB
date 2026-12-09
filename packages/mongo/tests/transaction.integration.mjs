/**
 * Transazioni e regole delle raccolte, su un vero replica set di tre copie.
 * Le prove di concorrenza fanno partire molte transazioni insieme sullo stesso documento.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  applySchema,
  isDuplicateKey,
  messagingSchema,
  runTransaction,
  TooLateError,
} from '../dist/index.js';
import { temporaryDatabase } from './helpers.mjs';

let mongo;

before(async () => {
  mongo = await temporaryDatabase();
  await applySchema(mongo.db, {
    ...messagingSchema,
    counters: {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['value'],
          properties: { value: { bsonType: 'int', minimum: 0 } },
        },
      },
      indexes: [],
    },
    slots: {
      validator: { $jsonSchema: { bsonType: 'object', required: ['buyer', 'saleId'] } },
      indexes: [
        { name: 'slots_buyer_sale', key: { buyer: 1, saleId: 1 }, options: { unique: true } },
      ],
    },
  });
});

after(() => mongo?.drop());

test('40 transazioni sullo stesso contatore: ogni incremento conta una volta sola', async () => {
  const counters = mongo.db.collection('counters');
  await counters.insertOne({ _id: 'contatore', value: 0 });
  let attempts = 0;
  // Ognuna legge il valore e poi scrive valore + 1: senza transazione molti incrementi si
  // perderebbero, perché due richieste leggerebbero lo stesso valore.
  await Promise.all(
    Array.from({ length: 40 }, () =>
      runTransaction(mongo.client, async (session) => {
        attempts++;
        const { value } = await counters.findOne({ _id: 'contatore' }, { session });
        await counters.updateOne({ _id: 'contatore' }, { $set: { value: value + 1 } }, { session });
      }),
    ),
  );
  assert.equal((await counters.findOne({ _id: 'contatore' })).value, 40);
  assert.ok(attempts > 40, 'almeno una transazione è ripartita dopo un conflitto');
});

test('20 richieste uguali insieme: un solo documento, le altre trovano il primo', async () => {
  const slots = mongo.db.collection('slots');
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, request) =>
      runTransaction(mongo.client, async (session) => {
        const existing = await slots.findOne(
          { buyer: 'cliente-1', saleId: 'vendita-1' },
          { session },
        );
        if (existing) return 'già presente';
        await slots.insertOne(
          { _id: randomUUID(), buyer: 'cliente-1', saleId: 'vendita-1', request },
          { session },
        );
        return 'creato';
      }),
    ),
  );
  assert.equal(results.filter((result) => result === 'creato').length, 1);
  assert.equal(await slots.countDocuments({ buyer: 'cliente-1', saleId: 'vendita-1' }), 1);
});

test('un doppione vero non si ripete all’infinito: l’errore arriva a chi chiama', async () => {
  const slots = mongo.db.collection('slots');
  const insert = () =>
    runTransaction(mongo.client, (session) =>
      slots.insertOne({ _id: randomUUID(), buyer: 'cliente-2', saleId: 'vendita-1' }, { session }),
    );
  await insert();
  await assert.rejects(insert(), (error) => isDuplicateKey(error));
});

test('scadenza già passata: la transazione non comincia nemmeno', async () => {
  let called = false;
  await assert.rejects(
    runTransaction(
      mongo.client,
      async () => {
        called = true;
      },
      { deadline: Date.now() - 1 },
    ),
    TooLateError,
  );
  assert.equal(called, false);
});

test('le regole delle raccolte valgono per ogni scrittura, anche fuori dal codice dei servizi', async () => {
  const DOCUMENT_VALIDATION_FAILURE = 121;
  await assert.rejects(mongo.db.collection('counters').insertOne({ _id: 'x', value: -1 }), {
    code: DOCUMENT_VALIDATION_FAILURE,
  });
  // Nell'outbox il codice del documento deve essere il codice del messaggio.
  await assert.rejects(
    mongo.db.collection('outbox').insertOne({
      _id: randomUUID(),
      envelope: { eventId: randomUUID(), eventType: 'MongoProbe.v1' },
      availableAt: new Date(),
      sentAt: null,
      lease: null,
      attempts: 0,
    }),
    { code: DOCUMENT_VALIDATION_FAILURE },
  );
});

test('lo schema si può riapplicare, ma un indice cambiato richiede una migrazione', async () => {
  await applySchema(mongo.db, messagingSchema);
  const indexed = (key) => ({
    indexed: { validator: {}, indexes: [{ name: 'indexed_code', key, options: { unique: true } }] },
  });
  await applySchema(mongo.db, indexed({ code: 1 }));
  await applySchema(mongo.db, indexed({ code: 1 }));
  await assert.rejects(applySchema(mongo.db, indexed({ code: 1, other: 1 })), /migrazione/);
});
