/** UC-ADM-03: la commissione della piattaforma, il suo storico e gli ordini già pagati. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ordersService } from '../helpers/orders-service.mjs';

const path = '/api/v1/admin/commission';
let service, admin;
before(async () => {
  service = await ordersService();
  admin = await service.buyer('amministratrice', { roles: ['admin'] });
});
after(() => service?.close());

const view = async () => (await service.request(path, admin)).body;
const change = (basisPoints, expectedVersion, token = admin) =>
  service.request(path, token, 'POST', { basisPoints, expectedVersion });

test('il 5% iniziale è la prima voce, e un riavvio non la riscrive', async () => {
  const first = await view();
  assert.deepEqual([first.basisPoints, first.version], [500, 1]);
  const [entry] = first.history;
  assert.deepEqual([entry.previousBasisPoints, entry.changedBy], [null, null]);
  const restarted = await ordersService({
    reservations: service.reservations,
    payments: service.payments,
    database: service.fixture,
    COMMISSION_PERCENT: '12',
  });
  await restarted.close();
  assert.deepEqual(await view(), first);
});

test('un’aliquota nuova vale per i pagamenti confermati dopo; i vecchi ordini non cambiano', async () => {
  const buy = async (subject) => {
    const { reservation } = await service.reserved(subject);
    const { body } = await service.start(await service.buyer(subject), reservation.id);
    return body.id;
  };
  const [before, delayed, after] = [await buy('prima'), await buy('lento'), await buy('dopo')];
  await service.deliver(service.outcome(before, 'ACCETTATO'));
  // Confermato prima del cambio, ma Order lo viene a sapere dopo.
  const slow = service.outcome(delayed, 'ACCETTATO');
  const { version } = await view();
  const changed = await change(725, version);
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const [entry] = changed.body.history;
  assert.deepEqual(
    [entry.previousBasisPoints, entry.basisPoints, entry.changedBy, entry.version],
    [500, 725, 'Ada Rossi', version + 1],
  );
  // L'ordine era già avviato: conta il momento in cui il pagamento è confermato.
  await service.deliver(service.outcome(after, 'ACCETTATO'));
  await service.deliver(slow);
  const commission = async (id) => (await service.stored(id)).commission;
  assert.deepEqual(await commission(before), {
    basisPoints: 500,
    commissionMinor: 250,
    netMinor: 4750,
  });
  assert.equal((await commission(delayed)).basisPoints, 500);
  assert.deepEqual(await commission(after), {
    basisPoints: 725,
    commissionMinor: 363,
    netMinor: 4637,
  });
});

test('valore uguale, fuori dai limiti o deciso su dati vecchi: nessuna voce nuova', async () => {
  const before = await view();
  const refusals = [
    [await change(before.basisPoints, before.version), 422, 'COMMISSION_UNCHANGED'],
    [await change(9901, before.version), 422, 'VALIDATION_FAILED'],
    [await change(-1, before.version), 422, 'VALIDATION_FAILED'],
    // Più di due decimali.
    [await change(512.5, before.version), 422, 'VALIDATION_FAILED'],
    [await change(800, before.version - 1), 409, 'COMMISSION_CHANGED'],
  ];
  for (const [{ status, body }, ...expected] of refusals)
    assert.deepEqual([status, body.code], expected, JSON.stringify(body));
  assert.deepEqual(await view(), before);
  for (const limit of [0, 9900])
    assert.equal((await change(limit, (await view()).version)).status, 200);
});

test('due amministratori insieme: uno vince, l’altro lo viene a sapere', async () => {
  const { version, history } = await view();
  const results = await Promise.all([600, 700, 800].map((value) => change(value, version)));
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409, 409]);
  assert.equal((await view()).history.length, history.length + 1);
});

test('solo l’amministratore vede e cambia la commissione, e lo storico non si cancella', async () => {
  for (const token of [
    await service.buyer('cliente'),
    await service.buyer('gestore', { roles: ['organizer'], organizer_id: 'x' }),
  ]) {
    assert.equal((await service.request(path, token)).status, 403);
    assert.equal((await change(100, 1, token)).status, 403);
  }
  assert.equal((await service.request(path)).status, 401);
  assert.equal((await service.request(path, admin, 'DELETE')).status, 404);
  assert.equal((await service.request(`${path}/1`, admin, 'PATCH', {})).status, 404);
});
