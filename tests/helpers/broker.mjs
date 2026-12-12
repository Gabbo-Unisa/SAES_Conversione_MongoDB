import { connect } from 'amqplib';
import { retryDelays } from '../../packages/messaging/dist/index.js';

export async function cleanBroker(namespace) {
  if (!/^eventflow-test-[a-f0-9-]{36}$/.test(namespace))
    throw new Error('Only isolated test queues may be removed');
  const connection = await connect(process.env.AMQP_URL);
  try {
    const channel = await connection.createChannel();
    for (const consumer of [
      'events',
      'identity',
      'booking',
      'payments',
      'tickets',
      'statistics',
      // Coda comune del tempo reale di prima del passo 3: resta nell'elenco per i vecchi test.
      'realtime',
      'booking-refunds',
      'ticket-refunds',
      'payment-refunds',
      // Code del catalogo di prima del passo 4b: restano nell'elenco per i vecchi test.
      'catalog',
      'catalog-refunds',
    ]) {
      const queue = `${namespace}.${consumer}`;
      for (const name of [
        queue,
        `${queue}.dlq`,
        ...retryDelays.map((delay) => `${queue}.retry.${delay}`),
      ])
        await channel.deleteQueue(name);
    }
    await channel.deleteExchange(`${namespace}.events`);
  } finally {
    await connection.close();
  }
}
