/** Organizzatori copiati da Identity e controllo degli accessi. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { generateKeyPair, SignJWT } from 'jose';
import { IDENTITY_EVENTS, message } from '../../packages/event-contracts/dist/index.js';
import { eventsService } from '../helpers/events-service.mjs';

let events;
before(async () => {
  events = await eventsService();
});
after(() => events?.close());

const renamed = (id, name, version) =>
  message('identity', IDENTITY_EVENTS.organizerUpdated, id, version, {
    organizerId: id,
    name,
    contactEmail: 'contatti@eventflow.test',
  });
const nameOf = async (id) => (await events.data.organizers.findOne({ _id: id }))?.name;

test('la denominazione arriva da Identity: i doppioni e i messaggi vecchi non contano', async () => {
  const { id } = await events.organizer('Nome iniziale');
  const update = renamed(id, 'Nome nuovo', 3);
  await events.messages.handle(update);
  await events.messages.handle(update);
  await events.messages.handle(renamed(id, 'Nome intermedio', 2));
  assert.equal(await nameOf(id), 'Nome nuovo');
  assert.equal(await events.data.organizers.countDocuments({ _id: id }), 1);
});

test('una modifica arrivata prima della registrazione non si perde', async () => {
  const id = randomUUID();
  await events.messages.handle(renamed(id, 'Arrivata prima', 2));
  await events.messages.handle(
    message('identity', IDENTITY_EVENTS.organizerRegistered, id, 1, {
      organizerId: id,
      name: 'Registrazione in ritardo',
      contactEmail: 'contatti@eventflow.test',
      manager: {
        userId: 'gestore-in-ritardo',
        email: 'gestore@eventflow.test',
        givenName: 'Gestore',
        familyName: 'Prova',
      },
    }),
  );
  assert.equal(await nameOf(id), 'Arrivata prima');
});

test('ognuno vede solo il proprio organizzatore, con il ruolo scritto nel token', async () => {
  const mine = await events.organizer('Mio');
  const other = await events.organizer('Altro');
  const path = `/api/v1/organizations/${mine.id}`;
  assert.deepEqual(await events.ok(path, mine.auth), { id: mine.id, name: 'Mio', role: 'OWNER' });
  const staff = await events.manager(mine.id, { roles: ['staff'], staff_code: 'ADD-ABC234' });
  assert.equal((await events.ok(path, staff)).role, 'STAFF');
  assert.deepEqual((await events.ok('/api/v1/organizations', other.auth)).organizations, [
    { id: other.id, name: 'Altro', role: 'OWNER' },
  ]);
  // Le intestazioni inventate da chi chiama non danno permessi.
  const forged = { 'x-role': 'OWNER', 'x-organizer-id': mine.id };
  assert.equal((await events.request(path, other.auth, 'GET', undefined, forged)).status, 404);
  const customer = await events.token('cliente');
  assert.deepEqual((await events.ok('/api/v1/organizations', customer)).organizations, []);
});

test('isolamento dei tenant: gli eventi di un altro organizzatore non esistono', async () => {
  const mine = await events.organizer();
  const other = await events.organizer();
  const draft = await events.readyDraft(mine);
  const staff = await events.manager(mine.id, { roles: ['staff'], staff_code: 'ADD-ABC234' });
  for (const [path, method, body] of [
    [mine.path, 'GET'],
    [mine.path, 'POST', { title: 'Intruso' }],
    [draft.path, 'GET'],
    [draft.path, 'PATCH', { title: 'Intruso' }],
    [`${draft.path}/publication`, 'GET'],
    [`${draft.path}/publication`, 'POST', { revision: draft.revision }],
    [`${draft.path}/availability`, 'PUT', { paused: true, expectedVersion: 0 }],
    [`/api/v1/organizations/${mine.id}/venues`, 'GET'],
    [`/api/v1/organizations/${mine.id}/statistics`, 'GET'],
  ]) {
    assert.equal((await events.request(path, other.auth, method, body)).status, 404, path);
    assert.equal((await events.request(path, staff, method, body)).status, 403, path);
  }
  // Un evento altrui non si raggiunge nemmeno passando dal proprio indirizzo.
  assert.equal((await events.request(`${other.path}/${draft.id}`, other.auth)).status, 404);
});

test('token falsi, scaduti, di altri servizi o di una macchina sono rifiutati', async () => {
  const { privateKey } = await generateKeyPair('RS256');
  const forged = await new SignJWT({ sub: 'x', email: 'x@eventflow.test', azp: 'eventflow-bff' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(events.identity.issuer)
    .setAudience('eventflow-events')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey);
  for (const token of [
    undefined,
    'inventato',
    forged,
    await events.token('x', { aud: 'eventflow-reservations' }),
    await events.token('x', { iss: 'https://altrove.test' }),
    await events.token('x', { azp: 'eventflow-payments' }),
  ]) {
    const result = await events.request('/api/v1/organizations', token);
    assert.equal(result.status, 401);
    assert.equal(result.body.code, 'UNAUTHENTICATED');
    assert.ok(result.body.requestId);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
});

test('inviti, membri, registro e controllo dei permessi non esistono più', async () => {
  const { id, auth } = await events.organizer();
  for (const [path, method, body] of [
    ['/api/v1/organizations', 'POST', { name: 'Fai da te' }],
    [`/api/v1/organizations/${id}`, 'PATCH', { name: 'Rinomina' }],
    [`/api/v1/organizations/${id}/members`, 'GET'],
    [`/api/v1/organizations/${id}/audit`, 'GET'],
    ['/internal/policy/check', 'POST', {}],
    ['/api/v1/ops/access', 'GET'],
  ])
    assert.equal((await events.request(path, auth, method, body)).status, 404, path);
});
