/**
 * Passo 7b: le recensioni passano a Review, che riceve le date degli eventi e gli ingressi con i
 * messaggi. Quelli di prima non gli sono mai stati annunciati: senza questo travaso i clienti già
 * entrati a un evento pubblicato prima dell'arrivo del servizio non potrebbero mai recensirlo. Lo
 * script li copia una volta sola, all'avvio, dai database di chi li possiede. È un travaso di
 * installazione, come quelli dei cruscotti e delle email: a sistema acceso Review non legge il
 * database di nessun altro. Le sorgenti vengono solo lette.
 *
 * Usa l'amministratore di MongoDB, come mongo-setup.mjs: la password sta in secrets.json.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { MongoClient } from 'mongodb';

export const BACKFILL = 'passo-7b-eventi-e-ingressi';

export async function backfillReviews({ events, tickets, reviews }) {
  const done = reviews.collection('backfills');
  if (await done.findOne({ _id: BACKFILL })) return null;
  const now = new Date();
  // $setOnInsert: un dato già arrivato con un messaggio è più recente e resta com'è.
  async function copy(source, target, convert) {
    let count = 0;
    for await (const document of source) {
      const { _id, ...fields } = convert(document);
      await reviews
        .collection(target)
        .updateOne({ _id }, { $setOnInsert: fields }, { upsert: true });
      count++;
    }
    return count;
  }
  const published = await copy(
    events.collection('events').find({
      'publication.state': 'PUBLISHED',
      configuration: { $ne: null },
    }),
    'events',
    (event) => ({
      _id: event._id,
      title: event.title,
      startsAt: event.configuration.startsAt,
      endsAt: event.configuration.endsAt,
      version: Math.max(1, event.announcedVersion),
      updatedAt: now,
    }),
  );
  const attendances = await copy(
    tickets.collection('tickets').find({ entry: { $ne: null } }),
    'attendances',
    (ticket) => ({
      _id: ticket._id,
      eventId: ticket.eventId,
      customerId: ticket.buyerSubject,
      enteredAt: ticket.entry.at,
    }),
  );
  // Il segno per ultimo: se qualcosa si interrompe, al prossimo avvio si ripete tutto.
  await done.insertOne({ _id: BACKFILL, doneAt: now, count: published + attendances });
  return { events: published, attendances };
}

async function main() {
  const hosts = (process.env.MONGO_HOSTS ?? '').split(',').filter(Boolean);
  const replicaSet = process.env.MONGO_REPLICA_SET || 'rs0';
  const directory = process.env.CONFIG_DIR ?? '/config';
  const { MONGO_ROOT_PASSWORD } = JSON.parse(readFileSync(`${directory}/secrets.json`, 'utf8'));
  const client = new MongoClient(
    `mongodb://root:${MONGO_ROOT_PASSWORD}@${hosts.join(',')}/?replicaSet=${replicaSet}&authSource=admin`,
    { writeConcern: { w: 'majority', journal: true }, serverSelectionTimeoutMS: 30_000 },
  );
  try {
    const result = await backfillReviews(
      Object.fromEntries(['events', 'tickets', 'reviews'].map((name) => [name, client.db(name)])),
    );
    if (result)
      console.log(
        `Recensioni: copiati in Review ${result.events} eventi e ${result.attendances} ingressi.`,
      );
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
