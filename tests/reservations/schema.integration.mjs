/**
 * Le regole controllate da MongoDB stesso, anche se il codice sbagliasse: una sola prenotazione
 * viva per cliente ed evento, stati coerenti, importo massimo.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  MAX_ORDER_TOTAL_MINOR,
  MAX_SEAT_PRICE_MINOR,
} from '../../packages/event-contracts/dist/index.js';
import { reservationsService } from '../helpers/reservations-service.mjs';

const INVALID = 121;
const DUPLICATE = 11000;
let service;
before(async () => {
  service = await reservationsService();
});
after(() => service?.close());

const item = (number, priceMinor = 2500) => ({
  seatId: `r1-s${number}`,
  row: 1,
  number,
  sectorName: '',
  categoryId: 'standard',
  categoryName: 'Platea',
  priceMinor,
});
function reservation(changes = {}) {
  const createdAt = new Date();
  return {
    _id: randomUUID(),
    eventId: randomUUID(),
    organizerId: randomUUID(),
    title: 'Concerto',
    buyerSubject: 'cliente',
    requestKey: randomUUID(),
    requestHash: 'a'.repeat(64),
    state: 'ATTIVA',
    items: [item(1), item(2)],
    currency: 'EUR',
    totalMinor: 5000,
    createdAt,
    expiresAt: new Date(+createdAt + 600_000),
    payment: null,
    closedAt: null,
    version: 1,
    ...changes,
  };
}
const insert = (changes) => service.data.reservations.insertOne(reservation(changes));
const payment = () => ({
  orderId: randomUUID(),
  startedAt: new Date(),
  deadline: new Date(Date.now() + 120_000),
});

test('una sola prenotazione Attiva o In pagamento per cliente ed evento', async () => {
  const eventId = randomUUID();
  await insert({ eventId });
  await assert.rejects(insert({ eventId }), { code: DUPLICATE });
  await assert.rejects(insert({ eventId, state: 'IN_PAGAMENTO', payment: payment() }), {
    code: DUPLICATE,
  });
  await insert({ eventId, buyerSubject: 'un-altro' });
  for (const state of ['SCADUTA', 'ANNULLATA'])
    await insert({ eventId, state, closedAt: new Date() });
});

test('stato, pagamento e importo devono essere coerenti', async () => {
  for (const changes of [
    { state: 'PRENOTATA' },
    { state: 'IN_PAGAMENTO' },
    { state: 'CONVERTITA', closedAt: new Date() },
    { state: 'SCADUTA' },
    { payment: payment() },
    { closedAt: new Date() },
    { totalMinor: 4999 },
    { items: [] },
    { expiresAt: new Date(0) },
    { contatto: 'non previsto' },
  ])
    await assert.rejects(insert(changes), { code: INVALID }, JSON.stringify(changes));
});

test('l’importo massimo vale al centesimo', async () => {
  const items = [1, 2, 3, 4].map((number) => item(number, MAX_SEAT_PRICE_MINOR));
  await insert({ items, totalMinor: MAX_ORDER_TOTAL_MINOR });
  await assert.rejects(
    insert({ items: [...items, item(5, 1)], totalMinor: MAX_ORDER_TOTAL_MINOR + 1 }),
    { code: INVALID },
  );
});

test('un posto è Libero oppure di una prenotazione, mai a metà', async () => {
  const { id: eventId } = await service.sale();
  const change = ($set) => service.data.seats.updateOne({ _id: `${eventId}:r1-s1` }, { $set });
  await assert.rejects(change({ state: 'RISERVATO' }), { code: INVALID });
  await assert.rejects(change({ reservationId: randomUUID() }), { code: INVALID });
  await assert.rejects(change({ state: 'OCCUPATO' }), { code: INVALID });
  await change({ state: 'VENDUTO', reservationId: randomUUID() });
  await assert.rejects(change({ state: 'LIBERO' }), { code: INVALID });
});
