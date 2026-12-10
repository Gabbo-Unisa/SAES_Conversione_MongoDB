import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { requirePolicy } from '@eventflow/service-runtime';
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
const assign = (subject, eventId, assigned = true) =>
  fixture.request(orgPath(`/members/${subject}/events/${eventId}`), owner, 'PUT', { assigned });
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
    assignments: [],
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

test('staff access is limited to assignments, and other tenants stay out', async () => {
  await fixture.identity.handle(fixture.staffMessage(organization, 'staff'));
  const staff = await fixture.token({ sub: 'staff', email: 'staff@eventflow.test' });
  const event = await newEvent('Ingresso su lista');
  const query = {
    actorSubject: 'staff',
    organizationId: organization,
    eventId: event.id,
    action: 'check-in',
  };
  assert.equal((await fixture.request('/internal/policy/check', staff, 'POST', query)).status, 403);
  assert.equal((await fixture.request(orgPath('/events'), staff)).body.events.length, 0);
  assert.equal((await fixture.request(orgPath(`/events/${event.id}`), staff)).status, 404);
  assert.equal(
    (await fixture.request('/internal/policy/check', machine, 'POST', query)).body.allowed,
    false,
  );
  assert.equal((await assign('staff', event.id)).status, 200);
  await requirePolicy(fixture.origin, machine, query);
  assert.equal((await fixture.request(orgPath('/events'), staff)).body.events.length, 1);
  assert.equal(
    (await fixture.request(orgPath('/events'), staff, 'POST', { title: 'Vietato' })).status,
    403,
  );
  // Un altro organizzatore, con un altro gestore: i suoi eventi non si toccano.
  const foreign = await fixture.organization({ owner: 'foreign-owner', name: 'Altra squadra' });
  const foreignOwner = await fixture.token({ sub: 'foreign-owner' });
  const foreignEvent = (
    await fixture.request(`/api/v1/organizations/${foreign}/events`, foreignOwner, 'POST', {
      title: 'Evento altrui',
    })
  ).body;
  assert.equal((await assign('staff', foreignEvent.id)).status, 404);
  assert.equal(
    (
      await fixture.request(
        `/api/v1/organizations/${foreign}/members/staff/events/${foreignEvent.id}`,
        owner,
        'PUT',
        { assigned: true },
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await fixture.request('/internal/policy/check', machine, 'POST', {
        ...query,
        eventId: foreignEvent.id,
      })
    ).body.allowed,
    false,
  );
});

test('disattivazione: niente accessi, via dagli eventi non conclusi; riattivazione senza assegnazioni', async () => {
  const code = staffCode();
  await fixture.identity.handle(
    fixture.staffMessage(organization, 'leaving-staff', { staffCode: code }),
  );
  const staff = await fixture.token({ sub: 'leaving-staff' });
  const future = await newEvent('Evento futuro');
  const concluded = await newEvent('Evento concluso');
  assert.equal((await assign('leaving-staff', future.id)).status, 200);
  assert.equal((await assign('leaving-staff', concluded.id)).status, 200);
  // Un evento già finito (basta la fine nella configurazione per il controllo).
  await fixture.db.eventDraft.update({
    where: { id: concluded.id },
    data: { configuration: { endsAt: '2020-01-01T10:00:00.000Z' } },
  });
  const query = {
    actorSubject: 'leaving-staff',
    organizationId: organization,
    eventId: future.id,
    action: 'check-in',
  };
  await requirePolicy(fixture.origin, machine, query);

  await fixture.identity.handle(
    fixture.staffMessage(organization, 'leaving-staff', {
      eventType: IDENTITY_EVENTS.staffDeactivated,
      version: 2,
      staffCode: code,
      active: false,
    }),
  );
  await assert.rejects(
    requirePolicy(fixture.origin, machine, query),
    (error) => error.getStatus() === 403,
  );
  assert.equal((await fixture.request(orgPath('/events'), staff)).status, 404);
  const remaining = await fixture.db.staffAssignment.findMany({
    where: { organizationId: organization, userSubject: 'leaving-staff' },
  });
  assert.deepEqual(
    remaining.map((assignment) => assignment.eventId),
    [concluded.id],
  );
  const refused = await assign('leaving-staff', future.id);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'STAFF_DEACTIVATED');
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
  // Le assegnazioni vanno rifatte (UC-STF-01, flusso 3c).
  assert.equal(
    (await fixture.request('/internal/policy/check', machine, 'POST', query)).body.allowed,
    false,
  );
  assert.equal((await assign('leaving-staff', future.id)).status, 200);
  await requirePolicy(fixture.origin, machine, query);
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
