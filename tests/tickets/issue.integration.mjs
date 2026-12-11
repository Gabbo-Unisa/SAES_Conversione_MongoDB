/**
 * Emissione dei biglietti (OrderConfirmed.v1 di Booking) e coda delle email, su MongoDB.
 * Si lancia con: docker compose run --rm test-tickets
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { message, realtimeHintSchema } from '../../packages/event-contracts/dist/index.js';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { mailDelivery } from '../../packages/service-runtime/dist/index.js';
import { MongoMailQueue } from '../../services/tickets/dist/mail-queue.js';
import { TicketMessages } from '../../services/tickets/dist/messages.js';
import { ticketsDatabase } from '../helpers/tickets-database.mjs';
import { world } from '../helpers/tickets-world.mjs';

let fixture, w;
before(async () => {
  fixture = await ticketsDatabase();
  w = world(fixture);
});
after(async () => {
  await fixture?.close();
});

function confirmation(orderId, seats = 2, overrides = {}) {
  const items = Array.from({ length: seats }, (_, index) => ({
    seatId: `B-r2-s${index + 1}`,
    row: 2,
    number: index + 1,
    sectorName: 'Galleria',
    categoryName: 'Ridotto',
    priceMinor: 1500,
  }));
  return message('booking', 'OrderConfirmed.v1', orderId, 2, {
    orderId,
    attemptId: randomUUID(),
    providerPaymentId: `fake_${randomUUID()}`,
    saleId: randomUUID(),
    organizationId: randomUUID(),
    buyerSubject: 'cliente-riservato',
    title: 'Emissione di prova',
    totalMinor: 1500 * seats,
    currency: 'EUR',
    confirmedAt: new Date().toISOString(),
    items,
    ...overrides,
  });
}
const count = (name, filter = {}) => fixture.db.collection(name).countDocuments(filter);

test('solo le conferme valide di Booking emettono biglietti, una volta sola', async () => {
  const messages = new TicketMessages(w.issue, w.projections);
  const orderId = randomUUID();
  const valid = confirmation(orderId);
  const invalid = [
    { ...valid, eventId: randomUUID(), producer: 'payments' },
    confirmation(randomUUID(), 2, { orderId }),
    confirmation(orderId, 2, {
      items: [valid.data.items[0], valid.data.items[0]],
      totalMinor: 3000,
    }),
    message('payments', 'PaymentSucceeded.v1', orderId, 1, { orderId }),
  ];
  for (const event of invalid)
    await assert.rejects(
      Promise.resolve().then(() => messages.handle(event)),
      PermanentMessageError,
    );
  assert.equal(await count('tickets', { orderId }), 0);
  assert.equal(await count('inbox'), 0);

  await messages.handle(valid);
  const issued = await fixture.db
    .collection('tickets')
    .find({ orderId })
    .sort({ number: 1 })
    .toArray();
  assert.deepEqual(
    issued.map(({ seatId, entry }) => [seatId, entry]),
    [
      ['B-r2-s1', null],
      ['B-r2-s2', null],
    ],
  );
  assert.equal(await count('deliveries', { _id: orderId, state: 'PENDING' }), 1);
  const hints = await fixture.db
    .collection('outbox')
    .find({ 'envelope.eventType': 'RealtimeInvalidated.v1' })
    .toArray();
  assert.equal(hints.length, 1);
  assert.deepEqual(realtimeHintSchema.parse(hints[0].envelope.data), {
    scope: 'order',
    id: orderId,
  });

  // Stesso messaggio di nuovo, oppure un altro messaggio per lo stesso ordine (anche con posti
  // diversi): i biglietti già emessi restano quelli.
  await messages.handle(valid);
  await messages.handle({ ...confirmation(orderId, 1), eventId: randomUUID() });
  const again = await fixture.db
    .collection('tickets')
    .find({ orderId })
    .sort({ number: 1 })
    .toArray();
  assert.deepEqual(
    again.map(({ _id, qrHash }) => [_id, qrHash]),
    issued.map(({ _id, qrHash }) => [_id, qrHash]),
  );
  assert.equal(await count('deliveries', { _id: orderId }), 1);
  assert.equal(await count('outbox', { 'envelope.eventType': 'RealtimeInvalidated.v1' }), 1);
  assert.equal(await count('inbox'), 2);

  // Il QR non è salvato in chiaro: c'è la sua impronta e una copia cifrata.
  const credential = w.qr.reveal({
    id: issued[0]._id,
    qrKeyId: issued[0].qrKeyId,
    qrEncrypted: issued[0].qrEncrypted.value(),
  });
  assert.equal(issued[0].qrHash, createHash('sha256').update(credential).digest('hex'));
  assert.ok(!Buffer.from(issued[0].qrEncrypted.value()).includes(Buffer.from(credential)));
  assert.ok(!JSON.stringify(hints).includes(credential));
});

test('conferme dello stesso ordine in parallelo: un solo gruppo di biglietti', async () => {
  const orderId = randomUUID();
  await Promise.all(Array.from({ length: 4 }, () => w.issue.handle(confirmation(orderId, 3))));
  assert.equal(await count('tickets', { orderId }), 3);
  assert.equal(await count('deliveries', { _id: orderId }), 1);
  assert.equal(
    await count('outbox', {
      'envelope.eventType': 'RealtimeInvalidated.v1',
      'envelope.data.id': orderId,
    }),
    1,
  );
});

test('coda delle email: un invio alla volta, attese crescenti, DEAD dopo l’ultimo tentativo', async () => {
  const own = await ticketsDatabase();
  try {
    const mailWorld = world(own);
    const queue = new MongoMailQueue(own.db);
    const deliveries = own.db.collection('deliveries');
    const orderId = randomUUID();
    await mailWorld.issue.handle(confirmation(orderId));

    // Più copie di Ticket chiedono un invio insieme: lo prende una sola.
    const claimed = (await Promise.all(Array.from({ length: 5 }, () => queue.claim()))).filter(
      Boolean,
    );
    assert.equal(claimed.length, 1);
    const [job] = claimed;
    assert.equal(job.id, orderId);
    assert.equal(job.attempts, 1);

    // Invio fallito: si riprova dopo l'attesa prevista, non prima.
    await queue.settle(job);
    const retry = await deliveries.findOne({ _id: orderId });
    assert.equal(retry.state, 'PENDING');
    assert.equal(retry.lease, null);
    assert.ok(retry.nextRunAt.getTime() > Date.now() + mailDelivery.retryDelaysMs[0] / 2);
    assert.equal(await queue.claim(), undefined);
    // Chiudere con una prenotazione vecchia non cambia nulla.
    await queue.settle({ ...job, lease: randomUUID() }, 'SENT');
    assert.equal((await deliveries.findOne({ _id: orderId })).state, 'PENDING');

    // Tentativi finiti: l'invio diventa DEAD e non si prende più.
    await deliveries.updateOne(
      { _id: orderId },
      { $set: { attempts: mailDelivery.maxAttempts, nextRunAt: new Date(Date.now() - 1000) } },
    );
    assert.equal(await queue.claim(), undefined);
    assert.equal((await deliveries.findOne({ _id: orderId })).state, 'DEAD');

    // Un invio riuscito si chiude come SENT.
    const sentOrder = randomUUID();
    await mailWorld.issue.handle(confirmation(sentOrder));
    const next = await queue.claim();
    assert.equal(next.id, sentOrder);
    await queue.settle(next, 'SENT');
    assert.equal((await deliveries.findOne({ _id: sentOrder })).state, 'SENT');
    assert.equal(await queue.claim(), undefined);
  } finally {
    await own.close();
  }
});
