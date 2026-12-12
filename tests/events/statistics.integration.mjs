/** Statistiche di vendita dell'organizzatore (passeranno ad Analytics con il passo 6). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { message } from '../../packages/event-contracts/dist/index.js';
import { StatisticsConsumer } from '../../services/events/dist/statistics/consumer.js';
import { eventsService } from '../helpers/events-service.mjs';

const HOUR = 3_600_000;
let events, consumer;
before(async () => {
  events = await eventsService();
  consumer = new StatisticsConsumer(events.db, events.client);
});
after(() => events?.close());

function order(event, state, { seatCount = 2, orderId = randomUUID(), ...changes } = {}) {
  return message('booking', 'OrderStatisticsChanged.v1', orderId, state === 'HELD' ? 1 : 2, {
    orderId,
    saleId: event.id,
    organizationId: event.owner.id,
    state,
    seatCount,
    totalMinor: 5000,
    currency: 'EUR',
    createdAt: '2026-11-05T10:00:00.000Z',
    expiresAt: '2026-11-05T10:10:00.000Z',
    confirmedAt: state === 'CONFIRMED' ? '2026-11-05T10:01:00.000Z' : null,
    ...changes,
  });
}
function payment(orderId, amountMinor = 5000) {
  const attemptId = randomUUID();
  return message('payments', 'PaymentSucceeded.v1', orderId, 1, {
    orderId,
    attemptId,
    providerPaymentId: 'fake-' + attemptId,
    buyerSubject: 'private-buyer',
    amountMinor,
    currency: 'EUR',
    verifiedAt: '2026-11-05T10:01:00.000Z',
    provider: 'fake',
  });
}
function refund({ data }, occurredAt = '2026-11-06T00:00:00.000Z') {
  const operationId = randomUUID();
  return {
    ...message('payments', 'RefundSucceeded.v1', data.orderId, 1, {
      orderId: data.orderId,
      attemptId: data.attemptId,
      operationId,
      providerPaymentId: data.providerPaymentId,
      providerRefundId: 'refund-' + operationId,
      state: 'SUCCEEDED',
      code: null,
    }),
    occurredAt,
  };
}
const again = (event, changes = {}) => ({ ...event, eventId: randomUUID(), ...changes });
const stored = (id) => events.data.salesOrders.findOne({ _id: id });
const received = (event) => events.db.collection('inbox').countDocuments({ _id: event.eventId });
async function concert() {
  const owner = await events.organizer();
  return { ...(await events.published(owner)), owner };
}
const report = (owner, query = 'from=2026-11-05&to=2026-11-05', auth = owner.auth) =>
  events.request(`/api/v1/organizations/${owner.id}/statistics?${query}`, auth);

test('lo stato finale vince su quello in ritardo e i doppioni non contano', async () => {
  const event = await concert();
  const confirmed = order(event, 'CONFIRMED');
  const orderId = confirmed.aggregateId;
  await Promise.all([consumer.handle(confirmed), consumer.handle(confirmed)]);
  await consumer.handle(again(confirmed));
  await consumer.handle(order(event, 'HELD', { orderId }));
  const row = await stored(orderId);
  assert.deepEqual([row.state, row.version, row.seatCount], ['CONFIRMED', 2, 2]);
});

test('pagamenti e rimborsi arrivati al contrario valgono una volta sola, senza dati del cliente', async () => {
  const event = await concert();
  const cancelled = order(event, 'CANCELLED');
  const paid = payment(cancelled.aggregateId);
  const refunded = refund(paid);
  for (const item of [
    refunded,
    paid,
    cancelled,
    again(paid, { eventType: 'PaymentStatisticsReplayed.v1' }),
    again(refunded, { eventType: 'RefundStatisticsReplayed.v1' }),
  ])
    await consumer.handle(item);
  const { attemptId } = paid.data;
  const row = await events.data.salesPayments.findOne({ _id: attemptId });
  assert.equal(row.amountMinor, 5000);
  assert.equal(JSON.stringify(row).includes('private-buyer'), false);
  assert.equal(await events.data.salesRefunds.countDocuments({ attemptId }), 1);
});

test('dati in contrasto o di un mittente sbagliato sono respinti senza lasciare tracce', async () => {
  const event = await concert();
  const held = order(event, 'HELD');
  await consumer.handle(held);
  const changed = again(held, { data: { ...held.data, totalMinor: 1 } });
  const foreign = order(event, 'CONFIRMED', { orderId: held.aggregateId });
  foreign.data.organizationId = randomUUID();
  for (const wrong of [changed, foreign, again(held, { producer: 'payments' })]) {
    await assert.rejects(consumer.handle(wrong), /in contrasto/);
    assert.equal(await received(wrong), 0);
  }
  assert.equal((await stored(held.aggregateId)).totalMinor, 5000);
});

test('un guasto dopo la scrittura annulla tutto e il messaggio riconsegnato vale', async () => {
  const held = order(await concert(), 'HELD');
  // Il database vero, ma dopo aver scritto l'ordine si rompe.
  const broken = {
    collection(name) {
      const real = events.db.collection(name);
      if (name !== 'sales_orders') return real;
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
    new StatisticsConsumer(broken, events.client).handle(held),
    /guasto prima del commit/,
  );
  assert.equal(await stored(held.aggregateId), null);
  assert.equal(await received(held), 0);
  await consumer.handle(held);
  assert.equal((await stored(held.aggregateId)).version, 1);
});

test('il report separa venduto, incassato, rimborsato e posti rimasti', async () => {
  const event = await concert();
  const { owner } = event;
  const second = await events.published(owner, { title: 'Secondo concerto' });
  const handle = async (item) => {
    await consumer.handle(item);
    return item;
  };
  const sold = await handle(order(event, 'CONFIRMED'));
  await handle(payment(sold.aggregateId));
  const soon = new Date(Date.now() + HOUR).toISOString();
  await handle(order(event, 'HELD', { seatCount: 1, expiresAt: soon }));
  // Prenotazione scaduta: i suoi posti sono di nuovo liberi.
  await handle(order(event, 'HELD', { seatCount: 1 }));
  const cancelled = await handle(order(event, 'CANCELLED', { seatCount: 1 }));
  await handle(refund(await handle(payment(cancelled.aggregateId))));
  // Un importo diverso da quello dell'ordine non è mai contato.
  const odd = await handle(order(event, 'CANCELLED', { seatCount: 1 }));
  await handle(payment(odd.aggregateId, 1));

  const result = await report(owner);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(result.body.totals, {
    capacity: 10,
    soldSeats: 2,
    heldSeats: 1,
    availableSeats: 7,
    confirmedOrders: 1,
    revenueMinor: 5000,
    paidMinor: 10000,
    refundedMinor: 0,
    netMinor: 10000,
  });
  assert.deepEqual(result.body.series, [
    { date: '2026-11-05', confirmedOrders: 1, revenueMinor: 5000 },
  ]);
  assert.ok(result.body.lastUpdatedAt);
  const next = (await report(owner, 'from=2026-11-06&to=2026-11-06')).body.totals;
  assert.deepEqual([next.refundedMinor, next.netMinor, next.revenueMinor], [5000, -5000, 0]);

  const range = 'from=2026-11-04&to=2026-11-06&pageSize=1';
  const first = (await report(owner, range)).body;
  const last = (await report(owner, `${range}&page=2`)).body;
  assert.deepEqual([first.total, first.pages, first.series.length], [2, 2, 3]);
  assert.equal(first.series[0].revenueMinor, 0);
  assert.deepEqual(first.totals, last.totals);
  assert.deepEqual(
    [first.events[0].id, last.events[0].id].toSorted(),
    [event.id, second.id].toSorted(),
  );
  const scoped = await report(owner, `from=2026-11-05&to=2026-11-05&eventId=${second.id}`);
  assert.deepEqual([scoped.body.total, scoped.body.totals.capacity], [1, 5]);
  assert.equal((await report(owner, 'page=99')).body.events.length, 0);
});

test('un ordine rimborsato libera i posti ma resta nella storia delle vendite', async () => {
  const event = await concert();
  const sold = order(event, 'CONFIRMED');
  const paid = payment(sold.aggregateId);
  const refunded = message('booking', 'OrderRefunded.v1', sold.aggregateId, 3, {
    ...sold.data,
    state: 'REFUNDED',
    operationId: randomUUID(),
    attemptId: paid.data.attemptId,
    providerPaymentId: paid.data.providerPaymentId,
    refundedAt: '2026-11-06T10:00:00.000Z',
  });
  for (const item of [refunded, sold, again(refunded), paid]) await consumer.handle(item);
  assert.equal((await stored(sold.aggregateId)).version, 3);
  const { body } = await report(event.owner, 'from=2026-11-05&to=2026-11-06');
  const { soldSeats, availableSeats, confirmedOrders, refundedMinor, netMinor } = body.totals;
  assert.deepEqual(
    { soldSeats, availableSeats, confirmedOrders, refundedMinor, netMinor },
    { soldSeats: 0, availableSeats: 5, confirmedOrders: 1, refundedMinor: 5000, netMinor: 0 },
  );
  const wrong = again(refunded, { data: { ...refunded.data, totalMinor: 1 } });
  await assert.rejects(consumer.handle(wrong), /in contrasto/);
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
