/** UC-EVT-01, UC-EVT-02, UC-EVT-03: creazione e modifica degli eventi, con posti e prezzi. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { materializeSeats } from '../../services/events/dist/events/configuration.js';
import { configuration, daysFromNow, eventsService } from '../helpers/events-service.mjs';

let events, owner;
before(async () => {
  events = await eventsService();
  owner = await events.organizer();
});
after(() => events?.close());

async function draft(fields = {}) {
  const event = await events.ok(owner.path, owner.auth, 'POST', { title: 'Concerto', ...fields });
  const path = `${owner.path}/${event.id}`;
  return {
    ...event,
    path,
    configure: (revision, config) =>
      events.request(`${path}/configuration`, owner.auth, 'PUT', {
        revision,
        configuration: config,
      }),
    patch: (body) => events.request(path, owner.auth, 'PATCH', body),
  };
}

test('una bozza si salva anche incompleta e si completa dopo', async () => {
  const event = await draft();
  assert.equal(event.state, 'BOZZA');
  assert.equal(event.description, '');
  assert.equal(event.category, null);
  assert.equal(event.configuration, null);
  const category = await events.category();
  const updated = await event.patch({
    title: 'Concerto di Natale',
    description: 'Coro e orchestra.',
    categoryId: category.id,
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.revision, 1);
  assert.deepEqual(updated.body.category, { id: category.id, name: category.name, active: true });
  // Senza categoryId la categoria resta; con null si toglie.
  assert.equal((await event.patch({ title: 'Concerto' })).body.categoryId, category.id);
  assert.equal((await event.patch({ title: 'Concerto', categoryId: null })).body.category, null);
  assert.equal((await event.patch({ title: 'C' })).status, 422);
  const { events: list } = await events.ok(owner.path, owner.auth);
  assert.ok(list.some((item) => item.id === event.id));
});

test('luogo, date in UTC, prezzi e posti tornano come sono stati salvati', async () => {
  const event = await draft();
  const input = configuration();
  const saved = await event.configure(0, input);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.revision, 1);
  assert.deepEqual(saved.body.configuration, input);
  assert.deepEqual((await events.ok(event.path, owner.auth)).configuration, input);
  // Nell'elenco non ci sono i posti: una mappa può averne 20.000.
  const { events: list } = await events.ok(owner.path, owner.auth);
  const { layout, ...rest } = input;
  assert.ok(layout);
  assert.deepEqual(list.find((item) => item.id === event.id).configuration, rest);
  const seats = materializeSeats(input);
  assert.deepEqual(
    seats.map((seat) => [seat.seatId, seat.categoryId]),
    [
      ['r1-s1', 'front'],
      ['r1-s2', 'standard'],
      ['r1-s3', 'standard'],
      ['r2-s1', 'standard'],
      ['r2-s2', 'standard'],
    ],
  );
});

test('i luoghi già usati si possono riusare, senza doppioni e solo i propri (flusso 3b)', async () => {
  const mine = await events.organizer();
  const venues = (who) => events.ok(`/api/v1/organizations/${mine.id}/venues`, who);
  assert.deepEqual((await venues(mine.auth)).venues, []);
  for (const venueName of ['Teatro Verdi', 'Teatro Verdi', 'Arena del mare'])
    await events.readyDraft(mine, { config: { venueName } });
  const listed = (await venues(mine.auth)).venues;
  assert.deepEqual(
    listed.map((venue) => venue.name),
    ['Arena del mare', 'Teatro Verdi'],
  );
  // Da ogni luogo si risale all'ultimo evento fatto lì: serve a copiarne la mappa dei posti.
  for (const venue of listed) {
    const source = await events.ok(
      `/api/v1/organizations/${mine.id}/events/${venue.sourceEventId}`,
      mine.auth,
    );
    assert.equal(source.configuration.venueName, venue.name);
  }
});

/** Un settore curvo attorno al palco: due file, la seconda più lunga della prima. */
function curvedConfiguration() {
  const shape = {
    kind: 'arc',
    cx: 400,
    cy: 40,
    radius: 300,
    start: 60,
    end: 120,
    rowSpacing: 40,
    seatSpacing: 36,
  };
  const rowSeats = [2, 3];
  const seats = rowSeats.flatMap((count, i) => {
    const r = shape.radius + i * shape.rowSpacing;
    const step = (shape.seatSpacing / r) * (180 / Math.PI);
    return Array.from({ length: count }, (_, n) => {
      const angle = 90 + ((count - 1) / 2 - n) * step;
      const round = (value) => Math.round(value * 100) / 100;
      return {
        seatId: `A-r${i + 1}-s${n + 1}`,
        x: round(shape.cx + r * Math.cos((angle * Math.PI) / 180)),
        y: round(shape.cy + r * Math.sin((angle * Math.PI) / 180)),
        rotation: round(angle - 90),
      };
    });
  });
  const input = configuration();
  input.layout = {
    rows: 5,
    columns: 10,
    defaultCategoryId: 'standard',
    overrides: [{ sectorId: 'A', row: 2, number: 3, categoryId: 'front', disabled: false }],
    map: {
      version: 1,
      width: 800,
      height: 500,
      sectors: [{ id: 'A', label: '100', rows: 2, columns: 3, rowSeats, shape }],
      seats,
      features: [
        {
          id: 'stage',
          kind: 'stage',
          label: 'Palco',
          x: 250,
          y: 40,
          width: 300,
          height: 120,
          shape: 'curved',
        },
      ],
    },
  };
  return input;
}
test('i settori curvi hanno file di lunghezza diversa e ogni posto esiste una volta sola', async () => {
  const event = await draft();
  const input = curvedConfiguration();
  const saved = await event.configure(0, input);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(saved.body.configuration, input);
  const seats = materializeSeats(input);
  assert.deepEqual(
    seats.map((seat) => seat.seatId),
    ['A-r1-s1', 'A-r1-s2', 'A-r2-s1', 'A-r2-s2', 'A-r2-s3'],
  );
  assert.equal(seats.at(-1).categoryId, 'front');
  assert.equal(seats[0].sectorName, '100');
  const front = { categoryId: 'front', disabled: false };
  for (const change of [
    // Posto 3 della prima fila: la fila ne ha solo 2.
    (c) => c.layout.overrides.push({ sectorId: 'A', row: 1, number: 3, ...front }),
    (c) => (c.layout.map.sectors[0].rowSeats = [3, 3]),
    (c) => (c.layout.map.sectors[0].shape.end = 50),
    (c) => (c.layout.map.seats[0].y -= 200),
  ]) {
    const invalid = curvedConfiguration();
    change(invalid);
    const result = await event.configure(saved.body.revision, invalid);
    assert.equal(result.status, 422, JSON.stringify(result.body));
  }
});

test('date, prezzi e posti sbagliati sono rifiutati e la bozza resta com’era', async () => {
  const event = await draft();
  for (const change of [
    (c) => (c.venueName = ' '),
    (c) => (c.startsAt = '2035-06-01T16:00'),
    (c) => (c.timeZone = 'Marte/Olimpo'),
    (c) => (c.endsAt = c.startsAt),
    (c) => (c.salesEndsAt = c.endsAt),
    (c) => (c.salesStartsAt = c.salesEndsAt),
    // I varchi non si scelgono più: aprono 120 minuti prima, lo decide Ticket.
    (c) => (c.admissionStartsAt = c.startsAt),
    (c) => Object.assign(c.layout, { rows: 50, columns: 50 }),
    (c) => c.layout.overrides.push(c.layout.overrides[0]),
    (c) => (c.layout.overrides[0].number = 4),
    (c) => (c.layout.defaultCategoryId = 'missing'),
    (c) => (c.categories[0].priceMinor = 15.5),
    (c) => (c.categories[0].priceMinor = -1),
    (c) => (c.categories[0].salesEndsAt = c.endsAt),
    (c) => (c.categories[0].salesStartsAt = c.salesEndsAt),
    (c) => (c.categories[0].priceMinor = 10_000_001),
    (c) => (c.categories[1].id = c.categories[0].id),
    (c) =>
      (c.layout = {
        rows: 1,
        columns: 1,
        defaultCategoryId: 'standard',
        overrides: [{ row: 1, number: 1, categoryId: 'standard', disabled: true }],
      }),
  ]) {
    const input = configuration();
    change(input);
    const result = await event.configure(0, input);
    assert.equal(result.status, 422, `${change}: ${JSON.stringify(result.body)}`);
    assert.ok(result.body.fieldErrors);
  }
  const unchanged = await events.ok(event.path, owner.auth);
  assert.equal(unchanged.revision, 0);
  assert.equal(unchanged.configuration, null);
});

test('due salvataggi contemporanei: il secondo non cancella il primo', async () => {
  const event = await draft();
  const results = await Promise.all([1, 2].map(() => event.configure(0, configuration())));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(results.find((result) => result.status === 409).body.code, 'DRAFT_CHANGED');
  await event.patch({ title: 'Nome nuovo' });
  assert.equal((await event.configure(1, configuration())).status, 409);
});

test('ogni modifica è annunciata a Ticket, con versioni crescenti', async () => {
  const event = await draft();
  await event.patch({ title: 'Nome nuovo' });
  await event.configure(1, configuration());
  const sent = await events.db
    .collection('outbox')
    .find({ 'envelope.aggregateId': event.id })
    .sort({ 'envelope.aggregateVersion': 1 })
    .toArray();
  assert.deepEqual(
    sent.map(({ envelope }) => [envelope.eventType, envelope.aggregateVersion]),
    [
      ['evento.creato', 1],
      ['evento.modificato', 2],
      ['evento.modificato', 3],
    ],
  );
  assert.equal(sent.at(-1).envelope.producer, 'events');
});

test('dopo la pubblicazione descrizione e categoria cambiano subito, poi sempre meno', async () => {
  const live = await events.published(owner);
  const [first, second] = [await events.category(), await events.category()];
  const patch = (body) => events.request(live.path, owner.auth, 'PATCH', body);
  const title = 'Concerto d’estate';
  const changed = await patch({ title, description: 'Nuovo testo', categoryId: first.id });
  assert.equal(changed.status, 200);
  assert.equal((await events.ok(`/api/v1/events/${live.id}`)).description, 'Nuovo testo');
  // Eccezione 4b: un evento pubblicato conserva i dati obbligatori.
  assert.equal((await patch({ title, description: ' ' })).body.code, 'EVENT_INCOMPLETE');
  assert.equal(
    (await patch({ title, description: 'x', categoryId: null })).body.code,
    'EVENT_INCOMPLETE',
  );
  // Flusso 2b: in corso si cambia solo la descrizione (e la locandina).
  await events.reschedule(live.id, daysFromNow(-1), daysFromNow(1));
  assert.equal((await events.ok(live.path, owner.auth)).state, 'IN_CORSO');
  assert.equal((await patch({ title, description: 'Durante l’evento' })).status, 200);
  assert.equal(
    (await patch({ title, description: 'x', categoryId: second.id })).body.code,
    'EVENT_STARTED',
  );
  // Flusso 2a: concluso, solo consultazione.
  await events.reschedule(live.id, daysFromNow(-2), daysFromNow(-1));
  assert.equal((await events.ok(live.path, owner.auth)).state, 'CONCLUSO');
  assert.equal((await patch({ title, description: 'Tardi' })).body.code, 'EVENT_ENDED');
  assert.equal(
    (
      await events.request(`${live.path}/availability`, owner.auth, 'PUT', {
        paused: true,
        expectedVersion: 0,
      })
    ).body.code,
    'EVENT_ENDED',
  );
});

/** Una categoria con la quantità: i suoi biglietti non hanno un posto sulla mappa (UC-EVT-03). */
const withQuantities = (changes = {}) => {
  const { layout, ...rest } = configuration();
  assert.ok(layout);
  return {
    ...rest,
    categories: [
      { id: 'standard', name: 'Platea', priceMinor: 2500, quantity: 120 },
      { id: 'front', name: 'Prima fila', priceMinor: 4000, quantity: 30 },
    ],
    ...changes,
  };
};

test('senza posti numerati la mappa manca e ogni categoria ha la sua quantità', async () => {
  const event = await draft();
  const input = withQuantities();
  const saved = await event.configure(0, input);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(saved.body.configuration, input);
  assert.equal('layout' in saved.body.configuration, false);
  assert.deepEqual((await events.ok(event.path, owner.auth)).configuration, input);
  assert.deepEqual(materializeSeats(input), []);
  // Il numero di biglietti in vendita è la somma delle quantità.
  const { events: list } = await events.ok(owner.path, owner.auth);
  assert.equal(list.find((item) => item.id === event.id).configuration.categories.length, 2);
});

test('evento misto: una categoria a quantità e una con i posti sulla mappa', async () => {
  const event = await draft();
  const input = configuration({
    categories: [
      { id: 'standard', name: 'Platea', priceMinor: 2500 },
      { id: 'floor', name: 'Parterre', priceMinor: 1500, quantity: 50 },
    ],
    layout: {
      rows: 2,
      columns: 3,
      defaultCategoryId: 'standard',
      overrides: [{ row: 2, number: 3, categoryId: 'standard', disabled: true }],
    },
  });
  const saved = await event.configure(0, input);
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.ok(materializeSeats(input).every((seat) => seat.categoryId === 'standard'));
});

test('quantità e mappa non si contraddicono: ogni errore è rifiutato e la bozza resta com’era', async () => {
  const event = await draft();
  const mixed = () =>
    configuration({
      categories: [
        { id: 'standard', name: 'Platea', priceMinor: 2500 },
        { id: 'floor', name: 'Parterre', priceMinor: 1500, quantity: 50 },
      ],
      layout: { rows: 1, columns: 3, defaultCategoryId: 'standard', overrides: [] },
    });
  for (const change of [
    // Senza mappa ogni categoria ha la quantità.
    () => withQuantities({ categories: [{ id: 'standard', name: 'Platea', priceMinor: 2500 }] }),
    () => withQuantities({ categories: [{ id: 'a', name: 'A', priceMinor: 100, quantity: 0 }] }),
    () => withQuantities({ categories: [{ id: 'a', name: 'A', priceMinor: 100, quantity: 1.5 }] }),
    () =>
      withQuantities({ categories: [{ id: 'a', name: 'A', priceMinor: 100, quantity: 50_001 }] }),
    // Con la mappa, la categoria predefinita e quelle dei posti non hanno quantità.
    () => {
      const input = mixed();
      input.categories[0].quantity = 10;
      return input;
    },
    () => {
      const input = mixed();
      input.layout.overrides.push({ row: 1, number: 1, categoryId: 'floor', disabled: false });
      return input;
    },
  ]) {
    const input = change();
    const result = await event.configure(0, input);
    assert.equal(result.status, 422, `${JSON.stringify(input)}: ${JSON.stringify(result.body)}`);
  }
  assert.equal((await events.ok(event.path, owner.auth)).configuration, null);
});

// UC-EVT-01, flusso 3a: la bozza si salva anche con solo qualche campo, e si completa dopo.
test('la bozza parziale salva i campi scritti e li ritrova; la pubblicazione chiede tutto', async () => {
  const event = await draft();
  const path = `${event.path}/draft-configuration`;
  const send = (revision, config) =>
    events.request(path, owner.auth, 'PUT', { revision, configuration: config });
  const only = { venueName: 'Teatro Verdi', timeZone: 'Europe/Rome' };
  const saved = await send(0, only);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.draftConfiguration, only);
  assert.equal(saved.body.configuration, null);
  assert.equal(saved.body.revision, 1);
  assert.deepEqual((await events.ok(event.path, owner.auth)).draftConfiguration, only);
  // Solo la data, con fine prima dell'inizio: si controllano i campi presenti.
  const dates = { startsAt: daysFromNow(10), endsAt: daysFromNow(9) };
  const wrong = await send(1, dates);
  assert.equal(wrong.status, 422);
  assert.ok(wrong.body.fieldErrors?.endsAt);
  assert.equal((await send(1, { startsAt: daysFromNow(10) })).status, 200);
  // Una revisione vecchia non sovrascrive.
  assert.equal((await send(1, only)).status, 409);
  // Con la configurazione completa la bozza parziale non serve più e non può cancellarla.
  const complete = await event.configure(2, configuration());
  assert.equal(complete.status, 200);
  assert.equal(complete.body.draftConfiguration, null);
  const blocked = await send(3, only);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, 'EVENT_CONFIGURED');
  assert.ok((await events.ok(event.path, owner.auth)).configuration);
});
