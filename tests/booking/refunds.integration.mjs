import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, after, test, mock } from 'node:test';
import { bookingFixture } from '../helpers/booking.mjs';
import { cleanBroker } from '../helpers/broker.mjs';
import { seedSale } from '../helpers/sale.mjs';
import { testIdentity, jsonRequest } from '../helpers/identity.mjs';
import { ApiError } from '../../packages/service-runtime/dist/index.js';
import { ConfirmPayment } from '../../services/booking/dist/payments/confirm.js';
import { PaymentAuthorization } from '../../services/booking/dist/payments/authorization.js';
import { RefundAccess } from '../../services/booking/dist/refunds/access.js';
import { message } from '../../packages/event-contracts/dist/index.js';

const namespace = `eventflow-test-${randomUUID()}`;
let fixture, identity, buyer;
before(async () => {
  identity = await testIdentity();
  fixture = await bookingFixture(namespace, 0, { IDENTITY_ISSUER: identity.issuer });
  buyer = await identity.token();
  mock.method(fixture.app.get(RefundAccess), 'check', ({ subject }) => {
    if (!['owner', 'manager'].includes(subject)) throw new ApiError(403, 'FORBIDDEN', 'Forbidden');
  });
});
after(async () => {
  await fixture?.close();
  await identity?.close();
  await cleanBroker(namespace);
});
const request = (...args) => jsonRequest(fixture.origin, ...args);
async function confirmed(token = buyer, subject = 'buyer') {
  const sale = await seedSale(fixture.db);
  const { body: order } = await request(
    '/api/v1/orders',
    token,
    'POST',
    { saleId: sale.id, seatIds: ['r1-s1', 'r1-s2'] },
    randomUUID(),
  );
  const attemptId = randomUUID();
  await fixture.app.get(PaymentAuthorization).authorize(order.id, attemptId, subject, 'fake');
  await fixture.app.get(ConfirmPayment).handle(
    message('payments', 'PaymentSucceeded.v1', order.id, 1, {
      orderId: order.id,
      attemptId,
      providerPaymentId: `fake_${randomUUID()}`,
      buyerSubject: subject,
      amountMinor: order.totalMinor,
      currency: 'EUR',
      provider: 'fake',
      verifiedAt: new Date().toISOString(),
    }),
  );
  const path = `/api/v1/organizations/${sale.organizationId}/events/${sale.id}/orders`;
  return { sale, order, path };
}

// Le prove del rimborso chiesto dall'organizzatore non ci sono più: il rimborso non è nella traccia
// e dal passo 4a non si può più chiedere. Il resto del codice dei rimborsi si toglie al passo 4c.
test('pre-refund reservation snapshots replay unchanged while current order reads include refund status', async () => {
  const sale = await seedSale(fixture.db),
    key = randomUUID();
  const input = { saleId: sale.id, seatIds: ['r1-s1'] };
  const first = await request('/api/v1/orders', buyer, 'POST', input, key);
  assert.equal(first.status, 201);
  const legacy = { ...first.body };
  delete legacy.refund;
  await fixture.db.reservationRequest.update({
    where: { buyerSubject_key: { buyerSubject: 'buyer', key } },
    data: { response: legacy },
  });
  const replay = await request('/api/v1/orders', buyer, 'POST', input, key);
  assert.equal(replay.status, 201);
  assert.deepEqual(replay.body, legacy);
  assert.equal((await request(`/api/v1/orders/${first.body.id}`, buyer)).body.refund, null);
});

test('UC-REP-01: the organizer sees only name, surname and email of the buyer, stored encrypted', async () => {
  const owner = await identity.token('owner');
  const named = await identity.token('named-buyer', {
    email: 'mario.rossi@eventflow.test',
    given_name: '  Mario ',
    family_name: 'Rossi',
  });
  const { order, path } = await confirmed(named, 'named-buyer');
  const list = await request(path, owner);
  assert.equal(list.status, 200);
  const listed = list.body.orders.find((item) => item.id === order.id);
  assert.deepEqual(listed.customer, {
    firstName: 'Mario',
    lastName: 'Rossi',
    email: 'mario.rossi@eventflow.test',
  });
  assert.equal('buyerSubject' in listed, false);
  // Nel database nome e cognome non sono in chiaro.
  const row = await fixture.db.order.findUnique({ where: { id: order.id } });
  assert.ok(row.contactFirstName && row.contactLastName);
  assert.equal(Buffer.from(row.contactFirstName).includes('Mario'), false);
  assert.equal(Buffer.from(row.contactLastName).includes('Rossi'), false);
  // Il cliente vede il suo ordine come prima: i suoi dati non vengono ripetuti.
  assert.equal('customer' in (await request(`/api/v1/orders/${order.id}`, named)).body, false);
});

test('UC-REP-01: an account without name and surname still shows the email to the organizer', async () => {
  const owner = await identity.token('owner');
  const { order, path } = await confirmed();
  const listed = (await request(path, owner)).body.orders.find((item) => item.id === order.id);
  assert.deepEqual(listed.customer, {
    firstName: null,
    lastName: null,
    email: 'buyer@eventflow.test',
  });
});
