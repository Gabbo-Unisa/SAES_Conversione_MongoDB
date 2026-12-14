/**
 * UC-EVT-02, flusso 3a: chi va avvisato quando cambiano data, ora o luogo. Reservation lo dice a
 * Notification, e a nessun altro.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { reservationsService } from '../helpers/reservations-service.mjs';

let service;
before(async () => {
  service = await reservationsService();
});
after(() => service?.close());

test('chi ha prenotato o comprato prima della modifica compare una volta; gli altri no', async () => {
  const sale = await service.sale({ seats: 8 });
  async function reserve(subject, seat) {
    const token = await service.buyer(subject);
    const made = await service.reserve(token, sale.id, [seat]);
    assert.equal(made.status, 201, JSON.stringify(made.body));
    return { id: made.body.id, token };
  }
  // Attiva; in pagamento; comprata (e poi di nuovo Attiva: un posto in più).
  await reserve('attiva', 'r1-s1');
  const paying = await reserve('pagante', 'r1-s2');
  assert.equal((await service.pay(paying.id, 'pagante')).status, 200);
  const bought = await reserve('compratrice', 'r1-s3');
  const { orderId } = await service.pay(bought.id, 'compratrice');
  assert.equal((await service.settle(bought.id, orderId, 'ACCETTATO')).status, 200);
  await reserve('compratrice', 'r1-s4');
  // Scaduta e annullata non si avvisano.
  const expired = await reserve('scaduta', 'r1-s5');
  await service.data.reservations.updateOne({ _id: expired.id }, [
    { $set: { createdAt: new Date(Date.now() - 2000), expiresAt: new Date(Date.now() - 1000) } },
  ]);
  const cancelled = await reserve('annullata', 'r1-s6');
  const annulled = await service.request(
    `/api/v1/reservations/${cancelled.id}/cancel`,
    cancelled.token,
    'POST',
  );
  assert.equal(annulled.status, 200, JSON.stringify(annulled.body));
  const changedAt = new Date(Date.now() + 1000).toISOString();
  // Chi prenota dopo la modifica ha già visto i dati nuovi.
  const late = await reserve('tardiva', 'r1-s7');
  await service.data.reservations.updateOne(
    { _id: late.id },
    { $set: { createdAt: new Date(Date.parse(changedAt) + 1000) } },
  );

  const path = (id = sale.id) =>
    `/internal/events/${id}/holders?before=${encodeURIComponent(changedAt)}`;
  const token = (claims = {}) =>
    service.identity.token('eventflow-notification', {
      aud: 'eventflow-reservations',
      azp: 'eventflow-notification',
      roles: ['event-holders'],
      ...claims,
    });
  const listed = await service.request(path(), await token());
  assert.equal(listed.status, 200, JSON.stringify(listed.body));
  assert.deepEqual(listed.body, { subjects: ['attiva', 'compratrice', 'pagante'] });
  assert.deepEqual((await service.request(path(randomUUID()), await token())).body, {
    subjects: [],
  });
  assert.equal(
    (await service.request(`/internal/events/${sale.id}/holders`, await token())).status,
    422,
  );

  assert.equal((await service.request(path())).status, 401);
  for (const claims of [
    { azp: 'eventflow-orders' },
    { roles: ['reservations-payment'] },
    { roles: ['admin'] },
  ])
    assert.equal((await service.request(path(), await token(claims))).status, 403);
  assert.equal((await service.request(path(), await service.buyer())).status, 403);
});
