/** Installazione di Event: categorie iniziali, dati trasferiti e regole del database. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { convertEvent } from '../../services/events/dist/import-catalog.js';
import { seedCategories } from '../../services/events/dist/seed.js';
import { configuration, eventsService } from '../helpers/events-service.mjs';

let events;
before(async () => {
  events = await eventsService();
});
after(() => events?.close());

test('le categorie iniziali si creano una volta sola: quelle eliminate non tornano', async () => {
  await Promise.all([1, 2].map(() => seedCategories(events.db, events.client)));
  const admin = await events.admin();
  const list = async () => (await events.ok('/api/v1/admin/categories', admin)).categories;
  const initial = await list();
  assert.equal(initial.length, 8);
  assert.ok(initial.every((category) => category.active));
  await events.ok(`/api/v1/admin/categories/${initial[0].id}`, admin, 'DELETE');
  await seedCategories(events.db, events.client);
  assert.equal((await list()).length, 7);
});

/** Una riga del vecchio catalogo su PostgreSQL, con i campi dei varchi che non esistono più. */
function oldRow(changes = {}) {
  const { venueName, ...old } = configuration();
  assert.ok(venueName);
  const now = new Date();
  return {
    id: randomUUID(),
    organizationId: randomUUID(),
    title: 'Evento del vecchio catalogo',
    description: 'Descrizione',
    configuration: {
      ...old,
      address: 'Teatro San Carlo, Via San Carlo 98',
      admissionStartsAt: old.startsAt,
      admissionEndsAt: old.endsAt,
    },
    coverId: randomUUID(),
    revision: 4,
    announcedVersion: 6,
    createdAt: now,
    state: 'PUBLISHED',
    publicationVersion: 1,
    attempt: 1,
    requestId: null,
    failureCode: null,
    snapshotHash: 'a'.repeat(64),
    requestedAt: now,
    publishedAt: now,
    desiredPaused: false,
    acknowledgedPaused: false,
    commandVersion: 0,
    acknowledgedVersion: 0,
    ...changes,
  };
}

test('un evento del vecchio catalogo conserva id, prezzi e posti', async () => {
  const category = randomUUID();
  const row = oldRow();
  const { event, layout } = convertEvent(row, category);
  assert.equal(event._id, row.id);
  assert.equal(event.categoryId, category);
  assert.equal(event.configuration.venueName, 'Teatro San Carlo');
  assert.equal('admissionStartsAt' in event.configuration, false);
  assert.equal(event.listing.capacity, 5);
  assert.deepEqual(layout, { _id: row.id, layout: row.configuration.layout });
  // Il documento rispetta le regole del database.
  await events.data.events.insertOne(event);
  // Una bozza non riceve una categoria d'ufficio: la sceglie il gestore.
  const draft = convertEvent(oldRow({ state: null, configuration: null }), category);
  assert.deepEqual(
    [draft.event.categoryId, draft.event.publication, draft.event.listing, draft.layout],
    [null, null, null, null],
  );
  await events.data.events.insertOne(draft.event);
  // Una messa in vendita rimasta a metà si può ripetere.
  const stuck = convertEvent(oldRow({ state: 'PROVISIONING', publishedAt: null }), category).event;
  assert.deepEqual(
    [stuck.publication.state, stuck.publication.failureCode],
    ['FAILED', 'INTERRUPTED'],
  );
  await events.data.events.insertOne(stuck);
});

test('il database rifiuta dati fuori dalle regole, anche se il codice sbagliasse', async () => {
  const { event } = convertEvent(oldRow(), randomUUID());
  for (const wrong of [
    { ...event, _id: randomUUID(), title: '' },
    { ...event, _id: randomUUID(), revision: -1 },
    { ...event, _id: randomUUID(), publication: { ...event.publication, state: 'BOH' } },
  ])
    await assert.rejects(events.data.events.insertOne(wrong), { code: 121 });
});
