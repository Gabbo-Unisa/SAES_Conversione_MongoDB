import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { generateKeyPair } from 'jose';
import { IDENTITY_EVENTS, message } from '@eventflow/event-contracts';
import { catalogFixture } from './fixture.mjs';

let fixture;
before(async () => {
  fixture = await catalogFixture();
});
after(async () => {
  await fixture?.close();
});

const registered = (id, name, owner = 'test-owner') =>
  message('identity', IDENTITY_EVENTS.organizerRegistered, id, 1, {
    organizerId: id,
    name,
    contactEmail: 'contatti@eventflow.test',
    manager: {
      userId: owner,
      email: `${owner}@eventflow.test`,
      givenName: 'Gestore',
      familyName: 'Prova',
    },
  });
const renamed = (id, name, version) =>
  message('identity', IDENTITY_EVENTS.organizerUpdated, id, version, {
    organizerId: id,
    name,
    contactEmail: 'contatti@eventflow.test',
  });

test('organizzatore da Identity: nasce con il gestore come Owner e registro; un altro tenant vede 404', async () => {
  const id = randomUUID();
  const event = registered(id, 'Prima organizzazione');
  await fixture.identity.handle(event);
  // Lo stesso messaggio consegnato due volte non crea doppioni.
  await fixture.identity.handle(event);
  const owner = await fixture.token();
  assert.equal(
    await fixture.db.membership.count({ where: { organizationId: id, role: 'OWNER' } }),
    1,
  );
  const read = await fixture.request(`/api/v1/organizations/${id}`, owner);
  assert.equal(read.status, 200);
  assert.deepEqual(read.body, { id, name: 'Prima organizzazione', role: 'OWNER' });
  const outsider = await fixture.token({ sub: 'another-user', email: 'outside@eventflow.test' });
  const foreign = await fixture.request(`/api/v1/organizations/${id}`, outsider, 'GET', undefined, {
    'x-user-id': 'test-owner',
    'x-role': 'OWNER',
  });
  assert.equal(foreign.status, 404);
  assert.equal(
    (await fixture.request('/api/v1/organizations', outsider)).body.organizations.length,
    0,
  );
  const audit = await fixture.request(`/api/v1/organizations/${id}/audit`, owner);
  assert.deepEqual(
    audit.body.entries.map((entry) => entry.action),
    ['organization.created'],
  );
});

test('la nuova denominazione arriva da Identity; un messaggio vecchio arrivato tardi si ignora', async () => {
  const id = randomUUID();
  await fixture.identity.handle(registered(id, 'Nome iniziale', 'rename-owner'));
  await fixture.identity.handle(renamed(id, 'Nome nuovo', 3));
  await fixture.identity.handle(renamed(id, 'Nome intermedio', 2));
  const owner = await fixture.token({ sub: 'rename-owner' });
  assert.equal(
    (await fixture.request(`/api/v1/organizations/${id}`, owner)).body.name,
    'Nome nuovo',
  );
});

test('una modifica arrivata prima della registrazione si riprova più tardi (errore non definitivo)', async () => {
  const id = randomUUID();
  await assert.rejects(
    fixture.identity.handle(renamed(id, 'Troppo presto', 2)),
    (error) => error.constructor.name !== 'PermanentMessageError',
  );
  await fixture.identity.handle(registered(id, 'Arrivato dopo', 'late-owner'));
  await fixture.identity.handle(renamed(id, 'Troppo presto', 2));
  assert.equal(
    (await fixture.db.organization.findUniqueOrThrow({ where: { id } })).name,
    'Troppo presto',
  );
});

test('creazione, rinomina, inviti e cambi di ruolo non esistono più nel catalogo', async () => {
  const id = await fixture.organization({ owner: 'routes-owner' });
  const owner = await fixture.token({ sub: 'routes-owner' });
  for (const [path, method, body] of [
    ['/api/v1/organizations', 'POST', { name: 'Fai da te' }],
    [`/api/v1/organizations/${id}`, 'PATCH', { name: 'Rinomina' }],
    [
      `/api/v1/organizations/${id}/invitations`,
      'POST',
      { email: 'x@eventflow.test', role: 'STAFF' },
    ],
    [`/api/v1/organizations/${id}/members/routes-owner`, 'PATCH', { role: 'STAFF' }],
    [`/api/v1/organizations/${id}/members/routes-owner`, 'DELETE', undefined],
    ['/api/v1/invitations/accept', 'POST', { token: 'a'.repeat(43) }],
  ])
    assert.equal(
      (await fixture.request(path, owner, method, body)).status,
      404,
      `${method} ${path}`,
    );
});

test('forged, expired, wrong audience and machine tokens never authorize user requests', async () => {
  const otherKey = await generateKeyPair('RS256');
  const tokens = [
    undefined,
    'forged',
    await fixture.token({}, otherKey.privateKey),
    await fixture.token({ exp: 1 }),
    await fixture.token({ aud: 'wrong' }),
    await fixture.token({ iss: 'https://wrong.test' }),
    await fixture.token({ azp: 'eventflow-policy' }),
  ];
  for (const token of tokens) {
    const result = await fixture.request('/api/v1/organizations', token);
    assert.equal(result.status, 401);
    assert.equal(result.body.code, 'UNAUTHENTICATED');
    assert.ok(result.body.requestId);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.ok(!JSON.stringify(result.body).includes('stack'));
  }
});

test('eventi pubblicati per organizzatore: solo per l’amministratore della piattaforma', async () => {
  const owner = await fixture.token();
  assert.equal((await fixture.request('/api/v1/admin/published-events', owner)).status, 403);
  const admin = await fixture.token({ sub: 'platform-admin', roles: ['admin'] });
  const result = await fixture.request('/api/v1/admin/published-events', admin);
  assert.equal(result.status, 200);
  assert.ok(Array.isArray(result.body.organizations));
});
