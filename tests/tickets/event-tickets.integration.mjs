/** UC-REP-01, flusso 1a e dettaglio: i biglietti emessi di un evento, per il suo gestore. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { cleanBroker } from '../helpers/broker.mjs';
import { jsonRequest, testIdentity } from '../helpers/identity.mjs';
import { ticketsService } from '../helpers/tickets-service.mjs';
import { paidOrder, world } from '../helpers/tickets-world.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
const keys = `v1:${'a'.repeat(64)}`;
let identity, service, w;
before(async () => {
  identity = await testIdentity();
  service = await ticketsService(namespace, {
    IDENTITY_ISSUER: identity.issuer,
    EVENTFLOW_WORKLOAD: 'combined',
    TICKET_QR_KEYS: keys,
  });
  w = world(service, keys);
});
after(async () => {
  await service?.close();
  await identity?.close();
  await cleanBroker(namespace);
});

const user = (roles, organizerId) =>
  identity.token('gestore', {
    aud: 'eventflow-tickets',
    roles,
    ...(organizerId ? { organizer_id: organizerId } : {}),
  });

test('filtri per ordine, stato e categoria; mai il codice intero', async () => {
  const organizerId = randomUUID();
  const eventId = await w.event(organizerId, { startsIn: 30 });
  const first = await w.sell(eventId, 2);
  const orderId = randomUUID();
  const order = paidOrder(orderId, { eventId, organizerId });
  order.data.items[0] = { ...order.data.items[0], number: 9, categoryName: 'Ridotto' };
  await w.issue.handle(order);
  const person = await w.staff(organizerId);
  await w.assignments.assign(organizerId, eventId, person.userId, 'gestore');
  const [{ id, credential }] = first.tickets;
  await w.checkIn.register(person.actor, { eventId, credential, requestId: randomUUID() });
  await w.sell(await w.event(organizerId), 1);

  const path = `/api/v1/organizations/${organizerId}/events/${eventId}/tickets`;
  const token = await user(['organizer'], organizerId);
  const list = async (query = '') => {
    const { status, body } = await jsonRequest(service.origin, path + query, token);
    assert.equal(status, 200, JSON.stringify(body));
    return body;
  };
  const all = await list();
  assert.deepEqual([all.total, all.categories], [3, ['Intero', 'Ridotto']]);
  const used = all.tickets.find((ticket) => ticket.id === id);
  assert.deepEqual(
    [used.orderId, used.status, used.codeEnding],
    [first.orderId, 'UTILIZZATO', credential.slice(-4)],
  );
  assert.ok(used.usedAt);
  for (const ticket of first.tickets)
    assert.ok(!JSON.stringify(all).includes(ticket.credential), 'Codice completo esposto');

  const ids = async (query) => (await list(query)).tickets.map((ticket) => ticket.orderId);
  assert.deepEqual(await ids(`?orderId=${orderId}`), [orderId]);
  assert.deepEqual(await ids('?status=UTILIZZATO'), [first.orderId]);
  assert.equal((await ids('?status=EMESSO')).length, 2);
  assert.deepEqual(await ids('?categoryName=Ridotto'), [orderId]);
  assert.deepEqual(await ids('?categoryName=Ridotto&status=UTILIZZATO'), []);
  assert.equal((await jsonRequest(service.origin, `${path}?status=VENDUTO`, token)).status, 422);

  // Un altro gestore, o chi non è gestore, non vede nulla.
  for (const other of [
    await user(['organizer'], randomUUID()),
    await user(['staff'], organizerId),
    await user(['customer']),
  ])
    assert.equal((await jsonRequest(service.origin, path, other)).status, 403);
  assert.equal((await jsonRequest(service.origin, path)).status, 401);
});
