/**
 * UC-STF-02 (assegnare lo staff agli eventi), UC-ACS-01 (eventi assegnati) e le copie locali di
 * eventi e addetti che Ticket riceve con i messaggi di Event e di Identity.
 * Si lancia con: docker compose run --rm test-tickets
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { message } from '../../packages/event-contracts/dist/index.js';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { ticketsDatabase } from '../helpers/tickets-database.mjs';
import { httpError, schedule, world } from '../helpers/tickets-world.mjs';

let fixture, w;
before(async () => {
  fixture = await ticketsDatabase();
  w = world(fixture);
});
after(async () => {
  await fixture?.close();
});

const assignments = () => fixture.db.collection('assignments');
const names = (list) => list.map((member) => member.userId).sort();

test('il gestore assegna e revoca gli addetti attivi del proprio organizzatore', async () => {
  const organizerId = randomUUID();
  const eventId = await w.event(organizerId);
  const anna = await w.staff(organizerId, 'Anna');
  const bruno = await w.staff(organizerId, 'Bruno');
  const carla = await w.staff(organizerId, 'Carla');
  await w.setActive(carla, false);

  const empty = await w.assignments.view(organizerId, eventId);
  assert.equal(empty.event.state, 'PUBBLICATO');
  assert.equal(empty.event.readOnly, false);
  assert.deepEqual(empty.assigned, []);
  // Si possono assegnare solo gli addetti attivi.
  assert.deepEqual(names(empty.available), names([anna, bruno]));

  const first = await w.assignments.assign(organizerId, eventId, anna.userId, 'gestore');
  assert.deepEqual(names(first.assigned), [anna.userId]);
  assert.deepEqual(names(first.available), [bruno.userId]);
  assert.deepEqual(Object.keys(first.assigned[0]).sort(), [
    'active',
    'email',
    'familyName',
    'givenName',
    'staffCode',
    'userId',
  ]);
  // Assegnare due volte non crea doppioni e non cambia la data della prima assegnazione.
  const stored = await assignments().findOne({ eventId, userId: anna.userId });
  await w.assignments.assign(organizerId, eventId, anna.userId, 'gestore');
  assert.equal(await assignments().countDocuments({ eventId }), 1);
  assert.deepEqual(
    (await assignments().findOne({ _id: stored._id })).assignedAt,
    stored.assignedAt,
  );

  await assert.rejects(
    w.assignments.assign(organizerId, eventId, carla.userId, 'gestore'),
    httpError(409, 'STAFF_DEACTIVATED'),
  );
  const revoked = await w.assignments.unassign(organizerId, eventId, anna.userId);
  assert.deepEqual(revoked.assigned, []);
  // Revocare un'assegnazione che non c'è non è un errore.
  await w.assignments.unassign(organizerId, eventId, anna.userId);
});

test('isolamento dei tenant: eventi e addetti di un altro organizzatore non si toccano', async () => {
  const mine = randomUUID();
  const theirs = randomUUID();
  const myEvent = await w.event(mine);
  const theirEvent = await w.event(theirs);
  const myStaff = await w.staff(mine);
  const theirStaff = await w.staff(theirs);
  await w.assignments.assign(theirs, theirEvent, theirStaff.userId, 'altro-gestore');

  await assert.rejects(w.assignments.view(mine, theirEvent), httpError(404, 'EVENT_NOT_FOUND'));
  await assert.rejects(
    w.assignments.assign(mine, theirEvent, myStaff.userId, 'gestore'),
    httpError(404, 'EVENT_NOT_FOUND'),
  );
  await assert.rejects(
    w.assignments.unassign(mine, theirEvent, theirStaff.userId),
    httpError(404, 'EVENT_NOT_FOUND'),
  );
  await assert.rejects(
    w.assignments.assign(mine, myEvent, theirStaff.userId, 'gestore'),
    httpError(404, 'STAFF_NOT_FOUND'),
  );
  const view = await w.assignments.view(mine, myEvent);
  assert.deepEqual(names(view.available), [myStaff.userId]);
  assert.equal(await assignments().countDocuments({ eventId: theirEvent }), 1);
});

test('eventi conclusi: lo staff si consulta soltanto; le bozze si vedono dopo la pubblicazione', async () => {
  const organizerId = randomUUID();
  const person = await w.staff(organizerId);
  const other = await w.staff(organizerId, 'Dario');
  const concert = await w.event(organizerId, { startsIn: 30 });
  await w.assignments.assign(organizerId, concert, person.userId, 'gestore');
  await w.changeEvent(concert, { startsIn: -300, lasts: 60 });

  const view = await w.assignments.view(organizerId, concert);
  assert.equal(view.event.state, 'CONCLUSO');
  assert.equal(view.event.readOnly, true);
  assert.deepEqual(names(view.assigned), [person.userId]);
  assert.deepEqual(view.available, []);
  await assert.rejects(
    w.assignments.assign(organizerId, concert, other.userId, 'gestore'),
    httpError(409, 'EVENT_CONCLUDED'),
  );
  await assert.rejects(
    w.assignments.unassign(organizerId, concert, person.userId),
    httpError(409, 'EVENT_CONCLUDED'),
  );

  // Una bozza si assegna, ma l'addetto la vede solo dopo la pubblicazione.
  const draft = await w.event(organizerId, { status: 'BOZZA' });
  const assigned = await w.assignments.assign(organizerId, draft, person.userId, 'gestore');
  assert.equal(assigned.event.state, 'BOZZA');
  assert.equal(assigned.event.startsAt, null);
  assert.deepEqual((await w.assigned.list(person.actor)).events, []);
  await assert.rejects(w.assigned.detail(person.actor, draft), httpError(403, 'NOT_ASSIGNED'));
  await w.changeEvent(draft, { startsIn: 60 * 24, status: 'PUBBLICATO' });
  const [listed] = (await w.assigned.list(person.actor)).events;
  assert.equal(listed.eventId, draft);
  assert.equal(listed.state, 'PUBBLICATO');
  assert.equal(listed.window.open, false);
  // Il concluso non compare più tra gli eventi dell'addetto.
  await assert.rejects(w.assigned.detail(person.actor, concert), httpError(403, 'NOT_ASSIGNED'));
});

test('UC-ACS-01: gli eventi dell’addetto, pubblicati o in corso, in ordine di data', async () => {
  const organizerId = randomUUID();
  const person = await w.staff(organizerId);
  const colleague = await w.staff(organizerId, 'Elena');
  const tomorrow = await w.event(organizerId, { startsIn: 60 * 24, title: 'Domani' });
  const running = await w.event(organizerId, { startsIn: -30, title: 'In corso' });
  const soon = await w.event(organizerId, { startsIn: 60, title: 'Tra un’ora' });
  const notMine = await w.event(organizerId, { startsIn: 10, title: 'Di un collega' });
  for (const eventId of [tomorrow, running, soon])
    await w.assignments.assign(organizerId, eventId, person.userId, 'gestore');
  await w.assignments.assign(organizerId, notMine, colleague.userId, 'gestore');

  const { events } = await w.assigned.list(person.actor);
  assert.deepEqual(
    events.map((event) => event.title),
    ['In corso', 'Tra un’ora', 'Domani'],
  );
  assert.deepEqual(
    events.map((event) => [event.state, event.window.open]),
    [
      ['IN_CORSO', true],
      ['PUBBLICATO', true],
      ['PUBBLICATO', false],
    ],
  );
  const detail = await w.assigned.detail(person.actor, soon);
  assert.equal(detail.timeZone, 'Europe/Rome');
  assert.equal(detail.city, 'Salerno');
  assert.equal(detail.venueName, 'Auditorium del Porto');
  assert.ok(events.every((event) => event.venueName === 'Auditorium del Porto'));
  await assert.rejects(w.assigned.detail(person.actor, notMine), httpError(403, 'NOT_ASSIGNED'));
  // Un altro organizzatore con lo stesso addetto nel token non vede nulla.
  await assert.rejects(
    w.assigned.list({ userId: person.userId, organizerId: randomUUID() }),
    httpError(403, 'NOT_ASSIGNED'),
  );
});

test('disattivazione: l’addetto esce dagli eventi non conclusi; alla riattivazione si riassegna', async () => {
  const organizerId = randomUUID();
  const person = await w.staff(organizerId);
  const open = await w.event(organizerId, { startsIn: 60 });
  const draft = await w.event(organizerId, { status: 'BOZZA' });
  const past = await w.event(organizerId, { startsIn: 30 });
  for (const eventId of [open, draft, past])
    await w.assignments.assign(organizerId, eventId, person.userId, 'gestore');
  await w.changeEvent(past, { startsIn: -300, lasts: 60 });

  await w.setActive(person, false);
  assert.deepEqual(
    (await assignments().find({ userId: person.userId }).toArray()).map((item) => item.eventId),
    [past],
  );
  await assert.rejects(w.assigned.list(person.actor), httpError(403, 'NOT_ASSIGNED'));
  await w.setActive(person, true);
  assert.equal(await assignments().countDocuments({ userId: person.userId }), 1);
  await w.assignments.assign(organizerId, open, person.userId, 'gestore');
  assert.equal((await w.assigned.list(person.actor)).events.length, 1);
});

test('assegnazione e disattivazione insieme: nessun addetto disattivato resta assegnato', async () => {
  const organizerId = randomUUID();
  const eventId = await w.event(organizerId);
  for (let round = 0; round < 6; round += 1) {
    const person = await w.staff(organizerId, `Prova ${round}`);
    const [assigned, deactivated] = await Promise.allSettled([
      w.assignments.assign(organizerId, eventId, person.userId, 'gestore'),
      w.setActive(person, false),
    ]);
    assert.equal(deactivated.status, 'fulfilled');
    if (assigned.status === 'rejected') httpError(409, 'STAFF_DEACTIVATED')(assigned.reason);
    assert.equal(await assignments().countDocuments({ userId: person.userId }), 0);
  }
});

test('copie di eventi e addetti: i messaggi vecchi o ripetuti non cambiano nulla', async () => {
  const organizerId = randomUUID();
  const eventId = randomUUID();
  const announce = (version, title, extra = {}) =>
    message('events', 'evento.modificato', eventId, version, {
      eventId,
      organizerId,
      title,
      status: 'PUBBLICATO',
      schedule: schedule(60),
      ...extra,
    });
  const events = fixture.db.collection('events');
  const v2 = announce(2, 'Versione 2');
  await w.projections.handle(v2);
  await w.projections.handle(announce(1, 'Versione 1'));
  assert.equal((await events.findOne({ _id: eventId })).title, 'Versione 2');
  // Stesso messaggio due volte (stesso eventId): la seconda non conta.
  await w.projections.handle(announce(3, 'Versione 3'));
  await w.projections.handle({
    ...v2,
    aggregateVersion: 4,
    data: { ...v2.data, title: 'Doppione' },
  });
  assert.equal((await events.findOne({ _id: eventId })).title, 'Versione 3');
  // Un evento non cambia organizzatore; un evento pubblicato ha sempre gli orari.
  await assert.rejects(
    w.projections.handle(announce(5, 'Altro', { organizerId: randomUUID() })),
    PermanentMessageError,
  );
  await assert.rejects(
    w.projections.handle(announce(5, 'Senza orari', { schedule: null })),
    PermanentMessageError,
  );
  await assert.rejects(
    w.projections.handle({ ...announce(5, 'Altro id'), aggregateId: randomUUID() }),
    PermanentMessageError,
  );
  assert.equal((await events.findOne({ _id: eventId })).version, 3);

  // Addetti: un messaggio vecchio («attivo») dopo la disattivazione non lo riattiva.
  const person = await w.staff(organizerId);
  const created = message('identity', 'addetto.creato', organizerId, 1, {
    organizerId,
    userId: person.userId,
    staffCode: person.staffCode,
    email: person.email,
    givenName: person.givenName,
    familyName: person.familyName,
    active: true,
  });
  await w.setActive(person, false);
  await w.projections.handle(created);
  assert.equal(
    (await fixture.db.collection('staff').findOne({ _id: person.userId })).active,
    false,
  );
  await assert.rejects(
    w.projections.handle({ ...created, eventId: randomUUID(), aggregateId: randomUUID() }),
    PermanentMessageError,
  );
});

test('UC-ACS-01: tante assegnazioni vecchie non nascondono gli eventi di oggi', async () => {
  const organizerId = randomUUID();
  const person = await w.staff(organizerId);
  // Duecentocinquanta eventi già conclusi, assegnati prima di quello di oggi.
  const now = new Date();
  await assignments().insertMany(
    Array.from({ length: 250 }, () => {
      const eventId = randomUUID();
      return {
        _id: `${eventId}:${person.userId}`,
        eventId,
        organizerId,
        userId: person.userId,
        assignedAt: now,
        assignedBy: 'gestore',
        touchedAt: now,
      };
    }),
  );
  const today = await w.event(organizerId, { startsIn: 45, title: 'Oggi' });
  await w.assignments.assign(organizerId, today, person.userId, 'gestore');
  const { events } = await w.assigned.list(person.actor);
  assert.deepEqual(
    events.map((event) => event.title),
    ['Oggi'],
  );
});
