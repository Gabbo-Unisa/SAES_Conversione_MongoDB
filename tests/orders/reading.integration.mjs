/** Chi vede che cosa: i miei ordini, gli ordini dell'organizzatore (UC-REP-01), l'email per Ticket. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { MAX_ORDER_TOTAL_MINOR } from '../../packages/event-contracts/dist/index.js';
import { ordersService } from '../helpers/orders-service.mjs';

let service;
before(async () => {
  service = await ordersService();
});
after(() => service?.close());

async function purchase(subject, sale, seats, until = 'COMPLETATO') {
  const { reservation } = await service.reserved(subject, seats, { sale });
  const token = await service.buyer(subject);
  const { body } = await service.start(token, reservation.id);
  if (until === 'IN_ATTESA') return { id: body.id, token };
  await service.deliver(
    service.outcome(body.id, until === 'ANNULLATO' ? 'RIFIUTATO' : 'ACCETTATO'),
  );
  if (until === 'COMPLETATO') await service.deliver(service.issued(await service.stored(body.id)));
  assert.equal((await service.stored(body.id)).state, until);
  return { id: body.id, token };
}

test('il cliente vede solo i propri ordini, dal più recente', async () => {
  const sale = await service.reservations.sale();
  const first = await purchase('elenco', sale, ['r1-s1']);
  const second = await purchase('elenco', sale, ['r1-s2'], 'PAGATO');
  const other = await service.buyer('un-altro');
  const list = await service.request('/api/v1/orders', first.token);
  assert.deepEqual(
    list.body.items.map((o) => [o.id, o.state]),
    [
      [second.id, 'PAGATO'],
      [first.id, 'COMPLETATO'],
    ],
  );
  assert.deepEqual([list.body.total, list.body.page], [2, 1]);
  assert.equal((await service.request('/api/v1/orders?page=2', first.token)).body.items.length, 0);
  assert.equal((await service.request('/api/v1/orders', other)).body.total, 0);
  assert.equal((await service.request(`/api/v1/orders/${first.id}`, other)).status, 404);
  assert.equal((await service.request(`/api/v1/orders/${first.id}`)).status, 401);
  // Commissione e ricavo riguardano organizzatore e piattaforma, non il cliente.
  assert.ok(!/commission|net/i.test(JSON.stringify(list.body)));
});

test('il gestore vede gli ordini completati dei propri eventi, con cliente e importi', async () => {
  const sale = await service.reservations.sale();
  const done = await purchase('compratore', sale, ['r1-s1', 'r1-s2']);
  for (const [i, state] of ['PAGATO', 'IN_ATTESA', 'ANNULLATO'].entries())
    await purchase(`altro-${i}`, sale, [`r1-s${i + 3}`], state);
  const path = `/api/v1/organizations/${sale.organizerId}/events/${sale.id}/orders`;
  const manager = (organizerId = sale.organizerId, roles = ['organizer']) =>
    service.buyer('gestore', { roles, organizer_id: organizerId });
  const { status, body } = await service.request(path, await manager());
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.total, 1);
  const [order] = body.orders;
  assert.deepEqual(
    [
      order.id,
      order.customer,
      order.ticketCount,
      order.totalMinor,
      order.commissionMinor,
      order.netMinor,
    ],
    [
      done.id,
      { firstName: 'Ada', lastName: 'Rossi', email: 'compratore@esempio.it' },
      2,
      5000,
      250,
      4750,
    ],
  );
  assert.ok(order.paidAt);
  assert.ok(!/qr|credential/i.test(JSON.stringify(body)));
  // Un altro organizzatore, o chi non è gestore, non vede nulla.
  assert.equal((await service.request(path, await manager(randomUUID()))).status, 404);
  assert.equal(
    (await service.request(path, await manager(sale.organizerId, ['staff']))).status,
    403,
  );
  assert.equal((await service.request(path, done.token)).status, 404);
  const foreign = `/api/v1/organizations/${sale.organizerId}/events/${randomUUID()}/orders`;
  assert.equal((await service.request(foreign, await manager())).body.total, 0);
});

test('il gestore cerca un ordine per codice, nome o email', async () => {
  const sale = await service.reservations.sale();
  const anna = await purchase('anna.verdi', sale, ['r1-s1']);
  const bruno = await purchase('bruno', sale, ['r1-s2']);
  await purchase('anna.in-attesa', sale, ['r1-s3'], 'IN_ATTESA');
  const path = `/api/v1/organizations/${sale.organizerId}/events/${sale.id}/orders`;
  const manager = await service.buyer('gestore', {
    roles: ['organizer'],
    organizer_id: sale.organizerId,
  });
  const search = async (q) => {
    const { status, body } = await service.request(`${path}?q=${encodeURIComponent(q)}`, manager);
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.total, body.orders.length);
    return body.orders.map(({ id }) => id).sort();
  };
  assert.deepEqual(await search('ANNA'), [anna.id]);
  assert.deepEqual(await search('bruno@esempio.it'), [bruno.id]);
  assert.deepEqual(await search(anna.id.slice(0, 8)), [anna.id]);
  // Nome e cognome, in qualsiasi ordine: tutti si chiamano Ada Rossi.
  assert.deepEqual(await search('rossi ada'), [anna.id, bruno.id].sort());
  assert.deepEqual(await search('rossi bruno'), [bruno.id]);
  assert.deepEqual(await search('nessuno'), []);
  assert.deepEqual(await search('  '), [anna.id, bruno.id].sort());
});

test('Notification può chiedere l’email di un ordine pagato; gli altri no', async () => {
  const sale = await service.reservations.sale();
  const paid = await purchase('consegna', sale, ['r1-s1'], 'PAGATO');
  const waiting = await purchase('consegna-2', sale, ['r1-s2'], 'IN_ATTESA');
  const delivery = await service.identity.token('eventflow-notification', {
    aud: 'eventflow-orders',
    azp: 'eventflow-notification',
    roles: ['orders-delivery'],
  });
  const path = (id) => `/internal/orders/${id}/delivery-context`;
  assert.deepEqual((await service.request(path(paid.id), delivery)).body, {
    email: 'consegna@esempio.it',
  });
  assert.equal((await service.request(path(waiting.id), delivery)).status, 404);
  assert.equal((await service.request(path(paid.id), paid.token)).status, 403);
  assert.equal((await service.request(path(paid.id))).status, 401);
});

test('MongoDB rifiuta ordini incoerenti, anche se il codice sbagliasse', async () => {
  const sale = await service.reservations.sale();
  const { id } = await purchase('regole', sale, ['r1-s1'], 'PAGATO');
  const { _id, ...paid } = await service.stored(id);
  const insert = (changes) =>
    service.data.orders.insertOne({
      ...paid,
      _id: randomUUID(),
      requestKey: randomUUID(),
      reservationId: randomUUID(),
      ...changes,
    });
  await insert({});
  for (const changes of [
    { state: 'SPEDITO' },
    { state: 'COMPLETATO' },
    { state: 'ANNULLATO' },
    { state: 'IN_ATTESA' },
    { paidAt: null },
    { payment: null },
    { commission: null },
    { commission: { ...paid.commission, netMinor: 1 } },
    { totalMinor: MAX_ORDER_TOTAL_MINOR + 1 },
    { email: 'in-chiaro@esempio.it' },
  ])
    await assert.rejects(insert(changes), { code: 121 }, JSON.stringify(changes));
  // Una prenotazione ha al massimo un ordine in attesa o pagato.
  await assert.rejects(insert({ reservationId: paid.reservationId }), { code: 11000 });
  assert.ok(_id);
});
