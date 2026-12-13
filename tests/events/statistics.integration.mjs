/** Dati di vendita dell'organizzatore (passeranno ad Analytics con il passo 6). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { commissionOf, message } from '../../packages/event-contracts/dist/index.js';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { StatisticsConsumer } from '../../services/events/dist/statistics/consumer.js';
import { eventsService } from '../helpers/events-service.mjs';

let events, consumer;
before(async () => {
  events = await eventsService();
  consumer = new StatisticsConsumer(events.db, events.client);
});
after(() => events?.close());

/** ordine.completato come lo pubblica Order, con la commissione del 5%. */
function completed(event, { orderId = randomUUID(), totalMinor = 5000, ...changes } = {}) {
  const { basisPoints, commissionMinor, netMinor } = commissionOf(totalMinor, 500);
  return message('orders', 'ordine.completato', orderId, 3, {
    orderId,
    eventId: event.id,
    organizerId: event.owner.id,
    ticketCount: 2,
    currency: 'EUR',
    totalMinor,
    commissionBasisPoints: basisPoints,
    commissionMinor,
    netMinor,
    paidAt: '2026-11-05T10:01:00.000Z',
    completedAt: '2026-11-05T10:01:02.000Z',
    ...changes,
  });
}
const again = (event, changes = {}) => ({ ...event, eventId: randomUUID(), ...changes });
const stored = (id) => events.data.completedOrders.findOne({ _id: id });
const received = (event) => events.db.collection('inbox').countDocuments({ _id: event.eventId });
async function concert() {
  const owner = await events.organizer();
  return { ...(await events.published(owner)), owner };
}
const report = (owner, query = 'from=2026-11-05&to=2026-11-05', auth = owner.auth) =>
  events.request(`/api/v1/organizations/${owner.id}/statistics?${query}`, auth);

test('un ordine completato conta una volta sola, anche se l’annuncio si ripete', async () => {
  const event = await concert();
  const order = completed(event);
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

test('annunci non validi, di altri mittenti o per altri eventi non lasciano tracce', async () => {
  const event = await concert();
  const other = await concert();
  const order = completed(event);
  for (const wrong of [
    again(order, { producer: 'payments' }),
    again(order, { eventType: 'ordine.pagato' }),
    again(order, { data: { ...order.data, netMinor: 1 } }),
    again(order, { aggregateId: randomUUID() }),
    // Evento di un altro organizzatore, o evento che non esiste.
    completed(event, { organizerId: other.owner.id }),
    completed(event, { eventId: randomUUID() }),
  ]) {
    await assert.rejects(consumer.handle(wrong), PermanentMessageError);
    assert.equal(await received(wrong), 0);
  }
  assert.equal(await events.data.completedOrders.countDocuments({ eventId: event.id }), 0);
});

test('un guasto dopo la scrittura annulla tutto e il messaggio riconsegnato vale', async () => {
  const order = completed(await concert());
  // Il database vero, ma dopo aver scritto l'ordine si rompe.
  const broken = {
    collection(name) {
      const real = events.db.collection(name);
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
    new StatisticsConsumer(broken, events.client).handle(order),
    /guasto prima del commit/,
  );
  assert.equal(await stored(order.aggregateId), null);
  assert.equal(await received(order), 0);
  await consumer.handle(order);
  assert.equal((await stored(order.aggregateId)).totalMinor, 5000);
});

test('il report somma ordini, commissione e ricavo netto nel giorno del pagamento', async () => {
  const event = await concert();
  const { owner } = event;
  const second = await events.published(owner, { title: 'Secondo concerto' });
  await consumer.handle(completed(event));
  await consumer.handle(
    completed(event, {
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
    capacity: 10,
    soldSeats: 3,
    availableSeats: 7,
    orders: 1,
    tickets: 2,
    revenueMinor: 5000,
    commissionMinor: 250,
    netMinor: 4750,
  });
  assert.deepEqual(result.body.series, [{ date: '2026-11-05', orders: 1, revenueMinor: 5000 }]);
  assert.ok(result.body.lastUpdatedAt);

  const range = 'from=2026-11-04&to=2026-11-06&pageSize=1';
  const first = (await report(owner, range)).body;
  const last = (await report(owner, `${range}&page=2`)).body;
  assert.deepEqual([first.total, first.pages], [2, 2]);
  assert.deepEqual(
    first.series.map(({ revenueMinor }) => revenueMinor),
    [0, 5000, 2500],
  );
  assert.deepEqual(
    [first.totals.revenueMinor, first.totals.commissionMinor, first.totals.netMinor],
    [7500, 375, 7125],
  );
  assert.deepEqual(first.totals, last.totals);
  assert.deepEqual(
    [first.events[0].id, last.events[0].id].toSorted(),
    [event.id, second.id].toSorted(),
  );
  const scoped = await report(owner, `from=2026-11-05&to=2026-11-05&eventId=${second.id}`);
  assert.deepEqual(
    [scoped.body.total, scoped.body.totals.capacity, scoped.body.totals.orders],
    [1, 5, 0],
  );
  assert.equal((await report(owner, 'page=99')).body.events.length, 0);
});

test('il report è solo del gestore dell’organizzatore e rifiuta i filtri sbagliati', async () => {
  const event = await concert();
  const other = await concert();
  const { owner } = event;
  const staff = await events.manager(owner.id, { roles: ['staff'], staff_code: 'ADD-ABC234' });
  assert.equal((await report(owner, '', staff)).status, 403);
  assert.equal((await report(owner, '', other.owner.auth)).status, 404);
  assert.equal((await report(owner, '', 'inventato')).status, 401);
  assert.equal((await report(owner, `eventId=${other.id}`)).status, 404);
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
