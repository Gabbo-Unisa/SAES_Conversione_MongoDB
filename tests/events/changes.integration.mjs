/**
 * Modificare un evento pubblicato (UC-EVT-02) e le sue categorie di biglietto (UC-EVT-03), dal lato
 * di Event: la modifica si vede solo quando Reservation la conferma (qui la conferma è simulata).
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { announcedEventSchema, message } from '../../packages/event-contracts/dist/index.js';
import { StaleChanges } from '../../services/events/dist/publication/stale-changes.js';
import { configuration, daysFromNow, eventsService } from '../helpers/events-service.mjs';

let events, owner;
before(async () => {
  events = await eventsService();
  owner = await events.organizer();
});
after(() => events?.close());

const detail = (event) => events.ok(event.path, owner.auth);
const publicView = (event) => events.ok(`/api/v1/events/${event.id}`);
async function configure(event, changes, revision) {
  return events.request(`${event.path}/configuration`, owner.auth, 'PUT', {
    revision: revision ?? (await detail(event)).revision,
    configuration: configuration(changes),
  });
}
const sent = async (event, type) =>
  (
    await events.db
      .collection('outbox')
      .find({ 'envelope.aggregateId': event.id, 'envelope.eventType': type })
      .toArray()
  ).map(({ envelope }) => envelope);
/** Reservation applica la modifica, oppure la rifiuta. */
const applied = (event, changeVersion = 1) =>
  events.messages.handle(
    message('reservations', 'vendita.modificata', event.id, 1, { changeVersion }),
  );
const refusal = {
  code: 'SEATS_IN_USE',
  seatCount: 1,
  seats: [
    {
      seatId: 'r1-s1',
      sectorName: '',
      row: 1,
      number: 1,
      categoryName: 'Prima fila',
      state: 'VENDUTO',
    },
  ],
  categories: [],
};
const refused = (event, changeVersion = 1) =>
  events.messages.handle(
    message('reservations', 'vendita.modifica-rifiutata', event.id, 1, {
      changeVersion,
      ...refusal,
    }),
  );
const moved = {
  venueName: 'Arena del Mare',
  startsAt: '2035-07-02T18:00:00.000Z',
  endsAt: '2035-07-02T21:00:00.000Z',
  categories: [
    { id: 'standard', name: 'Platea', priceMinor: 0, description: 'Ingresso libero' },
    { id: 'front', name: 'Prima fila', priceMinor: 5000, salesEndsAt: '2035-06-01T12:00:00.000Z' },
  ],
};

test('luogo, date e prezzi nuovi valgono per tutti solo dopo la conferma di Reservation', async () => {
  const live = await events.published(owner);
  const response = await configure(live, moved);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.saleChange.state, 'PENDING');
  // Nell'attesa tutti vedono ancora i dati di prima.
  assert.equal(response.body.configuration.venueName, 'Teatro Verdi');
  assert.equal((await publicView(live)).venueName, 'Teatro Verdi');
  const [request] = await sent(live, 'vendita.modifica-richiesta');
  assert.equal(request.data.changeVersion, 1);
  assert.equal(request.data.venueName, 'Arena del Mare');
  assert.equal(request.data.categories[0].priceMinor, 0);

  const announced = (await sent(live, 'evento.modificato')).length;
  await applied(live);
  await applied(live);
  const now = await detail(live);
  assert.equal(now.saleChange.state, 'APPLIED');
  assert.deepEqual(now.configuration, configuration(moved));
  const shown = await publicView(live);
  assert.deepEqual(
    [shown.venueName, shown.startsAt, shown.localDate, shown.minPriceMinor],
    ['Arena del Mare', '2035-07-02T18:00:00.000Z', '2035-07-02', 0],
  );
  // Una volta sola, e Ticket riceve le date nuove: i varchi apriranno in base a quelle.
  const messages = await sent(live, 'evento.modificato');
  assert.equal(messages.length, announced + 1);
  assert.equal(messages.at(-1).data.schedule.startsAt, '2035-07-02T18:00:00.000Z');
  assert.equal(await events.data.pendingLayouts.countDocuments({ _id: live.id }), 0);
});

test('se Reservation rifiuta non cambia nulla, si vede perché e si può riprovare', async () => {
  const live = await events.published(owner);
  await configure(live, moved);
  await refused(live);
  const now = await detail(live);
  assert.deepEqual([now.saleChange.state, now.saleChange.refusal], ['REFUSED', refusal]);
  assert.deepEqual(now.configuration, configuration());
  assert.equal((await publicView(live)).venueName, 'Teatro Verdi');
  assert.equal(await events.data.pendingLayouts.countDocuments({ _id: live.id }), 0);
  // Una risposta vecchia, arrivata tardi, non conta.
  assert.equal((await configure(live, moved)).body.saleChange.version, 2);
  await applied(live, 1);
  assert.equal((await detail(live)).saleChange.state, 'PENDING');
  await applied(live, 2);
  assert.equal((await detail(live)).configuration.venueName, 'Arena del Mare');
});

test('una modifica per volta, e solo sulla versione che il gestore ha visto', async () => {
  const live = await events.published(owner);
  const { revision } = await detail(live);
  const results = await Promise.all([1, 2].map(() => configure(live, moved, revision)));
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await configure(live, moved)).body.code, 'CHANGE_PENDING');
  assert.equal((await configure(live, moved, revision)).body.code, 'DRAFT_CHANGED');
  assert.equal((await sent(live, 'vendita.modifica-richiesta')).length, 1);
});

test('anche il titolo passa da Reservation, la descrizione cambia subito', async () => {
  const live = await events.published(owner);
  const patched = await events.ok(live.path, owner.auth, 'PATCH', {
    title: 'Titolo nuovo',
    description: 'Testo nuovo',
  });
  assert.deepEqual(
    [patched.title, patched.description, patched.saleChange.state],
    ['Concerto d’estate', 'Testo nuovo', 'PENDING'],
  );
  const [request] = await sent(live, 'vendita.modifica-richiesta');
  assert.equal(request.data.title, 'Titolo nuovo');
  assert.equal(request.data.seats.length, 5);
  await applied(live);
  const now = await detail(live);
  assert.equal(now.title, 'Titolo nuovo');
  assert.deepEqual(now.configuration, configuration());
  assert.equal((await publicView(live)).title, 'Titolo nuovo');
});

test('inizio passato e periodi di vendita troppo lunghi sono rifiutati (5a, 5b)', async () => {
  const live = await events.published(owner);
  const past = await configure(live, {
    startsAt: daysFromNow(-1).toISOString(),
    salesStartsAt: daysFromNow(-9).toISOString(),
    salesEndsAt: daysFromNow(-2).toISOString(),
  });
  assert.deepEqual([past.status, past.body.code], [422, 'START_IN_PAST']);
  const late = await configure(live, {
    categories: [
      { id: 'standard', name: 'Platea', priceMinor: 2500 },
      { id: 'front', name: 'Prima fila', priceMinor: 1, salesEndsAt: '2035-06-01T18:30:00.000Z' },
    ],
  });
  assert.equal(late.status, 422);
  assert.match(
    late.body.fieldErrors['configuration.categories.1.salesEndsAt']?.[0] ??
      JSON.stringify(late.body),
    /Prima fila/,
  );
  assert.equal((await sent(live, 'vendita.modifica-richiesta')).length, 0);
});

test('in corso date e luogo sono fissi; concluso è in sola lettura', async () => {
  const live = await events.published(owner);
  await events.reschedule(live.id, daysFromNow(-1), daysFromNow(1));
  const { configuration: current } = await detail(live);
  const save = async (changes) =>
    events.request(`${live.path}/configuration`, owner.auth, 'PUT', {
      revision: (await detail(live)).revision,
      configuration: { ...current, ...changes },
    });
  assert.equal((await save({ city: 'Napoli' })).body.code, 'EVENT_STARTED');
  const prices = current.categories.map((item) => ({ ...item, priceMinor: 100 }));
  assert.equal((await save({ categories: prices })).status, 200);
  await events.reschedule(live.id, daysFromNow(-2), daysFromNow(-1));
  assert.equal((await save({})).body.code, 'EVENT_ENDED');
});

test('se la risposta di Reservation si perde, dopo 15 minuti la domanda si ripete uguale', async () => {
  const live = await events.published(owner);
  assert.equal((await configure(live, moved)).status, 200);
  const changes = events.app.get(StaleChanges);
  const requests = () => sent(live, 'vendita.modifica-richiesta');
  const inMinutes = (minutes) => new Date(Date.now() + minutes * 60_000);
  await changes.sweep(inMinutes(14));
  assert.equal((await requests()).length, 1, 'troppo presto');
  // Due copie del servizio insieme: la domanda parte una volta sola.
  await Promise.all([changes.sweep(inMinutes(16)), changes.sweep(inMinutes(16))]);
  const [first, second, ...others] = await requests();
  assert.equal(others.length, 0);
  assert.deepEqual(second.data, first.data);
  assert.notEqual(second.eventId, first.eventId);
  await changes.sweep(inMinutes(20));
  assert.equal((await requests()).length, 2, 'si aspetta di nuovo');
  await applied(live);
  assert.equal((await detail(live)).configuration.venueName, 'Arena del Mare');
  await changes.sweep(inMinutes(60));
  assert.equal((await requests()).length, 2, 'la risposta è arrivata');
});

/** L'esito degli avvisi come lo pubblica Notification. */
const alertOutcome = (event, changeVersion, outcome, recipients, delivered, organizer = owner) =>
  message('notification', 'avvisi.esito', event.id, changeVersion, {
    eventId: event.id,
    organizerId: organizer.id,
    changeVersion,
    outcome,
    recipients,
    sent: delivered,
  });
const lastUpdate = async (event) =>
  announcedEventSchema.parse((await sent(event, 'evento.modificato')).at(-1).data);

test('data o luogo nuovi: il messaggio porta prima e dopo, e si vede com’è andato l’avviso (3a, 8a)', async () => {
  const live = await events.published(owner);
  assert.equal((await detail(live)).changeAlert, null);
  await configure(live, moved);
  await applied(live);
  const { change } = await lastUpdate(live);
  assert.equal(change.version, 1);
  assert.deepEqual(
    [change.previous.venueName, change.previous.startsAt],
    ['Teatro Verdi', '2035-06-01T18:00:00.000Z'],
  );
  assert.deepEqual(
    [change.current.venueName, change.current.startsAt],
    ['Arena del Mare', '2035-07-02T18:00:00.000Z'],
  );
  const waiting = await detail(live);
  assert.deepEqual(
    [waiting.changeAlert.version, waiting.changeAlert.outcome],
    [1, null],
    'l’avviso è in invio',
  );
  // I dati sull'avviso sono dell'organizzatore: il catalogo non li mostra.
  assert.equal((await publicView(live)).changeAlert, undefined);

  // Un esito di un altro organizzatore non si registra.
  await events.messages.handle(alertOutcome(live, 1, 'FALLITO', 1, 0, await events.organizer()));
  assert.equal((await detail(live)).changeAlert.outcome, null);
  const partial = alertOutcome(live, 1, 'PARZIALE', 3, 2);
  await events.messages.handle(partial);
  await events.messages.handle(partial);
  const told = await detail(live);
  assert.deepEqual(
    [told.changeAlert.outcome, told.changeAlert.recipients, told.changeAlert.sent],
    ['PARZIALE', 3, 2],
  );
  // L'esito non è una modifica dell'evento: chi sta compilando non deve ricaricare.
  assert.equal(told.revision, waiting.revision);
  assert.equal(told.configuration.venueName, 'Arena del Mare', 'la modifica resta salvata');

  // Prezzi e titolo non si avvisano: resta l'esito di prima.
  const prices = moved.categories.map((item) => ({ ...item, priceMinor: 100 }));
  await configure(live, { ...moved, categories: prices });
  await applied(live, 2);
  assert.equal((await lastUpdate(live)).change, undefined);
  assert.equal((await detail(live)).changeAlert.version, 1);

  // Un cambio successivo fa ripartire l'avviso; l'esito vecchio non lo riguarda più.
  await configure(live, { ...moved, categories: prices, city: 'Napoli' });
  await applied(live, 3);
  assert.equal((await lastUpdate(live)).change.version, 3);
  await events.messages.handle(alertOutcome(live, 1, 'FALLITO', 3, 0));
  const next = await detail(live);
  assert.deepEqual([next.changeAlert.version, next.changeAlert.outcome], [3, null]);
});
