/** Mappa dei posti (UC-EVT-05): quella disegnata in Event arriva identica in Booking. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ProvisionSale } from '../services/booking/dist/provision.js';
import { bookingFixture } from './helpers/booking.mjs';
import { cleanBroker } from './helpers/broker.mjs';
import { configuration, eventsService } from './helpers/events-service.mjs';

const namespace = 'eventflow-test-' + randomUUID();
let events, booking, owner, draft;

/** La configurazione di prova (2 file da 3 posti, uno disattivato) con la piantina disegnata. */
function mapped() {
  const input = configuration();
  input.layout.map = {
    version: 1,
    width: 400,
    height: 300,
    seats: Array.from({ length: 6 }, (_, i) => ({
      seatId: `r${Math.floor(i / 3) + 1}-s${(i % 3) + 1}`,
      x: 80 + (i % 3) * 40,
      y: 140 + Math.floor(i / 3) * 40,
      rotation: 0,
    })),
    features: [
      { id: 'stage', kind: 'stage', label: 'Palco', x: 80, y: 20, width: 200, height: 60 },
    ],
  };
  return input;
}
const configure = (revision, input) =>
  events.request(`${draft.path}/configuration`, owner.auth, 'PUT', {
    revision,
    configuration: input,
  });

before(async () => {
  events = await eventsService();
  booking = await bookingFixture(namespace);
  owner = await events.organizer('Squadra della sala');
  draft = await events.readyDraft(owner);
});
after(async () => {
  await booking?.close();
  await events?.close();
  await cleanBroker(namespace);
});

test('una piantina sbagliata è rifiutata e la revisione non avanza', async () => {
  for (const mutate of [
    ({ map }) => (map.seats[0].seatId = 'r3-s1'),
    ({ map }) => (map.seats[0].x = map.seats[1].x),
    ({ map }) => map.seats.pop(),
    ({ map }) => (map.features[0].y = 140),
  ]) {
    const input = mapped();
    mutate(input.layout);
    const result = await configure(draft.revision, input);
    assert.equal(result.status, 422, `${mutate}: ${JSON.stringify(result.body)}`);
  }
  assert.equal((await events.ok(draft.path, owner.auth)).revision, draft.revision);
});

test('la pubblicazione blocca la piantina, esclude i posti disattivati e si può ripetere', async () => {
  const input = mapped();
  const saved = await configure(draft.revision, input);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(
    (await events.ok(draft.path, owner.auth)).configuration.layout.map,
    input.layout.map,
  );
  assert.equal((await configure(draft.revision, input)).body.code, 'DRAFT_CHANGED');
  await events.ok(`${draft.path}/publication`, owner.auth, 'POST', {
    revision: saved.body.revision,
  });
  const envelope = await events.provisionRequest(draft.id);
  const { snapshotHash } = (await events.data.events.findOne({ _id: draft.id })).publication;
  const provision = booking.app.get(ProvisionSale);
  await provision.handle(envelope);
  const first = await (await fetch(`${booking.origin}/api/v1/sales/${draft.id}`)).json();
  assert.equal(first.seats.length, 5);
  assert.deepEqual(
    first.seatMap.seats.map((seat) => seat.seatId),
    first.seats.map((seat) => seat.seatId),
  );
  assert.deepEqual(first.seatMap.features, input.layout.map.features);
  const sale = () => booking.db.sale.findUnique({ where: { id: draft.id } });
  assert.equal((await sale()).snapshotHash, snapshotHash);
  await provision.handle({ ...envelope, eventId: randomUUID() });
  assert.equal(await booking.db.seatInventory.count({ where: { saleId: draft.id } }), 5);
  const changed = structuredClone(envelope);
  changed.eventId = randomUUID();
  changed.data.seatMap.seats[0].x = 40;
  await provision.handle(changed);
  assert.deepEqual((await sale()).seatMap, first.seatMap);
  assert.equal((await configure(saved.body.revision, input)).body.code, 'SALE_FROZEN');
});
