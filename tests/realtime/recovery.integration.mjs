import assert from 'node:assert/strict';
import test from 'node:test';
import { realtimeFixture, updatesStream } from '../helpers/realtime.mjs';
import { realtimeInvalidation } from '../../packages/event-contracts/dist/index.js';
import { eventually } from '../helpers/eventually.mjs';

test('cade il collegamento con RabbitMQ: le connessioni si chiudono, le API restano, la copia si ricollega', async () => {
  const fixture = await realtimeFixture();
  let stream, reconnected;
  try {
    const replica = await fixture.start(),
      path = `/api/v1/sales/${fixture.saleId}`;
    stream = await updatesStream(replica.origin + path + '/updates');
    await stream.wait('ready');
    assert.equal((await (await fetch(replica.origin + path)).json()).revision, 0);
    await replica.bus.connection.close();
    await eventually(() => stream.closed, Boolean);
    // Mentre la copia è scollegata, l'avviso si perde: il browser rilegge comunque i dati.
    fixture.bump();
    await fixture.publish(realtimeInvalidation('booking', { scope: 'sale', id: fixture.saleId }));
    const snapshot = await fetch(replica.origin + path);
    assert.equal(snapshot.status, 200);
    assert.equal((await snapshot.json()).revision, 1);
    await eventually(() => replica.bus.ready, Boolean);
    reconnected = await updatesStream(replica.origin + path + '/updates');
    await reconnected.wait('ready');
    assert.equal(reconnected.frames.filter((frame) => frame.kind === 'changed').length, 0);
    // La nuova coda della copia riceve di nuovo gli avvisi.
    fixture.bump();
    await fixture.publish(realtimeInvalidation('booking', { scope: 'sale', id: fixture.saleId }));
    await reconnected.wait('changed');
    assert.equal((await (await fetch(replica.origin + path)).json()).revision, 2);
  } finally {
    await stream?.close();
    await reconnected?.close();
    await fixture.close();
  }
});

test('si ferma il consumatore: nuove connessioni rifiutate (503) senza bloccare le API, poi si riparte', async () => {
  const fixture = await realtimeFixture();
  let stream, reconnected;
  try {
    const replica = await fixture.start(),
      path = `/api/v1/sales/${fixture.saleId}`;
    stream = await updatesStream(replica.origin + path + '/updates');
    await stream.wait('ready');
    await replica.bus.channel.close();
    assert.equal(replica.bus.ready, false);
    const unavailable = await fetch(replica.origin + path + '/updates');
    assert.equal(unavailable.status, 503);
    await unavailable.body.cancel();
    await eventually(() => stream.closed, Boolean);
    const snapshot = await fetch(replica.origin + path);
    assert.equal(snapshot.status, 200);
    await snapshot.body.cancel();
    await eventually(() => replica.bus.ready, Boolean);
    reconnected = await updatesStream(replica.origin + path + '/updates');
    await reconnected.wait('ready');
    fixture.bump();
    await fixture.publish(realtimeInvalidation('booking', { scope: 'sale', id: fixture.saleId }));
    await reconnected.wait('changed');
    assert.equal((await (await fetch(replica.origin + path)).json()).revision, 1);
  } finally {
    await stream?.close();
    await reconnected?.close();
    await fixture.close();
  }
});
