/**
 * Il percorso d'acquisto completo (UC-ACQ-01, 03 e 04) con i servizi veri: Reservation, Order,
 * Payment e Ticket, ognuno con il suo database, si parlano con REST e con RabbitMQ. Il test fa
 * solo quello che farebbe il cliente, e alla fine confronta i quattro database.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { MessageWorker } from '../../packages/messaging/dist/index.js';
import { cleanBroker } from '../helpers/broker.mjs';
import { eventually } from '../helpers/eventually.mjs';
import { testIdentity } from '../helpers/identity.mjs';
import { ordersService } from '../helpers/orders-service.mjs';
import { paymentsService } from '../helpers/payments-service.mjs';
import { reservationsService } from '../helpers/reservations-service.mjs';
import { ticketsService } from '../helpers/tickets-service.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
let identity, reservations, payments, orders, tickets;
before(async () => {
  identity = await testIdentity();
  reservations = await reservationsService({ namespace, identity, automaticTimer: true });
  payments = await paymentsService({ namespace, identity });
  orders = await ordersService({ namespace, reservations, payments });
  tickets = await ticketsService(namespace, {
    IDENTITY_ISSUER: identity.issuer,
    EVENTFLOW_WORKLOAD: 'combined',
  });
});
after(async () => {
  for (const service of [tickets, orders, payments, reservations, identity]) await service?.close();
  await cleanBroker(namespace);
});

/** Un cliente con i suoi gesti sul sito. */
async function customer(subject = `cliente-${randomUUID()}`) {
  const token = await orders.buyer(subject);
  return {
    subject,
    token,
    reserve: (sale, choice) => reservations.reserve(token, sale.id, choice),
    reservation: async (id) =>
      (await reservations.request(`/api/v1/reservations/${id}`, token)).body,
    /** Avvia il pagamento e aspetta che si possa pagare. */
    async checkout(reservationId) {
      const { status, body } = await orders.start(token, reservationId);
      assert.ok(status < 300, JSON.stringify(body));
      const order = { orderId: body.id, token };
      await eventually(
        async () => (await payments.status(order)).body,
        (payment) => payment.canPay,
      );
      return order;
    },
    choose: (order, outcome) => payments.confirm(order, outcome),
    order: async ({ orderId }) => (await orders.request(`/api/v1/orders/${orderId}`, token)).body,
  };
}
const reach = (buyer, order, state) =>
  eventually(
    () => buyer.order(order),
    (body) => body.state === state,
  );
const ticketsOf = ({ orderId }) =>
  tickets.db.collection('tickets').find({ orderId }).sort({ seatId: 1 }).toArray();
const attemptOf = ({ orderId }) => payments.data.attempts.findOne({ orderId });

test('prenotazione, pagamento, biglietti: l’ordine arriva da solo a Completato', async () => {
  const sale = await reservations.sale();
  const buyer = await customer();
  const { status, body: reservation } = await buyer.reserve(sale, ['r1-s1', 'r1-s2']);
  assert.equal(status, 201);
  const order = await buyer.checkout(reservation.id);
  assert.equal((await buyer.order(order)).state, 'IN_ATTESA');
  assert.equal((await buyer.choose(order, 'success')).status, 202);

  const completed = await reach(buyer, order, 'COMPLETATO');
  assert.equal(completed.totalMinor, 5000);
  assert.ok(completed.paidAt <= completed.completedAt);
  const stored = await orders.stored(order.orderId);
  assert.deepEqual(
    [stored.commission.basisPoints, stored.commission.commissionMinor, stored.commission.netMinor],
    [500, 250, 4750],
  );
  assert.equal((await buyer.reservation(reservation.id)).state, 'CONVERTITA');
  assert.equal(await reservations.countSeats(sale.id, 'VENDUTO'), 2);
  const issued = await ticketsOf(order);
  assert.deepEqual(
    issued.map(({ seatId, buyerSubject, eventId, organizerId }) => ({
      seatId,
      buyerSubject,
      eventId,
      organizerId,
    })),
    ['r1-s1', 'r1-s2'].map((seatId) => ({
      seatId,
      buyerSubject: buyer.subject,
      eventId: sale.id,
      organizerId: sale.organizerId,
    })),
  );
  assert.equal((await attemptOf(order)).state, 'ACCETTATO');
  // Solo adesso l'ordine conta nei report.
  assert.equal((await orders.messages(order.orderId, 'ordine.completato')).length, 1);
});

test('biglietti senza posto numerato: l’ordine arriva ai biglietti e il contatore passa a venduto', async () => {
  const sale = await reservations.sale({
    seats: 0,
    categories: [{ id: 'standard', name: 'Platea', priceMinor: 2500, quantity: 5 }],
  });
  const buyer = await customer();
  const { status, body: reservation } = await buyer.reserve(sale, {
    tickets: [{ categoryId: 'standard', quantity: 2 }],
  });
  assert.equal(status, 201, JSON.stringify(reservation));
  const order = await buyer.checkout(reservation.id);
  await buyer.choose(order, 'success');
  await reach(buyer, order, 'COMPLETATO');
  const issued = await ticketsOf(order);
  assert.deepEqual(
    issued.map(({ seatId, unnumbered }) => [seatId, unnumbered]),
    [
      ['U1', true],
      ['U2', true],
    ],
  );
  const stock = await reservations.data.stock.findOne({ eventId: sale.id });
  assert.deepEqual([stock.quantity, stock.held, stock.sold], [5, 0, 2]);
  assert.equal((await buyer.reservation(reservation.id)).state, 'CONVERTITA');
});

test('due categorie senza posto numerato nello stesso ordine: tre biglietti con codici diversi', async () => {
  const sale = await reservations.sale({
    seats: 0,
    categories: [
      { id: 'standard', name: 'Platea', priceMinor: 2500, quantity: 5 },
      { id: 'galleria', name: 'Galleria', priceMinor: 1500, quantity: 5 },
    ],
  });
  const buyer = await customer();
  const { status, body: reservation } = await buyer.reserve(sale, {
    tickets: [
      { categoryId: 'standard', quantity: 1 },
      { categoryId: 'galleria', quantity: 2 },
    ],
  });
  assert.equal(status, 201, JSON.stringify(reservation));
  const order = await buyer.checkout(reservation.id);
  await buyer.choose(order, 'success');
  await reach(buyer, order, 'COMPLETATO');
  const issued = await ticketsOf(order);
  assert.deepEqual(
    issued.map(({ seatId }) => seatId),
    ['U1', 'U2', 'U3'],
  );
  assert.deepEqual(
    issued.map(({ categoryName }) => categoryName),
    ['Platea', 'Galleria', 'Galleria'],
  );
  for (const [id, sold] of [
    ['standard', 1],
    ['galleria', 2],
  ]) {
    const stock = await reservations.data.stock.findOne({ eventId: sale.id, categoryId: id });
    assert.deepEqual([stock.held, stock.sold], [0, sold]);
  }
});

test('biglietti gratuiti: l’ordine si completa senza pagare nulla', async () => {
  const sale = await reservations.sale({
    categories: [{ id: 'free', name: 'Ingresso libero', priceMinor: 0 }],
  });
  const buyer = await customer();
  const { status, body: reservation } = await buyer.reserve(sale, ['r1-s1']);
  assert.deepEqual([status, reservation.totalMinor], [201, 0]);
  const { body } = await orders.start(buyer.token, reservation.id);
  const completed = await reach(buyer, { orderId: body.id }, 'COMPLETATO');
  assert.equal(completed.totalMinor, 0);
  assert.equal((await ticketsOf({ orderId: body.id })).length, 1);
});

test('data cambiata dopo la prenotazione: si paga solo dopo averla confermata (4b)', async () => {
  const sale = await reservations.sale();
  const buyer = await customer();
  const { body: reservation } = await buyer.reserve(sale, ['r1-s1']);
  const seen = await reservations.event(sale.id);
  const endsAt = new Date(Date.parse(sale.snapshot.endsAt) + 86_400_000).toISOString();
  const startsAt = new Date(Date.parse(sale.snapshot.startsAt) + 86_400_000).toISOString();
  await reservations.change(sale.id, { ...sale.snapshot, startsAt, endsAt });
  const stale = await orders.start(buyer.token, reservation.id, undefined, undefined, seen);
  assert.deepEqual([stale.status, stale.body.code], [409, 'EVENT_CHANGED']);
  assert.equal((await buyer.reservation(reservation.id)).state, 'ATTIVA');
  assert.equal(await orders.data.orders.countDocuments({ reservationId: reservation.id }), 0);
  const order = await buyer.checkout(reservation.id);
  await buyer.choose(order, 'success');
  await reach(buyer, order, 'COMPLETATO');
});

test('pagamento rifiutato: i posti restano del cliente, che riprova con un ordine nuovo', async () => {
  const sale = await reservations.sale();
  const buyer = await customer();
  const { body: reservation } = await buyer.reserve(sale, {
    tickets: [{ categoryId: 'standard', quantity: 2 }],
  });
  const refused = await buyer.checkout(reservation.id);
  await buyer.choose(refused, 'decline');
  assert.equal((await reach(buyer, refused, 'ANNULLATO')).cancelReason, 'PAGAMENTO_RIFIUTATO');
  const again = await buyer.reservation(reservation.id);
  assert.equal(again.state, 'ATTIVA');
  assert.equal(again.expiresAt, reservation.expiresAt);
  assert.equal(await reservations.countSeats(sale.id, 'RISERVATO'), 2);

  const order = await buyer.checkout(reservation.id);
  assert.notEqual(order.orderId, refused.orderId);
  await buyer.choose(order, 'success');
  await reach(buyer, order, 'COMPLETATO');
  assert.equal((await ticketsOf(order)).length, 2);
  assert.equal((await ticketsOf(refused)).length, 0);
});

test('nessun pagamento entro il tempo massimo: ordine annullato, pagamento chiuso, posti liberi', async () => {
  const sale = await reservations.sale();
  const buyer = await customer();
  const { body: reservation } = await buyer.reserve(sale, ['r1-s1']);
  const order = await buyer.checkout(reservation.id);
  // Il Timer gira da solo, come sul sito: passa ogni 5 secondi.
  await reservations.paymentDeadlineAt(reservation.id);
  assert.equal((await reach(buyer, order, 'ANNULLATO')).cancelReason, 'TEMPO_SCADUTO');
  assert.equal((await buyer.reservation(reservation.id)).state, 'SCADUTA');
  await eventually(
    () => attemptOf(order),
    (attempt) => attempt.state === 'CHIUSO',
  );
  assert.equal((await buyer.choose(order, 'success')).status, 409);
  const other = await customer();
  assert.equal((await other.reserve(sale, ['r1-s1'])).status, 201);
});

test('pagamento confermato troppo tardi: nessun biglietto, resta scritto da verificare (6c)', async () => {
  const sale = await reservations.sale();
  const buyer = await customer();
  const { body: reservation } = await buyer.reserve(sale, ['r1-s1']);
  const order = await buyer.checkout(reservation.id);
  // Il provider ha preso in carico il pagamento ma non ha ancora un esito.
  await buyer.choose(order, 'processing');
  await eventually(
    () => attemptOf(order),
    (attempt) => attempt.state === 'IN_ELABORAZIONE',
  );
  await reservations.paymentDeadlineAt(reservation.id);
  await reservations.timer.sweep();
  await reach(buyer, order, 'ANNULLATO');
  const other = await customer();
  const taken = await other.reserve(sale, ['r1-s1']);
  assert.equal(taken.status, 201);

  const { _id: attemptId, providerPaymentId } = await attemptOf(order);
  await payments.provider.confirm(providerPaymentId, 'success');
  await payments.processor.wake(attemptId);
  const late = await eventually(
    () => orders.data.latePayments.findOne({ _id: attemptId }),
    Boolean,
  );
  assert.equal(late.amountMinor, 2500);
  const final = await buyer.order(order);
  assert.deepEqual([final.state, final.paidAt], ['ANNULLATO', null]);
  assert.equal((await ticketsOf(order)).length, 0);
  // Il posto è del nuovo cliente e nessuno glielo toglie.
  const seat = await reservations.seat(sale.id, 'r1-s1');
  assert.deepEqual([seat.state, seat.reservationId], ['RISERVATO', taken.body.id]);
});

test('Order e Ticket fermi al momento del pagamento: al ritorno l’acquisto si completa', async () => {
  const sale = await reservations.sale();
  const buyer = await customer();
  const { body: reservation } = await buyer.reserve(sale, ['r1-s1']);
  const order = await buyer.checkout(reservation.id);
  const stopped = [orders.app.get(MessageWorker), tickets.worker];
  for (const worker of stopped) await worker.stop();
  try {
    await buyer.choose(order, 'success');
    await eventually(
      () => attemptOf(order),
      (attempt) => attempt.state === 'ACCETTATO',
    );
    assert.equal((await buyer.order(order)).state, 'IN_ATTESA');
  } finally {
    for (const worker of stopped) worker.start();
  }
  await reach(buyer, order, 'COMPLETATO');
  assert.equal((await ticketsOf(order)).length, 1);
});

test('molti clienti insieme: posti venduti, ordini e biglietti coincidono sempre', async () => {
  const sale = await reservations.sale({ seats: 12 });
  const outcomes = ['success', 'success', 'decline'];
  const buyers = await Promise.all(Array.from({ length: 20 }, () => customer()));
  const results = await Promise.all(
    buyers.map(async (buyer, index) => {
      const { status, body } = await buyer.reserve(sale, {
        tickets: [{ categoryId: 'standard', quantity: 2 }],
      });
      if (status !== 201) return assert.equal(status, 409, JSON.stringify(body));
      const order = await buyer.checkout(body.id);
      const outcome = outcomes[index % outcomes.length];
      await buyer.choose(order, outcome);
      await reach(buyer, order, outcome === 'success' ? 'COMPLETATO' : 'ANNULLATO');
      return { order, outcome };
    }),
  );
  const started = results.filter(Boolean);
  assert.equal(started.length, 6, 'Dodici posti bastano per sei prenotazioni da due');
  const paid = started.filter(({ outcome }) => outcome === 'success').length;
  const sold = await reservations.countSeats(sale.id, 'VENDUTO');
  assert.equal(sold, paid * 2);
  assert.equal(await reservations.countSeats(sale.id, 'RISERVATO'), (6 - paid) * 2);
  const issued = await tickets.db.collection('tickets').find({ eventId: sale.id }).toArray();
  assert.equal(issued.length, sold);
  assert.equal(new Set(issued.map(({ seatId }) => seatId)).size, sold);
});
