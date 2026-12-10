import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { connect } from 'amqplib';
import { realtimeFixture, updatesStream } from '../helpers/realtime.mjs';
import { identityRequest } from '../helpers/identity-live.mjs';
import { realtimeInvalidation, commerceRoutes } from '../../packages/event-contracts/dist/index.js';
import { Broker } from '../../packages/messaging/dist/index.js';
import { eventually } from '../helpers/eventually.mjs';

/** La coda esiste? checkQueue chiude il canale se non c'è, quindi un collegamento per domanda. */
async function queueExists(name) {
  const connection = await connect(process.env.AMQP_URL);
  try {
    const channel = await connection.createChannel();
    channel.on('error', () => {});
    return await channel.checkQueue(name).then(
      () => true,
      () => false,
    );
  } finally {
    await connection.close().catch(() => {});
  }
}

test('ogni copia del BFF ha la sua coda: un avviso arriva a tutte le copie, solo a chi interessa', async () => {
  const fixture = await realtimeFixture();
  const streams = [];
  try {
    // La vecchia coda comune del tempo reale (prima del passo 3) sparisce all'avvio.
    const legacy = `${fixture.namespace}.realtime`;
    const setup = await connect(process.env.AMQP_URL);
    await (await setup.createChannel()).assertQueue(legacy, { durable: true });
    await setup.close();
    const first = await fixture.start(),
      second = await fixture.start();
    assert.equal(await queueExists(legacy), false);
    const path = `/api/v1/sales/${fixture.saleId}/updates`;
    streams.push(
      await updatesStream(first.origin + path),
      await updatesStream(second.origin + path),
    );
    for (const stream of streams) {
      assert.equal(stream.response.status, 200);
      assert.match(stream.response.headers.get('content-type'), /text\/event-stream/);
      await stream.wait('ready');
    }
    await fixture.publish(realtimeInvalidation('booking', { scope: 'sale', id: randomUUID() }));
    await fixture.publish(realtimeInvalidation('booking', { scope: 'sale', id: fixture.saleId }));
    for (const stream of streams) {
      await stream.wait('changed');
      assert.equal(stream.frames.filter((frame) => frame.kind === 'changed').length, 1);
      assert.ok(stream.frames.every((frame) => Object.keys(frame).join() === 'kind'));
    }
    await streams[0].close();
    await eventually(
      () => first.hub.snapshot().active,
      (n) => n === 0,
    );
    const replacement = await updatesStream(first.origin + path);
    streams.push(replacement);
    await replacement.wait('ready');
    assert.equal(replacement.frames.filter((frame) => frame.kind === 'changed').length, 0);
    assert.equal((await fetch(first.origin + '/health/ready')).status, 200);
  } finally {
    for (const stream of streams) await stream.close();
    await fixture.close();
  }
});

test('un avviso senza copie del BFF collegate non blocca chi lo pubblica', async () => {
  const fixture = await realtimeFixture();
  const broker = new Broker({
    url: process.env.AMQP_URL,
    namespace: fixture.namespace,
    consumer: 'tickets',
    routes: commerceRoutes,
  });
  try {
    await broker.open(async () => {});
    // Nessuna copia del BFF: l'avviso non ha code di destinazione, ma la pubblicazione riesce.
    await broker.publish(realtimeInvalidation('tickets', { scope: 'order', id: randomUUID() }));
  } finally {
    await broker.close();
    await fixture.close();
  }
});

test('connessioni private: proprietario, permessi dell’organizzatore, origine e massimo per persona su tutte le copie', async () => {
  const fixture = await realtimeFixture();
  const streams = [];
  try {
    const first = await fixture.start(),
      second = await fixture.start();
    const owner = await fixture.session('owner'),
      outsider = await fixture.session('outsider'),
      manager = await fixture.session('manager');
    const path = `/api/v1/orders/${fixture.orderId}/updates`;
    assert.equal((await fetch(first.origin + path)).status, 401);
    assert.equal(
      (await fetch(first.origin + path, { headers: { cookie: outsider.cookie } })).status,
      404,
    );
    assert.equal(
      (
        await fetch(first.origin + path, {
          headers: { cookie: owner.cookie, origin: 'https://foreign.test' },
        })
      ).status,
      403,
    );
    // Massimo 2 connessioni per persona (REALTIME_USER_CONNECTIONS), contate su MongoDB: la
    // terza è rifiutata anche se arriva a un'altra copia.
    for (const replica of [first, second]) {
      const stream = await updatesStream(replica.origin + path, { cookie: owner.cookie });
      streams.push(stream);
      assert.equal(stream.response.status, 200);
      await stream.wait('ready');
    }
    assert.equal(
      (await fetch(second.origin + path, { headers: { cookie: owner.cookie } })).status,
      429,
    );
    const organizerPath = `/api/v1/organizations/${fixture.organizationId}/events/${fixture.saleId}/orders/updates`;
    const organizer = await updatesStream(second.origin + organizerPath, {
      cookie: manager.cookie,
    });
    streams.push(organizer);
    assert.equal(organizer.response.status, 200);
    await organizer.wait('ready');
    fixture.revokeManager();
    await eventually(() => organizer.closed, Boolean);
    // Uscita: Identity chiude la sessione. Ogni copia del BFF tiene la sessione in memoria al
    // massimo un minuto, quindi entro un minuto si chiudono le connessioni di tutte le copie.
    const signedOut = await identityRequest('/sign-out', { cookie: owner.cookie, body: {} });
    assert.equal(signedOut.status, 200);
    await eventually(() => streams.slice(0, 2).every((stream) => stream.closed), Boolean, 75_000);
    await eventually(
      () => first.hub.snapshot().active + second.hub.snapshot().active,
      (n) => n === 0,
    );
    assert.equal(
      (await fetch(second.origin + path, { headers: { cookie: owner.cookie } })).status,
      401,
    );
  } finally {
    for (const stream of streams) await stream.close();
    await fixture.close();
  }
});
