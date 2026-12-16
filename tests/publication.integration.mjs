/**
 * Messa in vendita di un evento con i servizi veri: Event e Reservation si parlano solo con
 * RabbitMQ. Si controllano guasti, messaggi persi e messaggi ripetuti.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { connect } from 'amqplib';
import { saleRoutes } from '../packages/event-contracts/dist/index.js';
import { Broker, MessageWorker } from '../packages/messaging/dist/index.js';
import { SaleMessages } from '../services/reservations/dist/sales/messages.js';
import { saleState } from '../services/reservations/dist/sales/state.js';
import { cleanBroker } from './helpers/broker.mjs';
import { configuration, eventsService } from './helpers/events-service.mjs';
import { eventually } from './helpers/eventually.mjs';
import { reservationsService } from './helpers/reservations-service.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
let events, reservations, owner, draft, outbox, envelope;

const publication = async () =>
  (await events.data.events.findOne({ _id: draft.id }))?.publication ?? null;
const coverIsPublic = async () =>
  (await events.data.covers.findOne({ _id: draft.coverId })).isPublic;
const provisionRequests = () =>
  outbox.countDocuments({ 'envelope.eventType': 'vendita.attivazione-richiesta' });
const publish = () =>
  events.request(`${draft.path}/publication`, owner.auth, 'POST', { revision: draft.revision });
const sale = (id = draft.id) => reservations.data.sales.findOne({ _id: id });
const seats = () => reservations.data.seats.countDocuments();
/** La pagina pubblica della vendita, come la vede il cliente. */
const saleView = async (id = draft.id) => (await reservations.request(`/api/v1/sales/${id}`)).body;
const priceOf = async (seatId) =>
  (await saleView()).seats.find((seat) => seat.seatId === seatId).priceMinor;

before(async () => {
  events = await eventsService({ namespace });
  outbox = events.db.collection('outbox');
  owner = await events.organizer('Organizzatore che pubblica');
  draft = await events.readyDraft(owner);
});
after(async () => {
  await reservations?.close();
  await events?.close();
  await cleanBroker(namespace);
});

test('se Reservation è fermo la pubblicazione resta in attesa e si completa al suo ritorno', async () => {
  const first = await publish();
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.state, 'PROVISIONING');
  assert.equal((await events.request(`/api/v1/events/${draft.id}`)).status, 404);
  assert.equal((await events.ok('/api/v1/events')).total, 0);
  // Ripetere la richiesta non crea una seconda messa in vendita e i posti sono bloccati.
  assert.equal((await publish()).body.state, 'PROVISIONING');
  assert.equal(await provisionRequests(), 1);
  const frozen = await events.request(`${draft.path}/configuration`, owner.auth, 'PUT', {
    revision: draft.revision,
    configuration: configuration(),
  });
  assert.equal(frozen.body.code, 'SALE_FROZEN');
  const row = await eventually(
    () => outbox.findOne({ 'envelope.eventType': 'vendita.attivazione-richiesta' }),
    (item) => !!item?.sentAt,
  );
  envelope = row.envelope;
  assert.equal((await publication()).state, 'PROVISIONING');
  assert.equal(await coverIsPublic(), false);
  reservations = await reservationsService({ namespace, identity: events.identity });
  await eventually(publication, (value) => value?.state === 'PUBLISHED');
  assert.equal((await events.ok(`/api/v1/events/${draft.id}`)).state, 'PUBBLICATO');
  assert.equal(await reservations.data.sales.countDocuments(), 1);
  assert.equal(await seats(), 5);
  assert.deepEqual([await priceOf('r1-s1'), await priceOf('r1-s2')], [4000, 2500]);
  assert.equal(await coverIsPublic(), true);
});

test('messaggi ripetuti non duplicano i posti e non cambiano i prezzi già in vendita', async () => {
  const request = await outbox.findOne({ _id: envelope.eventId });
  const replies = reservations.db.collection('outbox');
  const receipt = await eventually(
    () => replies.findOne({ 'envelope.eventType': 'vendita.attivata' }),
    (row) => !!row?.sentAt,
  );
  // Come se la conferma di RabbitMQ fosse andata persa: i due messaggi ripartono.
  for (const [queue, row] of [
    [outbox, request],
    [replies, receipt],
  ]) {
    await queue.updateOne({ _id: row._id }, { $set: { sentAt: null, availableAt: new Date(0) } });
    await eventually(
      () => queue.findOne({ _id: row._id }),
      (item) => item?.sentAt && item.attempts > row.attempts,
    );
  }
  const handler = reservations.app.get(SaleMessages);
  await handler.handle({ ...envelope, eventId: randomUUID() });
  const rejectedId = randomUUID();
  await handler.handle({
    ...envelope,
    eventId: rejectedId,
    data: {
      ...envelope.data,
      categories: envelope.data.categories.map((item) => ({ ...item, priceMinor: 1 })),
    },
  });
  const { envelope: rejection } = await replies.findOne({ 'envelope.causationId': rejectedId });
  assert.equal(rejection.eventType, 'vendita.attivazione-fallita');
  assert.equal(rejection.data.code, 'SNAPSHOT_CONFLICT');
  await assert.rejects(
    handler.handle({ ...envelope, eventId: randomUUID(), aggregateVersion: 2 }),
    /non validi/,
  );
  assert.equal(await seats(), 5);
  assert.equal(await priceOf('r1-s2'), 2500);
  assert.equal(await reservations.db.collection('inbox').countDocuments(), 3);
  assert.equal((await publication()).state, 'PUBLISHED');
});

test('un messaggio illeggibile finisce negli scarti, senza girare a vuoto né toccare i dati', async () => {
  const connection = await connect(process.env.AMQP_URL);
  try {
    const channel = await connection.createConfirmChannel();
    channel.sendToQueue(`${namespace}.reservations`, Buffer.from('{invalid'), { persistent: true });
    await channel.waitForConfirms();
    await eventually(
      () => channel.checkQueue(`${namespace}.reservations.dlq`),
      (queue) => queue.messageCount === 1,
    );
    assert.equal(await reservations.data.sales.countDocuments(), 1);
  } finally {
    await connection.close();
  }
});

test('vendita, posti, messaggio ricevuto e risposta: o tutti o nessuno', async () => {
  const id = randomUUID();
  const request = { ...envelope, eventId: randomUUID(), aggregateId: id };
  // Il database vero, ma la risposta non si riesce a salvare.
  const broken = new Proxy(reservations.db, {
    get(db, name) {
      if (name !== 'collection') return Reflect.get(db, name).bind(db);
      return (collection) =>
        collection === 'outbox'
          ? { insertOne: () => Promise.reject(new Error('guasto simulato dell’outbox')) }
          : db.collection(collection);
    },
  });
  await assert.rejects(
    new SaleMessages(broken, reservations.fixture.client).handle(request),
    /guasto simulato/,
  );
  assert.equal(await sale(id), null);
  assert.equal(await reservations.data.seats.countDocuments({ eventId: id }), 0);
  assert.equal(
    await reservations.db.collection('inbox').countDocuments({ _id: request.eventId }),
    0,
  );
});

test('un messaggio senza destinazione è un errore; un guasto passeggero si riprova con un’attesa e un limite', async () => {
  const isolatedNamespace = `eventflow-test-${randomUUID()}`;
  const broker = new Broker({
    url: process.env.AMQP_URL,
    namespace: isolatedNamespace,
    consumer: 'reservations',
    routes: saleRoutes,
  });
  let attempts = 0;
  const exhausted = { ...envelope, eventId: randomUUID() };
  try {
    await broker.open(async (event) => {
      if (event.eventId === exhausted.eventId) throw new Error('database sempre fermo');
      attempts++;
      if (attempts === 1) throw new Error('database fermo per poco');
    });
    await assert.rejects(
      broker.publish({ ...envelope, eventType: 'UnknownEvent.v1' }),
      /Unroutable/,
    );
    const started = Date.now();
    await broker.publish(envelope);
    await eventually(
      async () => attempts,
      (value) => value === 2,
    );
    assert.ok(Date.now() - started >= 4500);
    const connection = await connect(process.env.AMQP_URL);
    try {
      const channel = await connection.createConfirmChannel();
      channel.sendToQueue(
        `${isolatedNamespace}.reservations`,
        Buffer.from(JSON.stringify(exhausted)),
        {
          persistent: true,
          headers: { 'x-attempt': 4 },
        },
      );
      await channel.waitForConfirms();
      await eventually(
        () => channel.checkQueue(`${isolatedNamespace}.reservations.dlq`),
        (queue) => queue.messageCount === 1,
      );
    } finally {
      await connection.close();
    }
  } finally {
    await broker.close();
    await cleanBroker(isolatedNamespace);
  }
});

test('sospensione e ripresa: si vede la conferma in attesa e vale solo l’ultimo comando', async () => {
  const change = (paused, expectedVersion) =>
    events.request(`${draft.path}/availability`, owner.auth, 'PUT', { paused, expectedVersion });
  assert.equal((await change(true, 0)).status, 200);
  await eventually(publication, (value) => value.acknowledgedVersion === 1);
  assert.equal((await sale()).paused, true);
  const worker = reservations.app.get(MessageWorker);
  await worker.stop();
  try {
    assert.equal((await change(false, 1)).status, 200);
    assert.equal((await change(true, 1)).status, 409);
    assert.equal((await change(true, 2)).status, 200);
    const pending = (await events.ok(draft.path, owner.auth)).publication;
    assert.equal(pending.commandVersion, 3);
    assert.equal(pending.acknowledgedVersion, 1);
    // Reservation riceve i comandi in ordine inverso, con un doppione.
    const commands = (
      await outbox.find({ 'envelope.eventType': 'vendita.disponibilita-richiesta' }).toArray()
    )
      .map((row) => row.envelope)
      .sort((a, b) => b.data.commandVersion - a.data.commandVersion);
    const handler = reservations.app.get(SaleMessages);
    for (const event of commands) await handler.handle(event);
    await handler.handle(commands[0]);
    const { commandVersion, paused } = await sale();
    assert.deepEqual([commandVersion, paused], [3, true]);
    await assert.rejects(
      handler.handle({
        ...commands[0],
        eventId: randomUUID(),
        data: { commandVersion: 3, paused: false },
      }),
      /Due comandi diversi/,
    );
  } finally {
    worker.start();
  }
  await eventually(publication, (value) => value.acknowledgedVersion === 3);
  const confirmed = (await events.ok(draft.path, owner.auth)).publication;
  assert.equal(confirmed.acknowledgedPaused, true);
  assert.equal((await change(false, 3)).status, 200);
  await eventually(publication, (value) => value.acknowledgedVersion === 4);
  assert.equal((await saleView()).state, 'SCHEDULED');
});

test('le vendite aprono all’ora di inizio (compresa) e chiudono a quella di fine (esclusa)', async () => {
  const start = new Date('2035-06-01T10:00:00Z');
  const end = new Date('2035-06-01T12:00:00Z');
  const open = { salesStartsAt: start, salesEndsAt: end, paused: false };
  const before = (date) => new Date(date.getTime() - 1);
  assert.equal(saleState(open, before(start)), 'SCHEDULED');
  assert.equal(saleState(open, start), 'OPEN');
  assert.equal(saleState({ ...open, paused: true }, start), 'PAUSED');
  assert.equal(saleState(open, before(end)), 'OPEN');
  assert.equal(saleState(open, end), 'CLOSED');
  assert.equal(saleState({ ...open, paused: true }, end), 'CLOSED');

  // Una vendita finita resta chiusa anche se la si sospende e la si riprende.
  const { id } = await reservations.sale({
    salesStartsAt: '2020-01-01T10:00:00Z',
    salesEndsAt: '2020-01-01T12:00:00Z',
  });
  assert.equal((await saleView(id)).state, 'CLOSED');
  const handler = reservations.app.get(SaleMessages);
  for (const [commandVersion, paused] of [
    [1, true],
    [2, false],
  ])
    await handler.handle({
      ...envelope,
      eventId: randomUUID(),
      aggregateId: id,
      eventType: 'vendita.disponibilita-richiesta',
      data: { commandVersion, paused },
    });
  const result = await saleView(id);
  assert.equal(result.state, 'CLOSED');
  assert.equal(result.paused, false);
  assert.ok(Math.abs(Date.now() - Date.parse(result.serverNow)) < 5000);
});

test('una modifica dopo la pubblicazione attraversa i due servizi, e i posti venduti la fermano', async () => {
  const now = Date.now();
  const at = (days) => new Date(now + days * 86_400_000).toISOString();
  const dates = { startsAt: at(9), endsAt: at(10), salesStartsAt: at(-1), salesEndsAt: at(8) };
  draft = await events.readyDraft(owner, { config: dates });
  assert.equal((await publish()).status, 201);
  await eventually(publication, (value) => value?.state === 'PUBLISHED');
  const save = async (changes) => {
    const { revision } = await events.ok(draft.path, owner.auth);
    const { body } = await events.request(`${draft.path}/configuration`, owner.auth, 'PUT', {
      revision,
      configuration: configuration({ ...dates, ...changes }),
    });
    const { version } = body.saleChange;
    return eventually(
      async () => (await events.ok(draft.path, owner.auth)).saleChange,
      (change) => change.version === version && change.state !== 'PENDING',
    );
  };
  const shown = () => events.ok(`/api/v1/events/${draft.id}`);
  const cheaper = configuration().categories.map((item) => ({ ...item, priceMinor: 900 }));
  assert.equal((await save({ city: 'Napoli', categories: cheaper })).state, 'APPLIED');
  assert.deepEqual([(await shown()).city, (await shown()).minPriceMinor], ['Napoli', 900]);
  assert.equal(await priceOf('r1-s1'), 900);
  assert.equal((await saleView()).event.city, 'Napoli');

  const reserved = await reservations.reserve(await reservations.buyer(), draft.id, ['r1-s1']);
  assert.equal(reserved.status, 201, JSON.stringify(reserved.body));
  // Il posto prenotato è in prima fila: passarlo in platea non si può, e nulla cambia.
  const { layout } = configuration();
  const refusal = await save({ city: 'Roma', layout: { ...layout, overrides: [] } });
  assert.equal(refusal.state, 'REFUSED');
  assert.deepEqual(
    refusal.refusal.seats.map(({ seatId, state }) => [seatId, state]),
    [['r1-s1', 'RISERVATO']],
  );
  assert.equal((await shown()).city, 'Napoli');
  assert.equal((await saleView()).event.city, 'Napoli');
});
