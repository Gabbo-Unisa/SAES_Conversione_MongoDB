/** Travaso una tantum dei dati di prima del passo 6a in Analytics. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { backfillAnalytics } from '../../scripts/analytics-backfill.mjs';
import { applyMongoSchema } from '../../services/analytics/dist/mongo-schema.js';
import { mongoDatabase } from '../helpers/mongo-database.mjs';

const databases = {};
const opened = [];
before(async () => {
  for (const name of ['identity', 'events', 'orders', 'tickets', 'analytics']) {
    // Le sorgenti si leggono soltanto: senza schema bastano i campi che il travaso usa.
    const fixture = await mongoDatabase(
      name,
      name === 'analytics' ? applyMongoSchema : async () => {},
    );
    opened.push(fixture);
    databases[name] = fixture.db;
  }
});
after(() => Promise.all(opened.map((fixture) => fixture.close())));

test('copia una volta sola eventi pubblicati, ordini completati e ingressi', async () => {
  const [organizer, other, published, draft, order, ticket] = Array.from({ length: 6 }, () =>
    randomUUID(),
  );
  const startsAt = new Date('2035-06-01T18:00:00.000Z');
  await databases.identity
    .collection('organizer')
    .insertOne({ _id: organizer, name: 'Nome di Identity', version: 2 });
  await databases.events.collection('organizers').insertMany([
    { _id: organizer, name: 'Nome vecchio', version: 1 },
    { _id: other, name: 'Noto solo a Event', version: 1 },
  ]);
  await databases.events.collection('events').insertMany([
    {
      _id: published,
      organizerId: organizer,
      title: 'Concerto',
      announcedVersion: 4,
      publication: { state: 'PUBLISHED' },
      configuration: { startsAt, endsAt: new Date('2035-06-01T21:00:00.000Z') },
      listing: { localDate: '2035-06-01', capacity: 5 },
    },
    { _id: draft, organizerId: organizer, title: 'Bozza', publication: null },
  ]);
  const paid = {
    eventId: published,
    organizerId: organizer,
    items: [{}, {}],
    currency: 'EUR',
    totalMinor: 5000,
    commission: { commissionMinor: 250, netMinor: 4750 },
    paidAt: new Date('2026-11-05T10:00:00.000Z'),
    completedAt: new Date('2026-11-05T10:00:02.000Z'),
  };
  await databases.orders.collection('orders').insertMany([
    { _id: order, state: 'COMPLETATO', ...paid },
    { _id: randomUUID(), state: 'PAGATO', ...paid },
  ]);
  const common = { eventId: published, organizerId: organizer };
  await databases.tickets.collection('tickets').insertMany([
    { _id: ticket, ...common, entry: { at: startsAt } },
    { _id: randomUUID(), ...common, entry: null },
  ]);

  assert.deepEqual(await backfillAnalytics(databases), { events: 1, orders: 1, entries: 1 });
  const data = (name) => databases.analytics.collection(name).find().sort({ name: 1 }).toArray();
  assert.deepEqual(
    (await data('organizers')).map(({ _id, name, version }) => [_id, name, version]),
    [
      [organizer, 'Nome di Identity', 2],
      [other, 'Noto solo a Event', 1],
    ],
  );
  const [event] = await data('events');
  assert.deepEqual([event._id, event.capacity, event.version], [published, 5, 4]);
  const [completed] = await data('completed_orders');
  assert.deepEqual([completed._id, completed.ticketCount, completed.netMinor], [order, 2, 4750]);
  assert.deepEqual(
    (await data('entries')).map(({ _id }) => _id),
    [ticket],
  );
  // Al secondo avvio non fa più niente.
  assert.equal(await backfillAnalytics(databases), null);
});
