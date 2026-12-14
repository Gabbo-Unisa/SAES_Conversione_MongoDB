/** Dati di vendita dell'organizzatore (UC-REP-02). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { AnalyticsMessages } from '../../services/analytics/dist/consumer.js';
import { analyticsService } from '../helpers/analytics-service.mjs';

let analytics, consumer;
before(async () => {
  analytics = await analyticsService();
  consumer = analytics.messages;
});
after(() => analytics?.close());

const again = (envelope, changes = {}) => ({ ...envelope, eventId: randomUUID(), ...changes });
const stored = (id) => analytics.data.completedOrders.findOne({ _id: id });
const received = (envelope) =>
  analytics.db.collection('inbox').countDocuments({ _id: envelope.eventId });
async function concert() {
  const owner = await analytics.organizer();
  return analytics.published(owner);
}
const report = (owner, query = 'from=2026-11-05&to=2026-11-05', auth = owner.auth) =>
  analytics.request(`/api/v1/organizations/${owner.id}/statistics?${query}`, auth);

test('un ordine completato conta una volta sola, anche se l’annuncio si ripete', async () => {
  const event = await concert();
  const order = analytics.completed(event);
  await Promise.all([consumer.handle(order), consumer.handle(order)]);
  await consumer.handle(again(order));
  const { recordedAt, ...row } = await stored(order.aggregateId);
  assert.ok(recordedAt instanceof Date);
  assert.deepEqual(row, {
    _id: order.aggregateId,
    eventId: event.id,
    organizerId: event.owner.id,
    ticketCount: 2,
    currency: 'EUR',
    totalMinor: 5000,
    commissionMinor: 250,
    netMinor: 4750,
    paidAt: new Date('2026-11-05T10:01:00.000Z'),
  });
  const { totals } = (await report(event.owner)).body;
  assert.deepEqual([totals.orders, totals.tickets], [1, 2]);
});

test('annunci non validi o di altri mittenti non lasciano tracce', async () => {
  const event = await concert();
  const order = analytics.completed(event);
  for (const wrong of [
    again(order, { producer: 'payments' }),
    again(order, { eventType: 'ordine.pagato' }),
    again(order, { data: { ...order.data, netMinor: 1 } }),
    again(order, { aggregateId: randomUUID() }),
  ]) {
    await assert.rejects(async () => consumer.handle(wrong), PermanentMessageError);
    assert.equal(await received(wrong), 0);
  }
  assert.equal(await analytics.data.completedOrders.countDocuments({ eventId: event.id }), 0);
});

test('un guasto dopo la scrittura annulla tutto e il messaggio riconsegnato vale', async () => {
  const order = analytics.completed(await concert());
  // Il database vero, ma dopo aver scritto l'ordine si rompe.
  const broken = {
    collection(name) {
      const real = analytics.db.collection(name);
      if (name !== 'completed_orders') return real;
      return {
        findOne: (...args) => real.findOne(...args),
        async insertOne(...args) {
          await real.insertOne(...args);
          throw new Error('guasto prima del commit');
        },
      };
    },
  };
  await assert.rejects(
    new AnalyticsMessages(broken, analytics.client).handle(order),
    /guasto prima del commit/,
  );
  assert.equal(await stored(order.aggregateId), null);
  assert.equal(await received(order), 0);
  await consumer.handle(order);
  assert.equal((await stored(order.aggregateId)).totalMinor, 5000);
});

test('eventi: le bozze non contano e un messaggio vecchio non cambia nulla', async () => {
  const owner = await analytics.organizer();
  const id = randomUUID();
  await consumer.handle(analytics.eventMessage(owner, { id, status: 'BOZZA' }));
  assert.equal(await analytics.data.events.countDocuments({ _id: id }), 0);
  // L'inizio a cavallo della mezzanotte: il giorno è quello del luogo, non quello UTC.
  const startsAt = '2035-06-01T22:30:00.000Z';
  await consumer.handle(
    analytics.eventMessage(owner, { id, version: 3, title: 'Titolo nuovo', startsAt }),
  );
  await consumer.handle(analytics.eventMessage(owner, { id, version: 2, title: 'Titolo vecchio' }));
  const event = await analytics.data.events.findOne({ _id: id });
  assert.deepEqual(
    [event.title, event.localDate, event.version],
    ['Titolo nuovo', '2035-06-02', 3],
  );
});

test('il report somma ordini, commissione e ricavo netto e dà la quota di ogni evento', async () => {
  const event = await concert();
  const { owner } = event;
  const second = await analytics.published(owner, {
    title: 'Secondo concerto',
    capacity: 5,
    startsAt: '2035-05-01T18:00:00.000Z',
  });
  await consumer.handle(analytics.completed(event));
  await consumer.handle(
    analytics.completed(event, {
      ticketCount: 1,
      totalMinor: 2500,
      paidAt: '2026-11-06T09:00:00.000Z',
      completedAt: '2026-11-06T09:00:01.000Z',
    }),
  );

  const result = await report(owner);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.headers.get('cache-control'), 'no-store');
  // Capienza, venduti e rimasti non dipendono dal periodo scelto: il resto sì.
  assert.deepEqual(result.body.totals, {
    capacity: 15,
    soldSeats: 3,
    availableSeats: 12,
    orders: 1,
    tickets: 2,
    revenueMinor: 5000,
    commissionMinor: 250,
    netMinor: 4750,
  });
  assert.deepEqual(
    result.body.events.map(({ id, share }) => [id, share]),
    [
      [event.id, 100],
      [second.id, 0],
    ],
  );
  assert.deepEqual(result.body.series, [{ date: '2026-11-05', orders: 1, revenueMinor: 5000 }]);
  assert.ok(result.body.lastUpdatedAt);

  // La quota si calcola sul totale dei filtri, non della pagina.
  await consumer.handle(analytics.completed(second, { totalMinor: 2500, ticketCount: 1 }));
  const range = 'from=2026-11-04&to=2026-11-06&pageSize=1';
  const first = (await report(owner, range)).body;
  const last = (await report(owner, `${range}&page=2`)).body;
  assert.deepEqual([first.total, first.pages], [2, 2]);
  assert.deepEqual([first.events[0].share, last.events[0].share], [75, 25]);
  assert.deepEqual(
    first.series.map(({ revenueMinor }) => revenueMinor),
    [0, 7500, 2500],
  );
  assert.deepEqual(
    [first.totals.revenueMinor, first.totals.commissionMinor, first.totals.netMinor],
    [10000, 500, 9500],
  );
  assert.deepEqual(first.totals, last.totals);

  const scoped = await report(owner, `from=2026-11-05&to=2026-11-05&eventId=${second.id}`);
  assert.deepEqual(
    [scoped.body.total, scoped.body.totals.capacity, scoped.body.events[0].share],
    [1, 5, 100],
  );
  // Nessun ordine nel periodo: zeri e quota «non applicabile».
  const empty = (await report(owner, 'from=2026-01-01&to=2026-01-02')).body;
  assert.equal(empty.totals.revenueMinor, 0);
  assert.deepEqual(
    empty.events.map(({ share }) => share),
    [null, null],
  );
  assert.equal((await report(owner, 'page=99')).body.events.length, 0);
});

test('il report è solo del gestore dell’organizzatore e rifiuta i filtri sbagliati', async () => {
  const event = await concert();
  const other = await concert();
  const { owner } = event;
  const staff = await analytics.manager(owner.id, { roles: ['staff'] });
  assert.equal((await report(owner, '', staff)).status, 403);
  assert.equal((await report(owner, '', other.owner.auth)).status, 404);
  assert.equal((await report(owner, '', 'inventato')).status, 401);
  assert.equal((await report(owner, `eventId=${other.id}`)).status, 404);
  assert.equal((await report(owner, `eventId=${event.id.toUpperCase()}`)).status, 200);
  for (const query of [
    'from=2026-11-06&to=2026-11-05',
    'from=2020-01-01&to=2026-11-05',
    'from=invalid',
    'from=2026-11-05&from=2026-11-06',
    'pageSize=51',
    'eventId=invalid',
  ])
    assert.equal((await report(owner, query)).status, 422, query);
});
