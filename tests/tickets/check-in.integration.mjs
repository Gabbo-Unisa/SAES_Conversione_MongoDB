/**
 * UC-ACS-02 (verifica) e UC-ACS-03 (ingresso) su MongoDB. Qui c'è il test dedicato alla regola di
 * concorrenza della traccia: «non ancora usato» e «usato» in un'unica operazione, quindi un
 * biglietto entra una sola volta anche con molti addetti insieme; una richiesta ripetuta riceve
 * l'esito originale, segnalato come recuperato.
 * Si lancia con: docker compose run --rm test-concorrenza (oppure test-tickets)
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { ticketsDatabase } from '../helpers/tickets-database.mjs';
import { httpError, world, LEAD_MINUTES } from '../helpers/tickets-world.mjs';
import { eventState } from '../../packages/event-contracts/dist/index.js';
import { admissionWindow, isOpen } from '../../services/tickets/dist/admission.js';
import { readTicketsConfig } from '../../services/tickets/dist/config.js';

let fixture, w;
before(async () => {
  fixture = await ticketsDatabase();
  w = world(fixture);
});
after(async () => {
  await fixture?.close();
});

const notAssigned = httpError(403, 'NOT_ASSIGNED');
const request = (eventId, credential, requestId = randomUUID()) => ({
  eventId,
  credential,
  requestId,
});
const tickets = () => fixture.db.collection('tickets');

/** Un evento con i varchi aperti, un addetto assegnato e un biglietto venduto. */
async function scene(startsIn = 30) {
  const organizerId = randomUUID();
  const eventId = await w.event(organizerId, { startsIn });
  const person = await w.staff(organizerId);
  await w.assignments.assign(organizerId, eventId, person.userId, 'gestore');
  const { orderId, tickets: sold } = await w.sell(eventId, 1);
  return { organizerId, eventId, person, orderId, ticket: sold[0] };
}

test('otto addetti sullo stesso biglietto: un solo ingresso, gli altri vedono quello', async () => {
  const { organizerId, eventId, orderId, ticket } = await scene();
  const staff = [];
  for (let index = 0; index < 8; index += 1) {
    const person = await w.staff(organizerId, `Addetto ${index}`);
    await w.assignments.assign(organizerId, eventId, person.userId, 'gestore');
    staff.push(person);
  }
  const requests = staff.map(() => request(eventId, ticket.credential));
  const results = await Promise.all(
    staff.map((person, index) => w.checkIn.register(person.actor, requests[index])),
  );
  const winners = results.flatMap((result, index) => (result.result === 'ADMITTED' ? [index] : []));
  assert.equal(winners.length, 1);
  const [winner] = winners;
  assert.equal(results.filter((result) => result.result === 'ALREADY_USED').length, 7);
  assert.equal(results[winner].entry.staffCode, staff[winner].staffCode);
  assert.equal(results[winner].recovered, false);
  // Chi arriva dopo vede data, ora e addetto dell'ingresso vero.
  for (const result of results) assert.deepEqual(result.entry, results[winner].entry);

  const stored = await tickets().findOne({ _id: ticket.id });
  assert.equal(stored.entry.requestId, requests[winner].requestId);
  assert.equal(stored.entry.userId, staff[winner].userId);
  assert.equal(await tickets().countDocuments({ eventId, entry: { $ne: null } }), 1);
  // Un avviso in tempo reale per l'emissione e uno per l'ingresso: il cliente vede «Utilizzato».
  const hints = await fixture.db.collection('outbox').countDocuments({
    'envelope.eventType': 'dati.invalidati',
    'envelope.data.id': orderId,
  });
  assert.equal(hints, 2);
  // Un solo annuncio per Analytics e Review, con i dati del biglietto entrato (compreso chi l'ha
  // comprato, per le recensioni) e senza il suo codice.
  assert.deepEqual(await announced(ticket.id), [
    {
      ticketId: ticket.id,
      eventId,
      organizerId,
      customerId: stored.buyerSubject,
      enteredAt: results[winner].entry.at,
    },
  ]);
  assert.ok(!JSON.stringify(stored).includes(ticket.credential));
});

/** Gli annunci ingresso.registrato di un biglietto, come li legge Analytics. */
async function announced(ticketId) {
  const rows = await fixture.db
    .collection('outbox')
    .find({ 'envelope.eventType': 'ingresso.registrato', 'envelope.aggregateId': ticketId })
    .toArray();
  return rows.map((row) => row.envelope.data);
}

test('la stessa richiesta ripetuta riceve l’esito originale, segnalato come recuperato', async () => {
  const { eventId, person, ticket, organizerId } = await scene();
  const first = request(eventId, ticket.credential);
  // Cinque copie della stessa richiesta insieme (lo staff ritenta mentre la prima è in corso).
  const results = await Promise.all(
    Array.from({ length: 5 }, () => w.checkIn.register(person.actor, first)),
  );
  assert.ok(results.every((result) => result.result === 'ADMITTED'));
  assert.equal(results.filter((result) => !result.recovered).length, 1);
  for (const result of results) assert.deepEqual(result.entry, results[0].entry);
  const again = await w.checkIn.register(person.actor, first);
  assert.equal(again.result, 'ADMITTED');
  assert.equal(again.recovered, true);
  assert.deepEqual(again.ticket, results[0].ticket);
  assert.deepEqual(again.entry, results[0].entry);
  assert.equal((await tickets().findOne({ _id: ticket.id })).entry.requestId, first.requestId);
  // Le risposte «recuperate» non annunciano un secondo ingresso.
  assert.equal((await announced(ticket.id)).length, 1);

  // Lo stesso codice di richiesta non vale per un altro addetto né per un altro biglietto.
  const other = await w.staff(organizerId);
  await w.assignments.assign(organizerId, eventId, other.userId, 'gestore');
  await assert.rejects(
    w.checkIn.register(other.actor, first),
    httpError(409, 'IDEMPOTENCY_CONFLICT'),
  );
  const [second] = (await w.sell(eventId, 1)).tickets;
  await assert.rejects(
    w.checkIn.register(person.actor, { ...first, credential: second.credential }),
    httpError(409, 'IDEMPOTENCY_CONFLICT'),
  );
  assert.equal((await tickets().findOne({ _id: second.id })).entry, null);
});

test('i controlli seguono l’ordine della traccia e gli esiti negativi non si salvano', async () => {
  const { organizerId, eventId, person, ticket } = await scene();
  // Verifica: solo lettura.
  const valid = await w.checkIn.verify(person.actor, { eventId, credential: ticket.credential });
  assert.equal(valid.result, 'VALID');
  assert.deepEqual(valid.ticket, {
    categoryName: 'Intero',
    sectorName: 'Platea',
    row: 1,
    number: 1,
  });
  assert.equal(valid.entry, null);
  assert.equal((await tickets().findOne({ _id: ticket.id })).entry, null);

  // 1. Assegnazione: un addetto non assegnato, o di un altro organizzatore, non controlla nulla.
  const stranger = await w.staff(organizerId);
  await assert.rejects(
    w.checkIn.register(stranger.actor, request(eventId, ticket.credential)),
    notAssigned,
  );
  await assert.rejects(
    w.checkIn.verify(stranger.actor, { eventId, credential: ticket.credential }),
    notAssigned,
  );
  const foreign = { userId: person.userId, organizerId: randomUUID() };
  await assert.rejects(
    w.checkIn.register(foreign, request(eventId, ticket.credential)),
    notAssigned,
  );
  // Una bozza non è visibile allo staff, anche se è assegnata.
  const draft = await w.event(organizerId, { status: 'BOZZA' });
  await w.assignments.assign(organizerId, draft, person.userId, 'gestore');
  await assert.rejects(
    w.checkIn.register(person.actor, request(draft, ticket.credential)),
    notAssigned,
  );

  // 2. Finestra di ingresso: l'evento parte tra 3 ore, i varchi aprono 2 ore prima.
  const later = await w.event(organizerId, { startsIn: 180 });
  await w.assignments.assign(organizerId, later, person.userId, 'gestore');
  const [early] = (await w.sell(later, 1)).tickets;
  const retry = request(later, early.credential);
  const closed = await w.checkIn.register(person.actor, retry);
  assert.equal(closed.result, 'WINDOW_CLOSED');
  const { startsAt } = (await fixture.db.collection('events').findOne({ _id: later })).schedule;
  assert.equal(startsAt.getTime() - Date.parse(closed.window.opensAt), LEAD_MINUTES * 60_000);
  assert.equal((await tickets().findOne({ _id: early.id })).entry, null);

  // 3. Biglietto inesistente. 4. Biglietto di un altro evento, anche di un altro organizzatore.
  const unknown = randomBytes(24).toString('base64url');
  assert.equal(
    (await w.checkIn.register(person.actor, request(eventId, unknown))).result,
    'INVALID_TICKET',
  );
  assert.equal(
    (await w.checkIn.register(person.actor, request(eventId, early.credential))).result,
    'WRONG_EVENT',
  );
  const elsewhere = await scene();
  assert.equal(
    (await w.checkIn.register(person.actor, request(eventId, elsewhere.ticket.credential))).result,
    'WRONG_EVENT',
  );
  assert.equal(await tickets().countDocuments({ eventId: later, entry: { $ne: null } }), 0);

  // L'esito negativo non resta: con i varchi aperti la stessa richiesta registra l'ingresso.
  await w.changeEvent(later, { startsIn: 30 });
  const reopened = await w.checkIn.register(person.actor, retry);
  assert.equal(reopened.result, 'ADMITTED');
  assert.equal(reopened.recovered, false);

  // 5. Biglietto già usato: data, ora e codice dell'addetto del primo ingresso.
  await w.checkIn.register(person.actor, request(eventId, ticket.credential));
  const used = await w.checkIn.verify(person.actor, { eventId, credential: ticket.credential });
  assert.equal(used.result, 'ALREADY_USED');
  assert.equal(used.entry.staffCode, person.staffCode);
  const twice = await w.checkIn.register(person.actor, request(eventId, ticket.credential));
  assert.equal(twice.result, 'ALREADY_USED');
  assert.deepEqual(twice.entry, used.entry);

  // Evento concluso: i varchi sono chiusi.
  const ended = await w.event(organizerId, { startsIn: 30 });
  await w.assignments.assign(organizerId, ended, person.userId, 'gestore');
  const [late] = (await w.sell(ended, 1)).tickets;
  await w.changeEvent(ended, { startsIn: -300, lasts: 60 });
  assert.equal(
    (await w.checkIn.register(person.actor, request(ended, late.credential))).result,
    'WINDOW_CLOSED',
  );
});

test('un addetto disattivato non verifica e non registra ingressi', async () => {
  const { eventId, person, ticket } = await scene();
  await w.setActive(person, false);
  await assert.rejects(
    w.checkIn.register(person.actor, request(eventId, ticket.credential)),
    notAssigned,
  );
  await assert.rejects(
    w.checkIn.verify(person.actor, { eventId, credential: ticket.credential }),
    notAssigned,
  );
  assert.equal((await tickets().findOne({ _id: ticket.id })).entry, null);
});

test('la revoca vale da subito: nessun ingresso registrato dopo la revoca', async () => {
  const { organizerId, eventId, person } = await scene();
  const { tickets: sold } = await w.sell(eventId, 4);
  const settled = await Promise.allSettled([
    w.assignments.unassign(organizerId, eventId, person.userId),
    ...sold.map((item) => w.checkIn.register(person.actor, request(eventId, item.credential))),
  ]);
  assert.equal(settled[0].status, 'fulfilled');
  const checks = settled.slice(1);
  for (const check of checks)
    if (check.status === 'fulfilled') assert.equal(check.value.result, 'ADMITTED');
    else notAssigned(check.reason);
  const admitted = checks.filter((check) => check.status === 'fulfilled').length;
  const ids = sold.map(({ id }) => id);
  assert.equal(
    await tickets().countDocuments({ _id: { $in: ids }, entry: { $ne: null } }),
    admitted,
  );
  // Dopo la revoca, niente più ingressi.
  const [next] = (await w.sell(eventId, 1)).tickets;
  await assert.rejects(
    w.checkIn.register(person.actor, request(eventId, next.credential)),
    notAssigned,
  );
});

test('l’esito di un ingresso si recupera solo finché si è assegnati e attivi', async () => {
  const { organizerId, eventId, person, ticket } = await scene();
  const sent = request(eventId, ticket.credential);
  assert.equal((await w.checkIn.register(person.actor, sent)).recovered, false);

  // Risposta persa: la stessa richiesta ritrova l'esito, anche a varchi ormai chiusi.
  await w.changeEvent(eventId, { startsIn: -300, lasts: 60 });
  const again = await w.checkIn.register(person.actor, sent);
  assert.deepEqual([again.result, again.recovered], ['ADMITTED', true]);

  // Disattivato: l'assegnazione a un evento concluso resta nello storico, ma non basta.
  await w.setActive(person, false);
  await assert.rejects(w.checkIn.register(person.actor, sent), notAssigned);
  await w.setActive(person, true);
  await w.changeEvent(eventId, { startsIn: 30, lasts: 180 });
  await w.assignments.assign(organizerId, eventId, person.userId, 'gestore');
  assert.equal((await w.checkIn.register(person.actor, sent)).recovered, true);

  // Revocato: niente recupero, e l'ingresso registrato resta com'era.
  await w.assignments.unassign(organizerId, eventId, person.userId);
  await assert.rejects(w.checkIn.register(person.actor, sent), notAssigned);
  assert.equal((await tickets().findOne({ _id: ticket.id })).entry.requestId, sent.requestId);
});

test('finestra di ingresso: apertura inclusa, chiusura esclusa; stati automatici dell’evento', () => {
  const schedule = {
    startsAt: new Date('2027-06-01T19:00:00.000Z'),
    endsAt: new Date('2027-06-01T22:00:00.000Z'),
    timeZone: 'Europe/Rome',
    city: 'Salerno',
    address: 'Piazza della Libertà',
  };
  const window = admissionWindow(schedule, LEAD_MINUTES);
  assert.equal(window.opensAt.toISOString(), '2027-06-01T17:00:00.000Z');
  assert.equal(window.closesAt.toISOString(), '2027-06-01T22:00:00.000Z');
  const at = (time) => new Date(time);
  assert.equal(isOpen(window, at('2027-06-01T16:59:59.999Z')), false);
  assert.equal(isOpen(window, at('2027-06-01T17:00:00.000Z')), true);
  assert.equal(isOpen(window, at('2027-06-01T21:59:59.999Z')), true);
  assert.equal(isOpen(window, at('2027-06-01T22:00:00.000Z')), false);

  const published = { status: 'PUBBLICATO', schedule };
  assert.equal(eventState(published, at('2027-06-01T18:59:59.999Z')), 'PUBBLICATO');
  assert.equal(eventState(published, at('2027-06-01T19:00:00.000Z')), 'IN_CORSO');
  assert.equal(eventState(published, at('2027-06-01T22:00:00.000Z')), 'CONCLUSO');
  assert.equal(eventState({ status: 'BOZZA', schedule }, at('2027-06-01T20:00:00.000Z')), 'BOZZA');

  // L'anticipo è un parametro di sistema: 120 minuti se non è indicato.
  const base = { ...process.env };
  delete base.ADMISSION_LEAD_MINUTES;
  assert.equal(readTicketsConfig(base).ADMISSION_LEAD_MINUTES, 120);
  assert.equal(
    readTicketsConfig({ ...base, ADMISSION_LEAD_MINUTES: '90' }).ADMISSION_LEAD_MINUTES,
    90,
  );
  assert.throws(() => readTicketsConfig({ ...base, ADMISSION_LEAD_MINUTES: '-5' }));
});
