/** Messa in vendita rifiutata da Reservation: l'organizzatore vede il motivo e può riprovare. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { MessageWorker } from '../packages/messaging/dist/index.js';
import { SaleMessages } from '../services/reservations/dist/sales/messages.js';
import { cleanBroker } from './helpers/broker.mjs';
import { eventsService } from './helpers/events-service.mjs';
import { eventually } from './helpers/eventually.mjs';
import { reservationsService } from './helpers/reservations-service.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
let events, reservations, worker, owner, draft, original, failure;

const publication = async () => (await events.data.events.findOne({ _id: draft.id })).publication;
const provisionRequests = () =>
  events.db
    .collection('outbox')
    .find({ 'envelope.eventType': 'vendita.attivazione-richiesta' })
    .toArray();

const replies = () => reservations.db.collection('outbox');
const seats = (filter = {}) => reservations.data.seats.countDocuments(filter);
const prices = async (id = draft.id) =>
  (await reservations.data.sales.findOne({ _id: id })).categories.map((item) => item.priceMinor);

before(async () => {
  events = await eventsService({ namespace });
  reservations = await reservationsService({ namespace, identity: events.identity });
  worker = reservations.app.get(MessageWorker);
  await worker.stop();
  owner = await events.organizer('Organizzatore sfortunato');
  draft = await events.readyDraft(owner);
});
after(async () => {
  await reservations?.close();
  await events?.close();
  await cleanBroker(namespace);
});

test('un conflitto è registrato e l’evento resta privato, senza toccare i posti esistenti', async () => {
  await events.ok(`${draft.path}/publication`, owner.auth, 'POST', { revision: draft.revision });
  original = await events.provisionRequest(draft.id);
  // Nel database di prova Reservation ha già una vendita con lo stesso id ma altri prezzi.
  await reservations.app.get(SaleMessages).handle({
    ...original,
    eventId: randomUUID(),
    data: {
      ...original.data,
      categories: original.data.categories.map((item) => ({ ...item, priceMinor: 1 })),
    },
  });
  worker.start();
  const failed = await eventually(publication, (item) => item.state === 'FAILED');
  assert.equal(failed.failureCode, 'SNAPSHOT_CONFLICT');
  assert.equal(failed.attempt, 1);
  assert.deepEqual([...new Set(await prices())], [1]);
  assert.equal((await events.request(`/api/v1/events/${draft.id}`)).status, 404);
  const refusal = await replies().findOne({ 'envelope.eventType': 'vendita.attivazione-fallita' });
  failure = refusal.envelope;
});

test('si riprova con una chiave: stessi posti e prezzi, e i rifiuti vecchi non contano', async () => {
  await worker.stop();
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
  // Si toglie la vendita sbagliata inserita dalla prova, poi Reservation elabora la richiesta.
  await reservations.data.seats.deleteMany({ eventId: draft.id });
  await reservations.data.sales.deleteOne({ _id: draft.id });
  worker.start();
  const published = await eventually(publication, (item) => item.state === 'PUBLISHED');
  assert.equal(await seats(), 5);
  assert.deepEqual((await prices()).toSorted(), [2500, 4000]);
  assert.equal(await seats({ categoryId: 'standard' }), 4);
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

test('dati incoerenti sono rifiutati da Reservation senza lasciare posti a metà', async () => {
  // La vendita finirebbe dopo l'inizio dell'evento.
  const request = {
    ...original,
    eventId: randomUUID(),
    aggregateId: randomUUID(),
    data: { ...original.data, salesEndsAt: original.data.endsAt },
  };
  await reservations.app.get(SaleMessages).handle(request);
  assert.equal(await reservations.data.sales.findOne({ _id: request.aggregateId }), null);
  assert.equal(await seats({ eventId: request.aggregateId }), 0);
  const { envelope } = await replies().findOne({ 'envelope.causationId': request.eventId });
  assert.equal(envelope.eventType, 'vendita.attivazione-fallita');
  assert.equal(envelope.data.code, 'INVALID_SNAPSHOT');
});
