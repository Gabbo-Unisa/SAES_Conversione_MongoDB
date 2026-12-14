/**
 * Emissione dei biglietti (ordine.pagato di Order), su MongoDB. L'email la manda Notification.
 * Si lancia con: docker compose run --rm test-tickets
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  realtimeHintSchema,
  ticketsIssuedSchema,
} from '../../packages/event-contracts/dist/index.js';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { TicketMessages } from '../../services/tickets/dist/messages.js';
import { ticketsDatabase } from '../helpers/tickets-database.mjs';
import { paidOrder, world } from '../helpers/tickets-world.mjs';

let fixture, w;
before(async () => {
  fixture = await ticketsDatabase();
  w = world(fixture);
});
after(async () => {
  await fixture?.close();
});

/** Due biglietti, salvo diversa richiesta; il cliente non deve comparire negli avvisi. */
const paid = (orderId, options) =>
  paidOrder(orderId, { seats: 2, buyerSubject: 'cliente-riservato', ...options });
const count = (name, filter = {}) => fixture.db.collection(name).countDocuments(filter);

test('solo gli ordini pagati validi emettono biglietti, una volta sola', async () => {
  const messages = new TicketMessages(w.issue, w.projections);
  const orderId = randomUUID();
  const valid = paid(orderId);
  const [seat] = valid.data.items;
  const invalid = [
    { ...valid, eventId: randomUUID(), producer: 'payments' },
    paid(randomUUID(), { orderId }),
    paid(orderId, { items: [seat, seat] }),
    // Commissione e ricavo netto non danno l'importo pagato.
    paid(orderId, { netMinor: 1 }),
    { ...valid, eventId: randomUUID(), eventType: 'ordine.annullato' },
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
      ['A-r1-s1', null],
      ['A-r1-s2', null],
    ],
  );
  const hints = await fixture.db
    .collection('outbox')
    .find({ 'envelope.eventType': 'RealtimeInvalidated.v1' })
    .toArray();
  assert.equal(hints.length, 1);
  assert.deepEqual(realtimeHintSchema.parse(hints[0].envelope.data), {
    scope: 'order',
    id: orderId,
  });
  // Order riceve l'annuncio e può completare l'ordine: quanti biglietti, senza dati del cliente.
  const announced = () =>
    fixture.db
      .collection('outbox')
      .find({ 'envelope.eventType': 'biglietti.emessi', 'envelope.aggregateId': orderId })
      .toArray();
  const [{ envelope }] = await announced();
  const { issuedAt, ...facts } = ticketsIssuedSchema.parse(envelope.data);
  assert.ok(Math.abs(Date.parse(issuedAt) - Date.now()) < 60_000);
  assert.deepEqual(facts, {
    orderId,
    eventId: valid.data.eventId,
    organizerId: valid.data.organizerId,
    ticketCount: 2,
  });
  assert.equal(envelope.causationId, valid.eventId);

  // Stesso messaggio di nuovo, oppure un altro messaggio per lo stesso ordine (anche con posti
  // diversi): i biglietti già emessi restano quelli.
  await messages.handle(valid);
  await messages.handle(paid(orderId, { seats: 1 }));
  const again = await fixture.db
    .collection('tickets')
    .find({ orderId })
    .sort({ number: 1 })
    .toArray();
  assert.deepEqual(
    again.map(({ _id, qrHash }) => [_id, qrHash]),
    issued.map(({ _id, qrHash }) => [_id, qrHash]),
  );
  assert.equal(await count('outbox', { 'envelope.eventType': 'RealtimeInvalidated.v1' }), 1);
  assert.equal((await announced()).length, 1);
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

test('annunci dello stesso ordine in parallelo: un solo gruppo di biglietti', async () => {
  const orderId = randomUUID();
  await Promise.all(Array.from({ length: 4 }, () => w.issue.handle(paid(orderId, { seats: 3 }))));
  assert.equal(await count('tickets', { orderId }), 3);
  assert.equal(
    await count('outbox', {
      'envelope.eventType': 'RealtimeInvalidated.v1',
      'envelope.data.id': orderId,
    }),
    1,
  );
});
