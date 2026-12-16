/**
 * Modificare un evento già in vendita (UC-EVT-02, UC-EVT-03) dal lato di Reservation, e la nuova
 * conferma del cliente quando cambiano data, luogo o prezzo (UC-ACQ-01, 5d e UC-ACQ-03, 4b).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { SaleMessages } from '../../services/reservations/dist/sales/messages.js';
import { reservationsService, saleChange, seenEvent } from '../helpers/reservations-service.mjs';

const HOUR = 3_600_000;
const categories = [
  { id: 'front', name: 'Prima fila', priceMinor: 4000 },
  { id: 'standard', name: 'Platea', priceMinor: 2500 },
];
const inHours = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
let service;
before(async () => {
  service = await reservationsService();
});
after(() => service?.close());

/** Vendita di 8 posti: r1-s1…4 in prima fila, r1-s5…8 in platea. */
const sale = (options = {}) => service.sale({ categories, ...options });
const seatIds = async (eventId) =>
  (await service.data.seats.find({ eventId }).sort({ number: 1 }).toArray()).map((s) => s.seatId);

test('il prezzo nuovo vale solo per le prenotazioni successive, e il cliente lo riconferma', async () => {
  const { id, snapshot } = await sale();
  const early = await service.buyer();
  const { body: before } = await service.reserve(early, id, ['r1-s1']);
  const dearer = [{ ...categories[0], priceMinor: 4500 }, categories[1]];
  const answer = await service.change(id, { ...snapshot, categories: dearer });
  assert.deepEqual([answer.eventType, answer.data], ['vendita.modificata', { changeVersion: 1 }]);
  const kept = await service.request(`/api/v1/reservations/${before.id}`, early);
  assert.deepEqual([kept.body.totalMinor, kept.body.items[0].priceMinor], [4000, 4000]);

  // Un altro cliente ha ancora la pagina vecchia aperta: nessuna prenotazione, vede il nuovo totale.
  const late = await service.buyer();
  const stale = await service.reserve(late, id, ['r1-s2'], undefined, undefined, {
    totalMinor: 4000,
  });
  assert.deepEqual([stale.status, stale.body.code], [409, 'PRICE_CHANGED']);
  assert.equal(await service.countSeats(id, 'RISERVATO'), 1);
  const confirmed = await service.reserve(late, id, ['r1-s2']);
  assert.deepEqual([confirmed.status, confirmed.body.totalMinor], [201, 4500]);
});

test('data o luogo cambiati: si prenota e si paga solo confermando quelli nuovi', async () => {
  const { id, snapshot } = await sale();
  const subject = `cliente-${randomUUID()}`;
  const token = await service.buyer(subject);
  const seen = seenEvent(snapshot);
  const { body: reservation } = await service.reserve(token, id, ['r1-s1']);
  assert.deepEqual(reservation.event, { ...seen, timeZone: 'Europe/Rome' });
  const moved = {
    ...snapshot,
    title: 'Concerto spostato',
    venueName: 'Arena di prova',
    startsAt: new Date(Date.parse(snapshot.startsAt) + HOUR).toISOString(),
  };
  assert.equal((await service.change(id, moved)).eventType, 'vendita.modificata');

  // Chi sta ancora prenotando (UC-ACQ-01, 5d).
  const other = await service.buyer();
  const stale = await service.reserve(other, id, ['r1-s2'], undefined, undefined, { event: seen });
  assert.deepEqual([stale.status, stale.body.code], [409, 'EVENT_CHANGED']);
  assert.equal(await service.countSeats(id, 'RISERVATO'), 1);

  // Chi ha già prenotato vede prima e dopo.
  const shown = (await service.request(`/api/v1/reservations/${reservation.id}`, token)).body;
  assert.equal(shown.title, 'Concerto spostato');
  assert.equal(shown.event.venueName, 'Arena di prova');
  assert.equal(shown.confirmed.venueName, 'Teatro di prova');

  // Con i dati vecchi il pagamento non parte e la prenotazione resta com'era (UC-ACQ-03, 4b).
  const refused = await service.pay(reservation.id, subject, undefined, seen);
  assert.deepEqual([refused.status, refused.body.code], [409, 'EVENT_CHANGED']);
  const stored = await service.stored(reservation.id);
  assert.deepEqual([stored.state, stored.payment], ['ATTIVA', null]);
  assert.equal(stored.expiresAt.toISOString(), reservation.expiresAt);
  assert.equal(
    (await service.pay(reservation.id, subject, undefined, seenEvent(moved))).status,
    200,
  );
});

test('i posti liberi si tolgono, si aggiungono e cambiano categoria', async () => {
  const { id, snapshot } = await sale();
  await service.reserve(await service.buyer(), id, ['r1-s1']);
  const seats = [
    // r1-s8 sparisce, r1-s5 passa in prima fila, r1-s9 è nuovo.
    ...snapshot.seats.slice(0, 7).map((s) => (s.number === 5 ? { ...s, categoryId: 'front' } : s)),
    { seatId: 'r1-s9', row: 1, number: 9, categoryId: 'standard' },
  ];
  assert.equal((await service.change(id, { ...snapshot, seats })).eventType, 'vendita.modificata');
  assert.deepEqual(
    await seatIds(id),
    [1, 2, 3, 4, 5, 6, 7, 9].map((number) => `r1-s${number}`),
  );
  const made = await service.reserve(await service.buyer(), id, ['r1-s5', 'r1-s9']);
  assert.equal(made.body.totalMinor, 6500);
  assert.equal((await service.seat(id, 'r1-s1')).state, 'RISERVATO');
});

test('un posto riservato o venduto non si tocca: rifiuto con l’elenco, e non cambia nulla', async () => {
  const { id, snapshot } = await sale();
  const subject = `cliente-${randomUUID()}`;
  const sold = (await service.reserve(await service.buyer(subject), id, ['r1-s1'])).body;
  const { orderId } = await service.pay(sold.id, subject);
  await service.settle(sold.id, orderId, 'ACCETTATO');
  await service.reserve(await service.buyer(), id, ['r1-s2']);
  const before = await service.data.sales.findOne({ _id: id });

  // Via tutta la prima fila, insieme a un titolo nuovo.
  const answer = await service.change(id, {
    ...snapshot,
    title: 'Non deve comparire',
    categories: [categories[1]],
    seats: snapshot.seats.map((seat) => ({ ...seat, categoryId: 'standard' })),
  });
  assert.equal(answer.eventType, 'vendita.modifica-rifiutata');
  assert.deepEqual(answer.data, {
    changeVersion: 1,
    code: 'SEATS_IN_USE',
    seatCount: 2,
    seats: [
      ['r1-s1', 1, 'VENDUTO'],
      ['r1-s2', 2, 'RISERVATO'],
    ].map(([seatId, number, state]) => ({
      seatId,
      sectorName: '',
      row: 1,
      number,
      categoryName: 'Prima fila',
      state,
    })),
    categories: ['Prima fila'],
  });
  const { refusedChange, ...untouched } = await service.data.sales.findOne({ _id: id });
  assert.deepEqual(untouched, before);
  assert.equal(refusedChange.version, 1);
  assert.equal(await service.data.seats.countDocuments({ eventId: id, categoryId: 'front' }), 4);

  // Cambiare il prezzo o chiudere le vendite di quella categoria invece si può.
  const closed = [
    { ...categories[0], priceMinor: 100, salesEndsAt: new Date(Date.now() - 1000).toISOString() },
    categories[1],
  ];
  const allowed = await service.change(id, { ...snapshot, categories: closed }, 2);
  assert.equal(allowed.eventType, 'vendita.modificata');
});

test('una prenotazione già scaduta non blocca la modifica: i suoi posti tornano liberi', async () => {
  const { id, snapshot } = await sale();
  const { body } = await service.reserve(await service.buyer(), id, ['r1-s8']);
  await service.expireAt(body.id);
  const seats = snapshot.seats.slice(0, 7);
  assert.equal((await service.change(id, { ...snapshot, seats })).eventType, 'vendita.modificata');
  assert.equal((await service.stored(body.id)).state, 'SCADUTA');
  assert.equal(await service.seat(id, 'r1-s8'), null);
});

test('ogni categoria ha il suo periodo di vendita, dentro quello dell’evento', async () => {
  const { id, snapshot } = await sale({
    categories: [
      { ...categories[0], salesStartsAt: inHours(1), description: 'Le poltrone davanti' },
      { ...categories[1], salesEndsAt: new Date(Date.now() + 120_000).toISOString() },
    ],
  });
  const shown = (await service.request(`/api/v1/sales/${id}`)).body;
  assert.deepEqual(
    shown.categories.map(({ name, state, description }) => [name, state, description]),
    [
      ['Prima fila', 'SCHEDULED', 'Le poltrone davanti'],
      ['Platea', 'OPEN', null],
    ],
  );
  const token = await service.buyer();
  const early = await service.reserve(token, id, ['r1-s1', 'r1-s5']);
  assert.deepEqual([early.status, early.body.code], [409, 'CATEGORY_NOT_ON_SALE']);
  assert.match(early.body.message, /Prima fila/);
  assert.ok(!early.body.message.includes('Platea'));
  // La prenotazione non dura oltre la chiusura della sua categoria.
  const made = await service.reserve(token, id, ['r1-s5']);
  assert.equal(made.body.expiresAt, snapshot.categories[1].salesEndsAt);

  const outside = [{ ...categories[0], salesEndsAt: snapshot.startsAt }, categories[1]];
  const refused = await service.change(id, { ...snapshot, categories: outside });
  assert.deepEqual(
    [refused.eventType, refused.data.code],
    ['vendita.modifica-rifiutata', 'INVALID_SNAPSHOT'],
  );
});

test('lo stesso messaggio due volte vale una volta; una modifica superata è respinta', async () => {
  const { id, snapshot } = await sale();
  const messages = service.app.get(SaleMessages);
  const request = saleChange(id, { ...snapshot, title: 'Titolo nuovo' });
  await messages.handle(request);
  await messages.handle(request);
  assert.equal((await service.messages(id, 'vendita.modificata')).length, 1);
  assert.equal((await service.change(id, snapshot, 2)).eventType, 'vendita.modificata');
  await assert.rejects(messages.handle(saleChange(id, snapshot, 1)), /superata/);
  await assert.rejects(
    messages.handle(saleChange(id, { ...snapshot, organizationId: randomUUID() }, 3)),
  );
  assert.equal((await service.data.sales.findOne({ _id: id })).title, snapshot.title);
});

test('se Event ripete la domanda riceve la stessa risposta, anche se i posti sono cambiati', async () => {
  const { id, snapshot } = await sale();
  const { body } = await service.reserve(await service.buyer(), id, ['r1-s8']);
  const fewer = { ...snapshot, seats: snapshot.seats.slice(0, 7) };
  const first = await service.change(id, fewer);
  assert.equal(first.eventType, 'vendita.modifica-rifiutata');
  // Il posto torna libero, ma quella modifica è già stata rifiutata.
  await service.expireAt(body.id);
  const again = await service.change(id, fewer);
  assert.deepEqual([again.eventType, again.data], [first.eventType, first.data]);
  assert.equal(await service.data.seats.countDocuments({ eventId: id }), 8);

  assert.equal((await service.change(id, fewer, 2)).eventType, 'vendita.modificata');
  const repeated = await service.change(id, fewer, 2);
  assert.deepEqual(
    [repeated.eventType, repeated.data],
    ['vendita.modificata', { changeVersion: 2 }],
  );
});

test('una modifica elaborata a evento iniziato non sposta più l’evento', async () => {
  const { id, snapshot } = await sale();
  const at = (minutes) => new Date(Date.now() + minutes * 60_000);
  const started = { startsAt: at(-1), endsAt: at(60), salesStartsAt: at(-60), salesEndsAt: at(-2) };
  await service.data.sales.updateOne({ _id: id }, { $set: started });
  const dates = Object.fromEntries(
    Object.entries(started).map(([field, value]) => [field, value.toISOString()]),
  );
  const later = { ...snapshot, startsAt: inHours(24), endsAt: inHours(26) };
  const refused = await service.change(id, later);
  assert.deepEqual(
    [refused.eventType, refused.data.code],
    ['vendita.modifica-rifiutata', 'EVENT_STARTED'],
  );
  // I prezzi invece si possono ancora cambiare.
  const cheaper = categories.map((category) => ({ ...category, priceMinor: 100 }));
  const prices = await service.change(id, { ...snapshot, ...dates, categories: cheaper }, 2);
  assert.equal(prices.eventType, 'vendita.modificata');

  const other = await sale();
  const past = await service.change(other.id, { ...other.snapshot, ...dates });
  assert.equal(past.data.code, 'EVENT_STARTED');
});

test('dopo un pagamento rifiutato non si riconferma quello che si era già confermato', async () => {
  const { id, snapshot } = await sale();
  const subject = `cliente-${randomUUID()}`;
  const token = await service.buyer(subject);
  const { body } = await service.reserve(token, id, ['r1-s1']);
  const moved = { ...snapshot, venueName: 'Arena di prova' };
  await service.change(id, moved);
  const { orderId } = await service.pay(body.id, subject, undefined, seenEvent(moved));
  await service.settle(body.id, orderId, 'RIFIUTATO');
  const shown = (await service.request(`/api/v1/reservations/${body.id}`, token)).body;
  assert.equal(shown.state, 'ATTIVA');
  assert.deepEqual(shown.confirmed, shown.event);
});

test('il gestore vede quanti biglietti ha venduto e riservato, solo per i suoi eventi', async () => {
  const { id, organizerId } = await sale();
  const subject = `cliente-${randomUUID()}`;
  const sold = (await service.reserve(await service.buyer(subject), id, ['r1-s1'])).body;
  const { orderId } = await service.pay(sold.id, subject);
  await service.settle(sold.id, orderId, 'ACCETTATO');
  await service.reserve(await service.buyer(), id, ['r1-s2', 'r1-s5']);
  const late = (await service.reserve(await service.buyer(), id, ['r1-s6'])).body;
  await service.expireAt(late.id);
  const path = `/api/v1/organizations/${organizerId}/events/${id}/ticket-categories`;
  const manager = (organizer_id, roles = ['organizer']) =>
    service.buyer('gestore', { roles, organizer_id });
  const { status, body } = await service.request(path, await manager(organizerId));
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual(body.categories, [
    { id: 'front', name: 'Prima fila', total: 4, sold: 1, reserved: 1 },
    { id: 'standard', name: 'Platea', total: 4, sold: 0, reserved: 1 },
  ]);
  assert.equal((await service.request(path, await manager(randomUUID()))).status, 404);
  assert.equal((await service.request(path, await manager(organizerId, ['staff']))).status, 403);
  assert.equal((await service.request(path, await service.buyer())).status, 403);
  assert.equal((await service.request(path)).status, 401);
});
