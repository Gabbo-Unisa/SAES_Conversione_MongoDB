/**
 * Messa in vendita di un evento con i servizi veri: Event (MongoDB) e Booking (PostgreSQL) si
 * parlano solo con RabbitMQ. Si controllano guasti, messaggi persi e messaggi ripetuti.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { connect } from 'amqplib';
import { saleRoutes } from '../packages/event-contracts/dist/index.js';
import { Broker, Outbox, MessageWorker } from '../packages/messaging/dist/index.js';
import { ChangeAvailability } from '../services/booking/dist/availability.js';
import { ProvisionSale } from '../services/booking/dist/provision.js';
import { SaleReader, salesState } from '../services/booking/dist/sale-reader.js';
import { bookingFixture } from './helpers/booking.mjs';
import { cleanBroker } from './helpers/broker.mjs';
import { configuration, eventsService } from './helpers/events-service.mjs';
import { eventually } from './helpers/eventually.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
let events, booking, owner, draft, outbox, envelope;

const publication = async () =>
  (await events.data.events.findOne({ _id: draft.id }))?.publication ?? null;
const coverIsPublic = async () =>
  (await events.data.covers.findOne({ _id: draft.coverId })).isPublic;
const provisionRequests = () =>
  outbox.countDocuments({ 'envelope.eventType': 'SaleProvisionRequested.v1' });
const publish = () =>
  events.request(`${draft.path}/publication`, owner.auth, 'POST', { revision: draft.revision });
const priceOf = async (seatId) =>
  (await booking.db.seatInventory.findFirst({ where: { saleId: draft.id, seatId } })).priceMinor;

before(async () => {
  events = await eventsService({ namespace });
  outbox = events.db.collection('outbox');
  owner = await events.organizer('Organizzatore che pubblica');
  draft = await events.readyDraft(owner);
});
after(async () => {
  await booking?.close();
  await events?.close();
  await cleanBroker(namespace);
});

test('se Booking è fermo la pubblicazione resta in attesa e si completa al suo ritorno', async () => {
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
    () => outbox.findOne({ 'envelope.eventType': 'SaleProvisionRequested.v1' }),
    (item) => !!item?.sentAt,
  );
  envelope = row.envelope;
  assert.equal((await publication()).state, 'PROVISIONING');
  assert.equal(await coverIsPublic(), false);
  booking = await bookingFixture(namespace);
  await eventually(publication, (value) => value?.state === 'PUBLISHED');
  assert.equal((await events.ok(`/api/v1/events/${draft.id}`)).state, 'PUBBLICATO');
  assert.equal(await booking.db.sale.count(), 1);
  assert.equal(await booking.db.seatInventory.count(), 5);
  assert.deepEqual([await priceOf('r1-s1'), await priceOf('r1-s2')], [4000, 2500]);
  assert.equal(await coverIsPublic(), true);
});
test('messaggi ripetuti non duplicano i posti e non cambiano i prezzi già in vendita', async () => {
  const request = await outbox.findOne({ _id: envelope.eventId });
  const receipt = await eventually(
    () =>
      booking.db.outbox.findFirst({
        where: { envelope: { path: ['eventType'], equals: 'SaleProvisioned.v1' } },
      }),
    (row) => !!row?.sentAt,
  );
  // Come se la conferma di RabbitMQ fosse andata persa: i due messaggi ripartono.
  await outbox.updateOne(
    { _id: request._id },
    { $set: { sentAt: null, availableAt: new Date(0) } },
  );
  await booking.db.outbox.update({
    where: { id: receipt.id },
    data: { sentAt: null, availableAt: new Date(0) },
  });
  await eventually(
    () => outbox.findOne({ _id: request._id }),
    (row) => row?.sentAt && row.attempts > request.attempts,
  );
  await eventually(
    () => booking.db.outbox.findUnique({ where: { id: receipt.id } }),
    (row) => row?.sentAt && row.attempts > receipt.attempts,
  );
  const handler = new ProvisionSale(booking.db);
  await handler.handle({ ...envelope, eventId: randomUUID() });
  const rejectedId = randomUUID();
  await handler.handle({
    ...envelope,
    eventId: rejectedId,
    data: {
      ...envelope.data,
      seats: envelope.data.seats.map((seat) => ({ ...seat, priceMinor: 1 })),
    },
  });
  const rejection = await booking.db.outbox.findFirst({
    where: { envelope: { path: ['causationId'], equals: rejectedId } },
  });
  assert.equal(rejection.envelope.eventType, 'SaleProvisionFailed.v1');
  assert.equal(rejection.envelope.data.code, 'SNAPSHOT_CONFLICT');
  await assert.rejects(
    handler.handle({ ...envelope, eventId: randomUUID(), aggregateVersion: 2 }),
    /Invalid sale snapshot/,
  );
  assert.equal(await booking.db.seatInventory.count(), 5);
  assert.equal(await priceOf('r1-s2'), 2500);
  assert.equal(await booking.db.inbox.count(), 3);
  assert.equal((await publication()).state, 'PUBLISHED');
});
test('malformed messages are confirmed into a dead-letter queue instead of looping or touching domain data', async () => {
  const connection = await connect(process.env.AMQP_URL);
  try {
    const channel = await connection.createConfirmChannel();
    channel.sendToQueue(`${namespace}.booking`, Buffer.from('{invalid'), { persistent: true });
    await channel.waitForConfirms();
    await eventually(
      () => channel.checkQueue(`${namespace}.booking.dlq`),
      (queue) => queue.messageCount === 1,
    );
    assert.equal(await booking.db.sale.count(), 1);
  } finally {
    await connection.close();
  }
});
test('outbox su PostgreSQL: un messaggio è preso da una copia sola e si recupera dopo un guasto', async () => {
  const isolated = await bookingFixture(`eventflow-test-${randomUUID()}`, 0, {
    EVENTFLOW_WORKLOAD: 'http',
  });
  try {
    const item = { ...envelope, eventId: randomUUID() };
    await isolated.db.outbox.create({ data: { id: item.eventId, envelope: item } });
    const store = new Outbox((sql, ...values) => isolated.db.$queryRawUnsafe(sql, ...values));
    const claims = await Promise.all([store.claim(), store.claim()]);
    assert.equal(claims.filter(Boolean).length, 1);
    const first = claims.find(Boolean);
    await isolated.db.outbox.update({
      where: { id: item.eventId },
      data: { availableAt: new Date(0) },
    });
    const recovered = await store.claim();
    assert.notEqual(first.lease, recovered.lease);
    await store.settle(first.id, first.lease, true, first.attempts);
    assert.equal((await isolated.db.outbox.findUnique({ where: { id: first.id } })).sentAt, null);
    await store.settle(recovered.id, recovered.lease, true, recovered.attempts);
    assert.ok((await isolated.db.outbox.findUnique({ where: { id: first.id } })).sentAt);
  } finally {
    await isolated.close();
  }
});

test('sale, seats, inbox and confirmation roll back together if outbox persistence fails', async () => {
  const id = randomUUID(),
    request = { ...envelope, eventId: randomUUID(), aggregateId: id };
  await booking.db.$executeRawUnsafe(
    `CREATE FUNCTION fail_test_outbox() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''injected outbox failure''; END'`,
  );
  await booking.db.$executeRawUnsafe(
    `CREATE TRIGGER fail_test_outbox BEFORE INSERT ON "Outbox" FOR EACH ROW EXECUTE FUNCTION fail_test_outbox()`,
  );
  try {
    await assert.rejects(new ProvisionSale(booking.db).handle(request), /injected outbox failure/);
    assert.equal(await booking.db.sale.count({ where: { id } }), 0);
    assert.equal(await booking.db.seatInventory.count({ where: { saleId: id } }), 0);
    assert.equal(await booking.db.inbox.count({ where: { eventId: request.eventId } }), 0);
  } finally {
    await booking.db.$executeRawUnsafe('DROP TRIGGER fail_test_outbox ON "Outbox"');
    await booking.db.$executeRawUnsafe('DROP FUNCTION fail_test_outbox()');
  }
});
test('unroutable publications fail; transient consumer errors retry with a delay and bounded attempts', async () => {
  const isolatedNamespace = `eventflow-test-${randomUUID()}`;
  const broker = new Broker({
    url: process.env.AMQP_URL,
    namespace: isolatedNamespace,
    consumer: 'booking',
    routes: saleRoutes,
  });
  let attempts = 0;
  const exhausted = { ...envelope, eventId: randomUUID() };
  try {
    await broker.open(async (event) => {
      if (event.eventId === exhausted.eventId) throw new Error('persistent database outage');
      attempts++;
      if (attempts === 1) throw new Error('temporary database outage');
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
      channel.sendToQueue(`${isolatedNamespace}.booking`, Buffer.from(JSON.stringify(exhausted)), {
        persistent: true,
        headers: { 'x-attempt': 4 },
      });
      await channel.waitForConfirms();
      await eventually(
        () => channel.checkQueue(`${isolatedNamespace}.booking.dlq`),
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
  assert.equal((await booking.db.sale.findUnique({ where: { id: draft.id } })).paused, true);
  const worker = booking.app.get(MessageWorker);
  await worker.stop();
  try {
    assert.equal((await change(false, 1)).status, 200);
    assert.equal((await change(true, 1)).status, 409);
    assert.equal((await change(true, 2)).status, 200);
    const pending = (await events.ok(draft.path, owner.auth)).publication;
    assert.equal(pending.commandVersion, 3);
    assert.equal(pending.acknowledgedVersion, 1);
    // Booking riceve i comandi in ordine inverso, con un doppione.
    const commands = (
      await outbox.find({ 'envelope.eventType': 'SaleAvailabilityRequested.v1' }).toArray()
    )
      .map((row) => row.envelope)
      .sort((a, b) => b.data.commandVersion - a.data.commandVersion);
    const handler = new ChangeAvailability(booking.db);
    for (const event of commands) await handler.handle(event);
    await handler.handle(commands[0]);
    const sale = await booking.db.sale.findUnique({ where: { id: draft.id } });
    assert.equal(sale.commandVersion, 3);
    assert.equal(sale.paused, true);
    await assert.rejects(
      handler.handle({
        ...commands[0],
        eventId: randomUUID(),
        data: { commandVersion: 3, paused: false },
      }),
      /Conflicting command/,
    );
  } finally {
    worker.start();
  }
  await eventually(publication, (value) => value.acknowledgedVersion === 3);
  const confirmed = (await events.ok(draft.path, owner.auth)).publication;
  assert.equal(confirmed.acknowledgedPaused, true);
  assert.equal((await change(false, 3)).status, 200);
  await eventually(publication, (value) => value.acknowledgedVersion === 4);
  assert.equal((await new SaleReader(booking.db).read(draft.id)).state, 'SCHEDULED');
});
test('sales windows use the database clock and start-inclusive/end-exclusive boundaries even after resume', async () => {
  const start = new Date('2035-06-01T10:00:00Z'),
    end = new Date('2035-06-01T12:00:00Z');
  const sale = { salesStartsAt: start, salesEndsAt: end, paused: false };
  assert.equal(salesState(sale, new Date(start.getTime() - 1)), 'SCHEDULED');
  assert.equal(salesState(sale, start), 'OPEN');
  assert.equal(salesState({ ...sale, paused: true }, start), 'PAUSED');
  assert.equal(salesState(sale, new Date(end.getTime() - 1)), 'OPEN');
  assert.equal(salesState(sale, end), 'CLOSED');
  assert.equal(salesState({ ...sale, paused: true }, end), 'CLOSED');
  const id = randomUUID(),
    handler = new ProvisionSale(booking.db);
  await handler.handle({
    ...envelope,
    eventId: randomUUID(),
    aggregateId: id,
    data: {
      ...envelope.data,
      salesStartsAt: '2020-01-01T10:00:00Z',
      salesEndsAt: '2020-01-01T12:00:00Z',
    },
  });
  const reader = new SaleReader(booking.db);
  assert.equal((await reader.read(id)).state, 'CLOSED');
  const availability = new ChangeAvailability(booking.db);
  for (const [commandVersion, paused] of [
    [1, true],
    [2, false],
  ])
    await availability.handle({
      ...envelope,
      eventId: randomUUID(),
      aggregateId: id,
      eventType: 'SaleAvailabilityRequested.v1',
      data: { commandVersion, paused },
    });
  const result = await reader.read(id);
  assert.equal(result.state, 'CLOSED');
  assert.equal(result.paused, false);
  assert.ok(Math.abs(Date.now() - result.serverNow.getTime()) < 5000);
});
