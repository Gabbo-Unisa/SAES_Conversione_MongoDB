/**
 * La coda di Review esiste già prima che Review parta e riceve solo evento.* e ingresso.registrato:
 * ordini, pagamenti e prenotazioni non arrivano nemmeno (filtro del broker, exchange topic).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, test } from 'node:test';
import { connect } from 'amqplib';
import { declareReviewsQueue } from '../../services/reviews/dist/declare-queue.js';
import { cleanBroker } from '../helpers/broker.mjs';

const namespace = `eventflow-test-${randomUUID()}`;
after(() => cleanBroker(namespace));

test('in coda finiscono solo le date degli eventi e gli ingressi', async () => {
  const env = { AMQP_URL: process.env.AMQP_URL, MESSAGE_NAMESPACE: namespace };
  await declareReviewsQueue(env);
  // Ripetere l'installazione non dà errore.
  await declareReviewsQueue(env);
  const connection = await connect(process.env.AMQP_URL);
  try {
    const channel = await connection.createConfirmChannel();
    const received = [
      'evento.creato',
      'evento.pubblicato',
      'evento.modificato',
      'ingresso.registrato',
    ];
    const ignored = [
      'ordine.completato',
      'ordine.pagato',
      'ordine.annullato',
      'pagamento.esito',
      'prenotazione.scaduta',
      'biglietti.emessi',
      'organizzatore.registrato',
    ];
    for (const type of [...received, ...ignored])
      channel.publish(`${namespace}.events`, type, Buffer.from('{}'), { persistent: true });
    await channel.waitForConfirms();
    assert.equal((await channel.checkQueue(`${namespace}.reviews`)).messageCount, received.length);
  } finally {
    await connection.close();
  }
});
