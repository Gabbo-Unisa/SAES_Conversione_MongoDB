/**
 * Passo 6b: le email passano da Ticket a Notification. Quelle che Ticket non ha ancora spedito
 * andrebbero perse, e quelle già spedite non vanno ripetute: questo script copia una volta sola,
 * all'avvio, la coda di Ticket in quella di Notification. Poi segna come già gestiti gli ordini
 * completati che in quella coda non ci sono (quelli importati dal vecchio sistema): se Order ne
 * ripete l'annuncio, non parte nessuna conferma. È un travaso di installazione, come quello dei
 * cruscotti: a sistema acceso Notification non legge il database di nessun altro. Le sorgenti
 * vengono solo lette.
 *
 * Usa l'amministratore di MongoDB, come mongo-setup.mjs: la password sta in secrets.json.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { MongoClient } from 'mongodb';

export const BACKFILL = 'passo-6b-email-gia-gestite';

export async function backfillNotification({ tickets, orders, notification }) {
  const done = notification.collection('backfills');
  if (await done.findOne({ _id: BACKFILL })) return null;
  const now = new Date();
  let count = 0;
  let pending = 0;
  for await (const delivery of tickets.collection('deliveries').find()) {
    const { _id, state, attempts, traceparent, createdAt } = delivery;
    // $setOnInsert: una conferma già presente in Notification resta com'è.
    await notification.collection('deliveries').updateOne(
      { _id },
      {
        $setOnInsert: {
          kind: 'CONFERMA',
          state,
          // Quelle da spedire ricominciano con tutti i tentativi.
          attempts: state === 'PENDING' ? 0 : attempts,
          nextRunAt: now,
          lease: null,
          traceparent: traceparent ?? null,
          createdAt: createdAt ?? now,
        },
      },
      { upsert: true },
    );
    count++;
    if (state === 'PENDING') pending++;
  }
  let handled = 0;
  const completed = orders
    .collection('orders')
    .find({ state: 'COMPLETATO' }, { projection: { _id: 1 } });
  for await (const { _id } of completed) {
    // Dopo la copia: un ordine con l'email ancora da spedire resta da spedire.
    const { upsertedCount } = await notification.collection('deliveries').updateOne(
      { _id },
      {
        $setOnInsert: {
          kind: 'CONFERMA',
          state: 'SKIPPED',
          attempts: 0,
          nextRunAt: now,
          lease: null,
          traceparent: null,
          createdAt: now,
        },
      },
      { upsert: true },
    );
    handled += upsertedCount;
  }
  await done.insertOne({ _id: BACKFILL, doneAt: now, count: count + handled });
  return { count, pending, handled };
}

async function main() {
  const directory = process.env.CONFIG_DIR ?? '/config';
  const { MONGO_ROOT_PASSWORD } = JSON.parse(readFileSync(`${directory}/secrets.json`, 'utf8'));
  if (!MONGO_ROOT_PASSWORD) throw new Error('Manca la password di root di MongoDB');
  const replicaSet = process.env.MONGO_REPLICA_SET || 'rs0';
  const client = new MongoClient(
    `mongodb://root:${MONGO_ROOT_PASSWORD}@${process.env.MONGO_HOSTS}/?replicaSet=${replicaSet}&authSource=admin`,
    { writeConcern: { w: 'majority', journal: true } },
  );
  try {
    await client.connect();
    const result = await backfillNotification({
      tickets: client.db('tickets'),
      orders: client.db('orders'),
      notification: client.db('notification'),
    });
    if (result)
      console.log(
        `Passo 6b: copiate in Notification ${result.count} email di Ticket (${result.pending} da spedire); altri ${result.handled} ordini già completati non ne riceveranno.`,
      );
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
