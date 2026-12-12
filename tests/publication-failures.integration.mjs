/** Messa in vendita rifiutata da Booking: l'organizzatore vede il motivo e può riprovare. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { MessageWorker } from '../packages/messaging/dist/index.js';
import { ProvisionSale } from '../services/booking/dist/provision.js';
import { bookingFixture } from './helpers/booking.mjs';
import { cleanBroker } from './helpers/broker.mjs';
import { eventsService } from './helpers/events-service.mjs';
import { eventually } from './helpers/eventually.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
let events, booking, owner, draft, original, failure;

const publication = async () => (await events.data.events.findOne({ _id: draft.id })).publication;
const provisionRequests = () =>
  events.db
    .collection('outbox')
    .find({ 'envelope.eventType': 'SaleProvisionRequested.v1' })
    .toArray();

before(async () => {
  events = await eventsService({ namespace });
  booking = await bookingFixture(namespace);
  await booking.app.get(MessageWorker).stop();
  owner = await events.organizer('Organizzatore sfortunato');
  draft = await events.readyDraft(owner);
});
after(async () => {
  await booking?.close();
  await events?.close();
  await cleanBroker(namespace);
});

test('un conflitto è registrato e l’evento resta privato, senza toccare i posti esistenti', async () => {
  await events.ok(`${draft.path}/publication`, owner.auth, 'POST', { revision: draft.revision });
  original = await events.provisionRequest(draft.id);
  // Nel database di prova Booking ha già una vendita con lo stesso id ma altri prezzi.
  await new ProvisionSale(booking.db).handle({
    ...original,
    eventId: randomUUID(),
    data: {
      ...original.data,
      seats: original.data.seats.map((seat) => ({ ...seat, priceMinor: 1 })),
    },
  });
  booking.app.get(MessageWorker).start();
  const failed = await eventually(publication, (item) => item.state === 'FAILED');
  assert.equal(failed.failureCode, 'SNAPSHOT_CONFLICT');
  assert.equal(failed.attempt, 1);
  assert.equal((await booking.db.seatInventory.findFirst()).priceMinor, 1);
  assert.equal((await events.request(`/api/v1/events/${draft.id}`)).status, 404);
  failure = (
    await booking.db.outbox.findFirst({
      where: { envelope: { path: ['eventType'], equals: 'SaleProvisionFailed.v1' } },
    })
  ).envelope;
});
test('si riprova con una chiave: stessi posti e prezzi, e i rifiuti vecchi non contano', async () => {
  await booking.app.get(MessageWorker).stop();
  const key = randomUUID();
  const retry = (auth = owner.auth, idempotencyKey = key, expectedAttempt = 1) =>
    events.request(
      `${draft.path}/publication/retry`,
      auth,
      'POST',
      { expectedAttempt },
      idempotencyKey ? { 'idempotency-key': idempotencyKey } : {},
    );
  assert.equal((await retry(owner.auth, null)).status, 422);
  assert.equal((await retry((await events.organizer()).auth)).status, 404);
  const results = await Promise.all([retry(), retry()]);
  assert.ok(results.every((result) => result.status === 201 && result.body.attempt === 2));
  const requests = await provisionRequests();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].envelope.data, requests[1].envelope.data);
  assert.equal(await events.db.collection('publication_retries').countDocuments(), 1);
  assert.equal((await retry(owner.auth, key, 2)).status, 409);
  await events.messages.handle({ ...failure, eventId: randomUUID() });
  assert.equal((await publication()).state, 'PROVISIONING');
  // Si toglie la vendita sbagliata inserita dalla prova, poi Booking elabora la richiesta.
  await booking.db.seatInventory.deleteMany({ where: { saleId: draft.id } });
  await booking.db.sale.delete({ where: { id: draft.id } });
  booking.app.get(MessageWorker).start();
  const published = await eventually(publication, (item) => item.state === 'PUBLISHED');
  assert.equal(await booking.db.seatInventory.count(), 5);
  assert.equal(await booking.db.seatInventory.count({ where: { priceMinor: 2500 } }), 4);
  // La stessa richiesta, ripetuta dopo il successo, non riparte.
  assert.equal((await retry()).status, 201);
  assert.equal((await provisionRequests()).length, 2);
  await events.messages.handle({
    ...failure,
    eventId: randomUUID(),
    causationId: published.requestId,
  });
  assert.equal((await publication()).state, 'PUBLISHED');
  assert.equal((await events.ok('/api/v1/events')).total, 1);
});
test('dati incoerenti sono rifiutati da Booking senza lasciare posti a metà', async () => {
  // La vendita finirebbe dopo l'inizio dell'evento.
  const request = {
    ...original,
    eventId: randomUUID(),
    aggregateId: randomUUID(),
    data: { ...original.data, salesEndsAt: original.data.endsAt },
  };
  await new ProvisionSale(booking.db).handle(request);
  assert.equal(await booking.db.sale.count({ where: { id: request.aggregateId } }), 0);
  assert.equal(await booking.db.seatInventory.count({ where: { saleId: request.aggregateId } }), 0);
  const receipt = await booking.db.outbox.findFirst({
    where: { envelope: { path: ['causationId'], equals: request.eventId } },
  });
  assert.equal(receipt.envelope.eventType, 'SaleProvisionFailed.v1');
  assert.equal(receipt.envelope.data.code, 'INVALID_SNAPSHOT');
});
