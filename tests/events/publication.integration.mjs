/** UC-EVT-04: controlli, riepilogo, pubblicazione e risposte di Reservation (qui simulate). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { message } from '../../packages/event-contracts/dist/index.js';
import { configuration, daysFromNow, eventsService } from '../helpers/events-service.mjs';

let events, owner;
before(async () => {
  events = await eventsService();
  owner = await events.organizer();
});
after(() => events?.close());

const requests = (eventId, eventType = 'vendita.attivazione-richiesta') =>
  events.db
    .collection('outbox')
    .countDocuments({ 'envelope.aggregateId': eventId, 'envelope.eventType': eventType });
const check = (draft) => events.ok(`${draft.path}/publication`, owner.auth);
const publish = (draft, revision = draft.revision) =>
  events.request(`${draft.path}/publication`, owner.auth, 'POST', { revision });
const stored = async (id) => (await events.data.events.findOne({ _id: id })).publication;
/** Reservation rifiuta la messa in vendita. */
async function refuse(id, causationId) {
  const { version, requestId, snapshotHash } = await stored(id);
  await events.messages.handle({
    ...message('reservations', 'vendita.attivazione-fallita', id, version, {
      snapshotHash,
      code: 'SNAPSHOT_CONFLICT',
    }),
    causationId: causationId ?? requestId,
  });
}

test('il controllo dice tutto quello che manca e dove si corregge (flusso 2a)', async () => {
  const { id } = await events.ok(owner.path, owner.auth, 'POST', { title: 'Vuoto' });
  const draft = { id, path: `${owner.path}/${id}`, revision: 0 };
  const { problems, summary } = await check(draft);
  assert.equal(summary, null);
  assert.deepEqual(
    problems.map((problem) => problem.section),
    ['details', 'details', 'cover', 'sales'],
  );
  const refused = await publish(draft);
  assert.equal(refused.status, 422);
  assert.equal(await requests(id), 0);
});

test('un evento già iniziato o con la vendita finita non si pubblica', async () => {
  for (const [startsAt, salesEndsAt] of [
    [daysFromNow(-1), daysFromNow(-2)],
    [daysFromNow(2), daysFromNow(-1)],
  ]) {
    const draft = await events.readyDraft(owner, {
      config: {
        startsAt: startsAt.toISOString(),
        endsAt: daysFromNow(3).toISOString(),
        salesStartsAt: daysFromNow(-5).toISOString(),
        salesEndsAt: salesEndsAt.toISOString(),
      },
    });
    const { problems } = await check(draft);
    assert.deepEqual(
      problems.map(({ section }) => section),
      ['sales'],
    );
    assert.match(problems[0].message, /nel futuro/);
    assert.equal((await publish(draft)).status, 422);
  }
});

test('il riepilogo contiene i dati e i posti per categoria di biglietto (passo 3)', async () => {
  const draft = await events.readyDraft(owner);
  const { problems, summary, revision } = await check(draft);
  assert.deepEqual(problems, []);
  assert.equal(revision, draft.revision);
  assert.equal(summary.title, 'Concerto d’estate');
  assert.equal(summary.venueName, 'Teatro Verdi');
  assert.equal(summary.capacity, 5);
  assert.deepEqual(summary.categories, [
    { id: 'standard', name: 'Platea', priceMinor: 2500, seats: 4 },
    { id: 'front', name: 'Prima fila', priceMinor: 4000, seats: 1 },
  ]);
});

test('vale solo la revisione letta nel riepilogo: se la bozza cambia si ripete (flusso 5a)', async () => {
  const draft = await events.readyDraft(owner);
  await events.ok(draft.path, owner.auth, 'PATCH', { title: 'Cambiato', description: 'Nuova' });
  const late = await publish(draft);
  assert.equal(late.status, 409);
  assert.equal(late.body.code, 'DRAFT_CHANGED');
  assert.equal(await requests(draft.id), 0);
});

test('la pubblicazione è confermata da Reservation; richieste e conferme ripetute non contano', async () => {
  const draft = await events.readyDraft(owner);
  const results = await Promise.all([publish(draft), publish(draft), publish(draft)]);
  assert.ok(results.every(({ status, body }) => status === 201 && body.state === 'PROVISIONING'));
  assert.equal(await requests(draft.id), 1);
  const { data } = await events.provisionRequest(draft.id);
  assert.equal(data.seats.length, 5);
  assert.equal('admissionStartsAt' in data, false);
  // Finché Reservation non conferma, il pubblico non vede niente.
  assert.equal((await events.request(`/api/v1/events/${draft.id}`)).status, 404);
  assert.equal((await events.ok(draft.path, owner.auth)).state, 'BOZZA');
  const frozen = await events.request(`${draft.path}/configuration`, owner.auth, 'PUT', {
    revision: draft.revision,
    configuration: configuration(),
  });
  assert.equal(frozen.body.code, 'SALE_FROZEN');
  await events.confirm(draft.id);
  await events.confirm(draft.id);
  assert.equal((await events.ok(draft.path, owner.auth)).state, 'PUBBLICATO');
  assert.equal((await events.ok(`/api/v1/events/${draft.id}`)).title, 'Concerto d’estate');
  assert.equal(await requests(draft.id, 'evento.pubblicato'), 1);
  assert.equal((await events.data.covers.findOne({ _id: draft.coverId })).isPublic, true);
});

test('una conferma per altri posti o da un altro servizio è respinta', async () => {
  const draft = await events.readyDraft(owner);
  await publish(draft);
  const confirmation = (producer, snapshotHash) =>
    message(producer, 'vendita.attivata', draft.id, 1, { snapshotHash });
  const { snapshotHash } = await stored(draft.id);
  await assert.rejects(events.messages.handle(confirmation('reservations', 'a'.repeat(64))));
  await assert.rejects(events.messages.handle(confirmation('payments', snapshotHash)));
  assert.equal((await stored(draft.id)).state, 'PROVISIONING');
});

test('dopo un rifiuto l’evento si corregge e si ripete, con una chiave per tentativo', async () => {
  const draft = await events.readyDraft(owner);
  await publish(draft);
  await refuse(draft.id);
  const failed = await events.ok(draft.path, owner.auth);
  assert.equal(failed.publication.state, 'FAILED');
  assert.equal(failed.publication.failureCode, 'SNAPSHOT_CONFLICT');
  // L'evento rifiutato si può correggere come una bozza.
  const prices = configuration().categories.map((item) => ({ ...item, priceMinor: 1900 }));
  await events.ok(`${draft.path}/configuration`, owner.auth, 'PUT', {
    revision: failed.revision,
    configuration: configuration({ categories: prices }),
  });
  const key = randomUUID();
  const retry = (idempotencyKey, expectedAttempt = 1) =>
    events.request(
      `${draft.path}/publication/retry`,
      owner.auth,
      'POST',
      { expectedAttempt },
      idempotencyKey ? { 'idempotency-key': idempotencyKey } : {},
    );
  assert.equal((await retry()).status, 422);
  const results = await Promise.all([retry(key), retry(key)]);
  assert.ok(
    results.every(({ status, body }) => status === 201 && body.attempt === 2),
    JSON.stringify(results.map(({ body }) => body)),
  );
  assert.equal(await requests(draft.id), 2);
  assert.ok(
    (await events.provisionRequest(draft.id)).data.categories.every((c) => c.priceMinor === 1900),
  );
  // La stessa chiave non vale per un altro tentativo; un rifiuto vecchio non chiude quello nuovo.
  assert.equal((await retry(key, 2)).status, 409);
  await refuse(draft.id, randomUUID());
  assert.equal((await stored(draft.id)).state, 'PROVISIONING');
  await events.confirm(draft.id);
  await refuse(draft.id);
  assert.equal((await stored(draft.id)).state, 'PUBLISHED');
  assert.equal((await events.ok(`/api/v1/events/${draft.id}`)).minPriceMinor, 1900);
});

test('sospensione e ripresa della vendita: vale solo l’ultimo comando', async () => {
  const live = await events.published(owner);
  const change = (paused, expectedVersion) =>
    events.request(`${live.path}/availability`, owner.auth, 'PUT', { paused, expectedVersion });
  const acknowledge = (commandVersion, paused) =>
    events.messages.handle(
      message('reservations', 'vendita.disponibilita-cambiata', live.id, 1, {
        commandVersion,
        paused,
      }),
    );
  const first = await change(true, 0);
  assert.equal(first.status, 200);
  assert.equal(first.body.acknowledgedPaused, false);
  assert.equal((await change(false, 0)).body.code, 'COMMAND_CHANGED');
  assert.equal((await change(false, 1)).status, 200);
  await assert.rejects(acknowledge(2, true));
  await acknowledge(2, false);
  await acknowledge(1, true);
  const { acknowledgedVersion, acknowledgedPaused } = await stored(live.id);
  assert.deepEqual([acknowledgedVersion, acknowledgedPaused], [2, false]);
  const draft = await events.readyDraft(owner);
  assert.equal(
    (
      await events.request(`${draft.path}/availability`, owner.auth, 'PUT', {
        paused: true,
        expectedVersion: 0,
      })
    ).body.code,
    'NOT_PUBLISHED',
  );
});

test('un evento a soli biglietti senza posto numerato si pubblica con le quantità', async () => {
  const config = {
    // Nessuna mappa: l'helper altrimenti aggiungerebbe quella predefinita.
    layout: undefined,
    categories: [
      { id: 'standard', name: 'Platea', priceMinor: 2500, quantity: 120 },
      { id: 'front', name: 'Prima fila', priceMinor: 4000, quantity: 30 },
    ],
  };
  const draft = await events.readyDraft(owner, { config });
  const { problems, summary } = await check(draft);
  assert.deepEqual(problems, []);
  assert.equal(summary.capacity, 150);
  assert.deepEqual(
    summary.categories.map(({ id, seats }) => [id, seats]),
    [
      ['standard', 120],
      ['front', 30],
    ],
  );
  assert.equal((await publish(draft)).status, 201);
  const { data } = await events.provisionRequest(draft.id);
  assert.deepEqual(data.seats, []);
  assert.deepEqual(
    data.categories.map(({ id, quantity }) => [id, quantity]),
    [
      ['standard', 120],
      ['front', 30],
    ],
  );
  await events.confirm(draft.id);
  assert.equal((await events.ok(draft.path, owner.auth)).state, 'PUBBLICATO');
});
