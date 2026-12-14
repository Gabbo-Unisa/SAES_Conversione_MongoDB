/**
 * Il servizio Notification vero: riceve i messaggi da RabbitMQ (code separate), chiede a chi
 * scrivere con il suo token di servizio a Order, Reservation e Identity (finti, che controllano il
 * token), spedisce a Mailpit e pubblica l'esito degli avvisi.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { connect } from 'amqplib';
import { createApplication, TokenVerifier } from '../../packages/service-runtime/dist/index.js';
import { AppModule } from '../../services/notification/dist/app.module.js';
import { readNotificationConfig } from '../../services/notification/dist/config.js';
import { declareNotificationQueue } from '../../services/notification/dist/declare-queue.js';
import { applyMongoSchema } from '../../services/notification/dist/mongo-schema.js';
import { cleanBroker } from '../helpers/broker.mjs';
import { eventually } from '../helpers/eventually.mjs';
import { testIdentity } from '../helpers/identity.mjs';
import { mongoDatabase } from '../helpers/mongo-database.mjs';
import { completedOrder, movedEvent } from '../helpers/notification-messages.mjs';

const MAIL_API = 'http://mailpit:8025/mail/api/v1/';
const namespace = `eventflow-test-${randomUUID()}`;
const run = randomUUID();
const orderEmail = `ordine-${run}@eventflow.test`;
const holders = ['anna', 'bruno'].map((name) => `${name}-${run}`);
const emailOf = (subject) => `${subject}@eventflow.test`;
const calls = [];
let identity, others, fixture, app, connection, channel;
const early = completedOrder();

/** Order, Reservation e Identity: ognuno accetta solo il token giusto. */
async function fakeServices() {
  const service = (audience, role) => (request) =>
    new TokenVerifier(identity.issuer, audience).service(
      request.headers.authorization,
      'eventflow-notification',
      role,
    );
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://interno');
    const reply = (status, body) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    try {
      calls.push(`${request.method} ${url.pathname}`);
      if (url.pathname.endsWith('/delivery-context')) {
        await service('eventflow-orders', 'orders-delivery')(request);
        return reply(200, { email: orderEmail });
      }
      if (url.pathname.endsWith('/holders')) {
        await service('eventflow-reservations', 'event-holders')(request);
        assert.ok(Date.parse(url.searchParams.get('before')));
        return reply(200, { subjects: holders });
      }
      await service('eventflow-identity', 'users-contacts')(request);
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const { subjects } = JSON.parse(Buffer.concat(chunks).toString());
      return reply(200, {
        contacts: subjects.map((subject) => ({ subject, email: emailOf(subject) })),
      });
    } catch (error) {
      return reply(error.getStatus?.() ?? 500, {});
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(done);
      }),
  };
}

/** Pubblica come fanno gli altri servizi: sullo scambio comune, con il tipo come indirizzo. */
async function publish(envelope) {
  channel.publish(
    `${namespace}.events`,
    envelope.eventType,
    Buffer.from(JSON.stringify(envelope)),
    { messageId: envelope.eventId, persistent: true, contentType: 'application/json' },
  );
  await channel.waitForConfirms();
}

/** Le email arrivate a un indirizzo, lette da Mailpit. */
async function mailsTo(address) {
  const url = new URL('search', MAIL_API);
  url.searchParams.set('query', `to:"${address}"`);
  const { messages } = await (await fetch(url)).json();
  return Promise.all(
    (messages ?? []).map(async ({ ID }) =>
      (await fetch(new URL(`message/${ID}`, MAIL_API))).json(),
    ),
  );
}
const mailTo = async (address) =>
  (
    await eventually(
      () => mailsTo(address),
      (found) => found.length > 0,
    )
  )[0];

before(async () => {
  identity = await testIdentity();
  others = await fakeServices();
  fixture = await mongoDatabase('notification', applyMongoSchema);
  // Come all'installazione: prima la coda, poi i messaggi, e il servizio parte dopo.
  await declareNotificationQueue({ ...process.env, MESSAGE_NAMESPACE: namespace });
  connection = await connect(process.env.AMQP_URL);
  channel = await connection.createConfirmChannel();
  await publish(early);
  const config = readNotificationConfig({
    ...process.env,
    NOTIFICATION_MONGODB_URL: fixture.url,
    IDENTITY_ISSUER: identity.issuer,
    ORDERS_URL: others.origin,
    RESERVATIONS_URL: others.origin,
    IDENTITY_URL: others.origin,
    NOTIFICATION_CLIENT_SECRET: identity.serviceSecret,
    PUBLIC_ORIGIN: 'http://localhost:8080',
    MESSAGE_NAMESPACE: namespace,
    EVENTFLOW_WORKLOAD: 'combined',
  });
  app = await createApplication(AppModule.configure(config), { name: 'notification' });
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
});

after(async () => {
  await app?.close();
  await connection?.close();
  if (connection) await cleanBroker(namespace);
  await fixture?.close();
  await others?.close();
  await identity?.close();
});

test('un ordine completato prima dell’avvio riceve la sua conferma', async () => {
  const mail = await mailTo(orderEmail);
  assert.equal(mail.Subject, 'I tuoi biglietti SAES-OPS sono pronti');
  assert.equal(mail.From.Address, 'notifiche@saes-ops.test');
  assert.match(mail.Text, new RegExp(`/orders/${early.data.orderId}`));
  assert.equal(mail.MessageID, `notification-${early.data.orderId}@saes-ops.test`);
});

test('data o luogo nuovi: un avviso a ogni cliente e l’esito pubblicato per Event', async () => {
  // La coda di Event, dove arriva l'esito.
  const eventsQueue = `${namespace}.events`;
  await channel.purgeQueue(eventsQueue);
  const moved = movedEvent();
  await publish(moved);
  for (const subject of holders) {
    const mail = await mailTo(emailOf(subject));
    assert.equal(mail.Subject, 'Cambiamenti per «Concerto d’estate»');
    assert.match(mail.Text, /Arena del Mare/);
  }
  const outcome = await eventually(
    async () => {
      const found = await channel.get(eventsQueue, { noAck: true });
      if (!found) return null;
      const envelope = JSON.parse(found.content.toString());
      return envelope.eventType === 'avvisi.esito' ? envelope : null;
    },
    (envelope) => envelope !== null,
  );
  assert.deepEqual(outcome.data, {
    eventId: moved.data.eventId,
    organizerId: moved.data.organizerId,
    changeVersion: 1,
    outcome: 'INVIATO',
    recipients: 2,
    sent: 2,
  });
  assert.ok(calls.includes(`GET /internal/events/${moved.data.eventId}/holders`));
  assert.ok(calls.includes('POST /internal/users/contacts'));
});
