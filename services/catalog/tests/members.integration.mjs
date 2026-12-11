import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { IDENTITY_EVENTS } from '@eventflow/event-contracts';
import { catalogFixture, staffCode } from './fixture.mjs';

let fixture, owner, organization, machine;
before(async () => {
  fixture = await catalogFixture();
  owner = await fixture.token();
  organization = await fixture.organization({ name: 'Squadra di prova' });
  machine = await fixture.token({
    sub: 'service',
    azp: 'eventflow-policy',
    roles: ['policy-check'],
  });
});
after(async () => {
  await fixture?.close();
});
const orgPath = (suffix = '') => `/api/v1/organizations/${organization}${suffix}`;
const newEvent = async (title) =>
  (await fixture.request(orgPath('/events'), owner, 'POST', { title })).body;

test('gli addetti arrivano da Identity con nome, cognome, codice e stato', async () => {
  const code = staffCode();
  const event = fixture.staffMessage(organization, 'listed-staff', {
    staffCode: code,
    givenName: 'Lucia',
    familyName: 'Bianchi',
  });
  await fixture.identity.handle(event);
  await fixture.identity.handle(event);
  const members = (await fixture.request(orgPath('/members'), owner)).body.members;
  const staff = members.find((member) => member.userSubject === 'listed-staff');
  assert.deepEqual(staff, {
    userSubject: 'listed-staff',
    email: 'listed-staff@eventflow.test',
    role: 'STAFF',
    givenName: 'Lucia',
    familyName: 'Bianchi',
    staffCode: code,
    active: true,
  });
  assert.equal(members.find((member) => member.role === 'OWNER').userSubject, 'test-owner');
  const asStaff = await fixture.token({ sub: 'listed-staff' });
  assert.equal((await fixture.request(orgPath('/members'), asStaff)).status, 403);
  assert.equal(
    await fixture.db.auditEntry.count({
      where: { organizationId: organization, action: 'staff.created', targetId: 'listed-staff' },
    }),
    1,
  );
});

test('passo 4a: lo staff non usa più il catalogo, le assegnazioni sono in Ticket', async () => {
  await fixture.identity.handle(fixture.staffMessage(organization, 'staff'));
  const staff = await fixture.token({ sub: 'staff', email: 'staff@eventflow.test' });
  const event = await newEvent('Ingresso su lista');
  assert.equal((await fixture.request(orgPath('/events'), staff)).status, 403);
  assert.equal((await fixture.request(orgPath(`/events/${event.id}`), staff)).status, 403);
  assert.equal(
    (await fixture.request(orgPath('/events'), staff, 'POST', { title: 'Vietato' })).status,
    403,
  );
  // La vecchia rotta delle assegnazioni del catalogo non c'è più.
  assert.equal(
    (
      await fixture.request(orgPath(`/members/staff/events/${event.id}`), owner, 'PUT', {
        assigned: true,
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await fixture.request('/internal/policy/check', machine, 'POST', {
        actorSubject: 'staff',
        organizationId: organization,
        eventId: event.id,
        action: 'check-in',
      })
    ).body.allowed,
    false,
  );
});

test('passo 4a: ogni modifica di un evento parte verso Ticket con una versione più alta', async () => {
  const event = await newEvent('Annunciato');
  const announced = async () =>
    (
      await fixture.db.outbox.findMany({
        where: { envelope: { path: ['aggregateId'], equals: event.id } },
      })
    )
      .map((item) => item.envelope)
      .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
  assert.equal(
    (
      await fixture.request(orgPath(`/events/${event.id}`), owner, 'PATCH', {
        title: 'Annunciato di nuovo',
        description: '',
      })
    ).status,
    200,
  );
  const messages = await announced();
  assert.deepEqual(
    messages.map((item) => [item.eventType, item.aggregateVersion]),
    [
      ['evento.creato', 1],
      ['evento.modificato', 2],
    ],
  );
  assert.deepEqual(messages[1].data, {
    eventId: event.id,
    organizerId: organization,
    title: 'Annunciato di nuovo',
    status: 'BOZZA',
    schedule: null,
  });
});

test('disattivazione: niente più accessi al catalogo; il codice resta', async () => {
  const code = staffCode();
  await fixture.identity.handle(
    fixture.staffMessage(organization, 'leaving-staff', { staffCode: code }),
  );
  const staff = await fixture.token({ sub: 'leaving-staff' });
  await fixture.identity.handle(
    fixture.staffMessage(organization, 'leaving-staff', {
      eventType: IDENTITY_EVENTS.staffDeactivated,
      version: 2,
      staffCode: code,
      active: false,
    }),
  );
  assert.equal((await fixture.request(orgPath('/events'), staff)).status, 404);
  const listed = (await fixture.request(orgPath('/members'), owner)).body.members.find(
    (member) => member.userSubject === 'leaving-staff',
  );
  assert.equal(listed.active, false);
  assert.equal(listed.staffCode, code);
  await fixture.identity.handle(
    fixture.staffMessage(organization, 'leaving-staff', {
      eventType: IDENTITY_EVENTS.staffReactivated,
      version: 3,
      staffCode: code,
    }),
  );
  assert.equal(
    (await fixture.request(orgPath('/members'), owner)).body.members.find(
      (member) => member.userSubject === 'leaving-staff',
    ).active,
    true,
  );
});

test('un messaggio vecchio arrivato dopo uno nuovo non riattiva l’addetto', async () => {
  const code = staffCode();
  await fixture.identity.handle(
    fixture.staffMessage(organization, 'late-staff', { staffCode: code }),
  );
  await fixture.identity.handle(
    fixture.staffMessage(organization, 'late-staff', {
      eventType: IDENTITY_EVENTS.staffDeactivated,
      version: 3,
      staffCode: code,
      active: false,
    }),
  );
  await fixture.identity.handle(
    fixture.staffMessage(organization, 'late-staff', {
      eventType: IDENTITY_EVENTS.staffUpdated,
      version: 2,
      staffCode: code,
      givenName: 'Vecchio',
    }),
  );
  const member = await fixture.db.membership.findUniqueOrThrow({
    where: {
      organizationId_userSubject: { organizationId: organization, userSubject: 'late-staff' },
    },
  });
  assert.equal(member.active, false);
  assert.equal(member.givenName, 'Addetto');
  assert.equal(member.version, 3);
});
