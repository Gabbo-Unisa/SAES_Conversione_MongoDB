/** Prenotare biglietti (UC-ACQ-01) e scegliere i posti sulla mappa (UC-ACQ-02). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { message } from '../../packages/event-contracts/dist/index.js';
import { SaleMessages } from '../../services/reservations/dist/sales/messages.js';
import { nearbySeats } from '../../services/reservations/dist/reservations/choice.js';
import { reservationsService } from '../helpers/reservations-service.mjs';

const MINUTE = 60_000;
let service;
before(async () => {
  service = await reservationsService();
});
after(() => service?.close());

test('la prenotazione è Attiva per 10 minuti, con posti e prezzi fissati dal sistema', async () => {
  const sale = await service.sale({
    seats: 4,
    categories: [
      { id: 'front', name: 'Prima fila', priceMinor: 4001 },
      { id: 'standard', name: 'Platea', priceMinor: 2500 },
    ],
  });
  const token = await service.buyer('prezzi');
  const key = randomUUID();
  const made = await service.reserve(token, sale.id, ['r1-s3', 'r1-s1'], key);
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.state, 'ATTIVA');
  assert.equal(made.body.payment, null);
  assert.equal(made.body.totalMinor, 6501);
  assert.deepEqual(
    made.body.items.map((item) => [item.seatId, item.categoryName, item.priceMinor]),
    [
      ['r1-s1', 'Prima fila', 4001],
      ['r1-s3', 'Platea', 2500],
    ],
  );
  assert.equal(+new Date(made.body.expiresAt) - +new Date(made.body.createdAt), 10 * MINUTE);
  // Stessa chiave: torna la prenotazione già fatta. Chiave riusata per altro: rifiutata.
  assert.equal(
    (await service.reserve(token, sale.id, ['r1-s1', 'r1-s3'], key)).body.id,
    made.body.id,
  );
  assert.equal(
    (await service.reserve(token, sale.id, ['r1-s2'], key)).body.code,
    'IDEMPOTENCY_CONFLICT',
  );
  assert.equal((await service.reserve(token, sale.id, ['r1-s2'])).body.code, 'ACTIVE_RESERVATION');
  const read = await service.request(`/api/v1/reservations/${made.body.id}`, token);
  assert.equal(read.body.id, made.body.id);
  assert.equal(read.headers.get('cache-control'), 'no-store');
});

test('ognuno vede solo le proprie prenotazioni', async () => {
  const sale = await service.sale();
  const owner = await service.buyer('proprietario');
  const other = await service.buyer('curioso');
  const { body } = await service.reserve(owner, sale.id, ['r1-s1']);
  for (const [path, method] of [
    [`/api/v1/reservations/${body.id}`, 'GET'],
    [`/api/v1/reservations/${body.id}/cancel`, 'POST'],
  ])
    assert.equal((await service.request(path, other, method)).status, 404);
  const list = (token, query = '') => service.request(`/api/v1/reservations${query}`, token);
  assert.deepEqual(
    (await list(owner, `?eventId=${sale.id}`)).body.items.map((r) => r.id),
    [body.id],
  );
  assert.deepEqual((await list(owner, `?eventId=${randomUUID()}`)).body.items, []);
  assert.deepEqual((await list(other)).body.items, []);
});

test('il limite di biglietti è un parametro: di base 4, contando tutte le categorie', async () => {
  const categories = [
    { id: 'front', name: 'Prima fila', priceMinor: 4000 },
    { id: 'standard', name: 'Platea', priceMinor: 2500 },
  ];
  const sale = await service.sale({ seats: 12, categories });
  const token = await service.buyer('limite');
  for (const choice of [
    ['r1-s1', 'r1-s2', 'r1-s3', 'r1-s4', 'r1-s5'],
    {
      tickets: [
        { categoryId: 'front', quantity: 3 },
        { categoryId: 'standard', quantity: 2 },
      ],
    },
  ]) {
    const refused = await service.reserve(token, sale.id, choice);
    assert.equal(refused.status, 422);
    assert.equal(refused.body.code, 'TOO_MANY_TICKETS');
    assert.match(refused.body.message, /\b4\b/);
  }
  assert.equal(await service.countSeats(sale.id, 'LIBERO'), 12);
  const made = await service.reserve(token, sale.id, {
    tickets: [
      { categoryId: 'front', quantity: 1 },
      { categoryId: 'standard', quantity: 3 },
    ],
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(made.body.items.length, 4);
  assert.equal(made.body.totalMinor, 11_500);

  const strict = await reservationsService({
    identity: service.identity,
    database: service.fixture,
    MAX_TICKETS_PER_RESERVATION: '2',
    RESERVATION_MINUTES: '3',
  });
  try {
    const other = await service.buyer('limite-2');
    const path = [undefined, strict.origin];
    assert.equal(
      (await service.reserve(other, sale.id, ['r1-s5', 'r1-s6', 'r1-s7'], ...path)).body.code,
      'TOO_MANY_TICKETS',
    );
    const short = await service.reserve(
      other,
      sale.id,
      { tickets: [{ categoryId: 'front', quantity: 2 }] },
      ...path,
    );
    assert.equal(+new Date(short.body.expiresAt) - +new Date(short.body.createdAt), 3 * MINUTE);
    const shown = (await strict.request(`/api/v1/sales/${sale.id}`)).body;
    assert.deepEqual([shown.maxTickets, shown.reservationMinutes], [2, 3]);
  } finally {
    await strict.close();
  }
});

test('con le quantità il sistema sceglie posti vicini, o dice quanti ne restano', async () => {
  const sale = await service.sale({ seats: 20 });
  const made = await service.reserve(await service.buyer(), sale.id, {
    tickets: [{ categoryId: 'standard', quantity: 4 }],
  });
  const numbers = made.body.items.map((item) => item.number);
  assert.deepEqual(
    numbers,
    [0, 1, 2, 3].map((step) => numbers[0] + step),
  );
  const small = await service.sale({ seats: 3 });
  const refused = await service.reserve(await service.buyer(), small.id, {
    tickets: [{ categoryId: 'standard', quantity: 4 }],
  });
  assert.deepEqual([refused.status, refused.body.code], [409, 'TICKETS_UNAVAILABLE']);
  assert.match(refused.body.message, /Platea/);
  assert.match(refused.body.message, /\b3\b/);
  assert.equal(await service.countSeats(small.id, 'LIBERO'), 3);
});

test('due settori con lo stesso nome non si confondono quando si cercano posti vicini', () => {
  const free = [1, 2, 3].flatMap((number) =>
    ['A', 'B'].map((sector) => ({ seatId: `${sector}-r1-s${number}`, row: 1, number })),
  );
  for (let i = 0; i < 50; i++) {
    const [first, second] = nearbySeats(free, 2);
    assert.equal(first.seatId[0], second.seatId[0]);
    assert.equal(second.number, first.number + 1);
  }
});

test('non si dice «esauriti» se i posti sono solo di una prenotazione già scaduta', async () => {
  const sale = await service.sale({
    seats: 104,
    categories: [
      { id: 'back', name: 'Platea', priceMinor: 2500 },
      { id: 'front', name: 'Prima fila', priceMinor: 4000 },
    ],
  });
  // Tante prenotazioni scadute di un'altra categoria, poi quella che tiene i posti richiesti.
  const take = async (categoryId, quantity) =>
    assert.equal(
      (
        await service.reserve(await service.buyer(), sale.id, {
          tickets: [{ categoryId, quantity }],
        })
      ).status,
      201,
    );
  for (let i = 0; i < 52; i++) await take('back', 1);
  for (let i = 0; i < 13; i++) await take('front', 4);
  await service.data.reservations.updateMany(
    { eventId: sale.id },
    { $set: { expiresAt: new Date(Date.now() - 1), createdAt: new Date(Date.now() - 600_000) } },
  );
  await take('front', 1);
});

test('tutto o niente: se un posto manca non si riserva nessuno degli altri', async () => {
  const sale = await service.sale();
  await service.reserve(await service.buyer(), sale.id, ['r1-s2']);
  const refused = await service.reserve(await service.buyer(), sale.id, [
    'r1-s1',
    'r1-s2',
    'r1-s3',
  ]);
  assert.deepEqual([refused.status, refused.body.code], [409, 'SEATS_UNAVAILABLE']);
  assert.deepEqual(refused.body.fieldErrors.seatIds, ['r1-s2']);
  assert.equal(await service.countSeats(sale.id, 'LIBERO'), 7);
});

test('richieste non valide, senza accesso o senza il ruolo giusto non toccano i posti', async () => {
  const sale = await service.sale();
  const token = await service.buyer('valida');
  for (const bad of [
    undefined,
    await service.buyer('x', { aud: 'eventflow-events' }),
    await service.buyer('x', { azp: 'eventflow-ticket-delivery' }),
  ])
    assert.equal((await service.reserve(bad, sale.id, ['r1-s1'])).status, 401);
  for (const roles of [[], ['organizer'], ['staff'], ['admin']])
    assert.equal(
      (await service.reserve(await service.buyer('x', { roles }), sale.id, ['r1-s1'])).status,
      403,
    );
  for (const choice of [
    [],
    ['r1-s1', 'r1-s1'],
    ['r9-s9'],
    {},
    { seatIds: ['r1-s1'], tickets: [{ categoryId: 'standard', quantity: 1 }] },
    { tickets: [{ categoryId: 'sconosciuta', quantity: 1 }] },
    { tickets: [{ categoryId: 'standard', quantity: 0 }] },
    { seatIds: ['r1-s1'], totalMinor: 1 },
  ])
    assert.equal(
      (await service.reserve(token, sale.id, choice)).status,
      422,
      JSON.stringify(choice),
    );
  assert.equal((await service.reserve(token, randomUUID(), ['r1-s1'])).status, 404);
  const body = { eventId: sale.id, seatIds: ['r1-s1'] };
  assert.equal((await service.request('/api/v1/reservations', token, 'POST', body)).status, 422);
  assert.equal(await service.countSeats(sale.id, 'LIBERO'), 8);
});

test('si prenota solo a vendite aperte; una sospensione non tocca le prenotazioni già fatte', async () => {
  const soon = new Date(Date.now() + MINUTE).toISOString();
  const future = await service.sale({ salesStartsAt: soon });
  assert.equal(
    (await service.reserve(await service.buyer(), future.id, ['r1-s1'])).body.code,
    'SALES_NOT_OPEN',
  );
  const sale = await service.sale();
  const token = await service.buyer('sospesa');
  const made = await service.reserve(token, sale.id, ['r1-s1']);
  await service.app.get(SaleMessages).handle(
    message('events', 'SaleAvailabilityRequested.v1', sale.id, 1, {
      commandVersion: 1,
      paused: true,
    }),
  );
  assert.equal(
    (await service.reserve(await service.buyer(), sale.id, ['r1-s2'])).body.code,
    'SALES_NOT_OPEN',
  );
  assert.equal(
    (await service.request(`/api/v1/reservations/${made.body.id}`, token)).body.state,
    'ATTIVA',
  );
  assert.equal((await service.request(`/api/v1/sales/${sale.id}`)).body.state, 'PAUSED');
});
