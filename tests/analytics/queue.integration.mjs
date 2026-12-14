/** La coda di Analytics esiste già prima che Analytics parta: nessun annuncio va perso. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { connect } from 'amqplib';
import { declareAnalyticsQueue } from '../../services/analytics/dist/declare-queue.js';
import { cleanBroker } from '../helpers/broker.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
after(() => cleanBroker(namespace));

test('quello che si pubblica dopo l’installazione aspetta Analytics in coda', async () => {
  const env = { AMQP_URL: process.env.AMQP_URL, MESSAGE_NAMESPACE: namespace };
  await declareAnalyticsQueue(env);
  // Ripetere l'installazione non dà errore.
  await declareAnalyticsQueue(env);
  const connection = await connect(process.env.AMQP_URL);
  try {
    const channel = await connection.createConfirmChannel();
    for (const type of ['ordine.completato', 'evento.pubblicato', 'ingresso.registrato'])
      channel.publish(`${namespace}.events`, type, Buffer.from('{}'), { persistent: true });
    await channel.waitForConfirms();
    assert.equal((await channel.checkQueue(`${namespace}.analytics`)).messageCount, 3);
  } finally {
    await connection.close();
  }
});
