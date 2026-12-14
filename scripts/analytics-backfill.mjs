/**
 * Passo 6a: i cruscotti passano ad Analytics, che da ora riceve i dati con i messaggi. Quelli di
 * prima non sono mai stati annunciati a lui: questo script li copia una volta sola, all'avvio, dai
 * database di chi li possiede. È un travaso di installazione, come quelli da PostgreSQL: a sistema
 * acceso Analytics non legge il database di nessun altro. Le sorgenti vengono solo lette.
 *
 * Usa l'amministratore di MongoDB, come mongo-setup.mjs: la password sta in secrets.json.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { MongoClient } from 'mongodb';

export const BACKFILL = 'passo-6a-dati-dei-cruscotti';

export async function backfillAnalytics({ identity, events, orders, tickets, analytics }) {
  const done = analytics.collection('backfills');
  if (await done.findOne({ _id: BACKFILL })) return null;
  const now = new Date();
  // $setOnInsert: un dato già arrivato con un messaggio è più recente e resta com'è.
  async function copy(source, target, convert) {
    let count = 0;
    for await (const document of source) {
      const { _id, ...fields } = convert(document);
      await analytics
        .collection(target)
        .updateOne({ _id }, { $setOnInsert: fields }, { upsert: true });
      count++;
    }
    return count;
  }
  const organizer = ({ _id, name, version }) => ({
    _id,
    name,
    version: Math.max(1, version ?? 1),
    updatedAt: now,
  });
  // Prima la denominazione di Identity, che è la fonte; poi quelle note solo a Event.
  await copy(identity.collection('organizer').find(), 'organizers', organizer);
  await copy(events.collection('organizers').find(), 'organizers', organizer);
  const published = await copy(
    events.collection('events').find({
      'publication.state': 'PUBLISHED',
      configuration: { $ne: null },
      listing: { $ne: null },
    }),
    'events',
    (event) => ({
      _id: event._id,
      organizerId: event.organizerId,
      title: event.title,
      startsAt: event.configuration.startsAt,
      endsAt: event.configuration.endsAt,
      localDate: event.listing.localDate,
      capacity: event.listing.capacity,
      version: Math.max(1, event.announcedVersion),
      updatedAt: now,
    }),
  );
  const completed = await copy(
    orders.collection('orders').find({ state: 'COMPLETATO' }),
    'completed_orders',
    (order) => ({
      _id: order._id,
      eventId: order.eventId,
      organizerId: order.organizerId,
      ticketCount: order.items.length,
      currency: order.currency,
      totalMinor: order.totalMinor,
      commissionMinor: order.commission.commissionMinor,
      netMinor: order.commission.netMinor,
      paidAt: order.paidAt,
      recordedAt: order.completedAt,
    }),
  );
  const entries = await copy(
    tickets.collection('tickets').find({ entry: { $ne: null } }),
    'entries',
    (ticket) => ({
      _id: ticket._id,
      eventId: ticket.eventId,
      organizerId: ticket.organizerId,
      enteredAt: ticket.entry.at,
    }),
  );
  // Il segno per ultimo: se qualcosa si interrompe, al prossimo avvio si ripete tutto.
  await done.insertOne({ _id: BACKFILL, doneAt: now, count: published + completed + entries });
  return { events: published, orders: completed, entries };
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
    const names = ['identity', 'events', 'orders', 'tickets', 'analytics'];
    const result = await backfillAnalytics(
      Object.fromEntries(names.map((name) => [name, client.db(name)])),
    );
    if (result)
      console.log(
        `Cruscotti: copiati in Analytics ${result.events} eventi, ${result.orders} ordini e ${result.entries} ingressi.`,
      );
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
