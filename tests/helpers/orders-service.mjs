/**
 * Il servizio Order vero, con il servizio Reservation vero e un finto Payment che registra le
 * richieste ricevute (oppure quello vero, con `payments`). I messaggi degli altri servizi si
 * consegnano con `deliver`; con `namespace` viaggiano davvero su RabbitMQ.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createApplication } from '../../packages/service-runtime/dist/index.js';
import { message, startPaymentInput } from '../../packages/event-contracts/dist/index.js';
import { AppModule } from '../../services/orders/dist/app.module.js';
import { collections } from '../../services/orders/dist/collections.js';
import { readOrdersConfig } from '../../services/orders/dist/config.js';
import { OrderMessages } from '../../services/orders/dist/messages.js';
import { applyMongoSchema } from '../../services/orders/dist/mongo-schema.js';
import { StaleOrders } from '../../services/orders/dist/purchase/stale-orders.js';
import { jsonRequest } from './identity.mjs';
import { mongoDatabase } from './mongo-database.mjs';
import { customer, reservationsService, seenEvent } from './reservations-service.mjs';

/** Finto Payment: apre un tentativo per ordine, oppure risponde come vuole il test. */
async function fakePayments() {
  const attempts = new Map();
  // `before`: che cosa succede mentre Payment lavora; può decidere lui la risposta.
  const state = { status: 200, before: null };
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    response.setHeader('content-type', 'application/json');
    const status = (await state.before?.()) ?? state.status;
    if (status !== 200 || request.url !== '/internal/payment-attempts') {
      response.writeHead(status === 200 ? 404 : status);
      return response.end(JSON.stringify({ code: 'NON_DISPONIBILE', message: 'Prova' }));
    }
    assert.match(request.headers.authorization ?? '', /^Bearer /);
    const input = startPaymentInput.parse(JSON.parse(Buffer.concat(chunks).toString()));
    const attempt = attempts.get(input.orderId) ?? { attemptId: randomUUID(), input, calls: 0 };
    attempt.calls++;
    attempts.set(input.orderId, attempt);
    response.end(JSON.stringify({ attemptId: attempt.attemptId, orderId: input.orderId }));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    attempts,
    state,
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((done) => server.close(done)),
  };
}

export async function ordersService({
  reservations: given,
  payments: givenPayments,
  namespace,
  database,
  ...overrides
} = {}) {
  let reservations, payments, fixture, app;
  async function close() {
    try {
      await app?.close();
    } finally {
      if (!givenPayments) await payments?.close();
      if (!database) await fixture?.close();
      if (!given) await reservations?.close();
    }
  }
  try {
    reservations = given ?? (await reservationsService());
    payments = givenPayments ?? (await fakePayments());
    fixture = database ?? (await mongoDatabase('orders', applyMongoSchema));
    const { identity } = reservations;
    const config = readOrdersConfig({
      ...process.env,
      ORDERS_MONGODB_URL: fixture.url,
      IDENTITY_ISSUER: identity.issuer,
      ORDERS_CLIENT_SECRET: identity.serviceSecret,
      ORDERS_CONTACT_KEY: 'c'.repeat(64),
      RESERVATIONS_URL: reservations.origin,
      PAYMENTS_URL: payments.url ?? payments.origin,
      EVENTFLOW_WORKLOAD: namespace ? 'combined' : 'http',
      MESSAGE_NAMESPACE: namespace ?? `eventflow-test-${randomUUID()}`,
      ...overrides,
    });
    app = await createApplication(AppModule.configure(config), { name: 'orders' });
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const { db } = fixture;
    const data = collections(db);
    const request = (...args) => jsonRequest(origin, ...args);
    const messages = app.get(OrderMessages);

    return {
      app,
      db,
      data,
      fixture,
      identity,
      origin,
      payments,
      request,
      reservations,
      staleOrders: app.get(StaleOrders),
      close,
      buyer: (subject, claims = {}) =>
        identity.token(subject, {
          ...customer,
          email: `${subject}@esempio.it`,
          given_name: 'Ada',
          family_name: 'Rossi',
          ...claims,
        }),
      /** Vendita nuova con due posti prenotati dal cliente. */
      async reserved(subject, seats = ['r1-s1', 'r1-s2'], options = {}) {
        const sale = options.sale ?? (await reservations.sale(options));
        const token = await reservations.buyer(subject);
        const { status, body } = await reservations.reserve(token, sale.id, seats);
        assert.equal(status, 201, JSON.stringify(body));
        return { sale, reservation: body };
      },
      /** «Vai al pagamento», confermando la data e il luogo che la pagina mostra adesso. */
      async start(token, reservationId, key = randomUUID(), target = origin, event, method) {
        const reservation = await reservations.stored(reservationId);
        const seen = event ?? (await reservations.event(reservation?.eventId));
        return jsonRequest(
          target,
          '/api/v1/orders',
          token,
          'POST',
          { reservationId, event: seenEvent(seen), ...(method ? { method } : {}) },
          key,
        );
      },
      stored: (id) => data.orders.findOne({ _id: id }),
      deliver: (event) => messages.handle(event),
      /** L'esito come lo pubblica Payment, per un ordine già avviato. */
      outcome(orderId, outcome, changes = {}) {
        const attempt = payments.attempts.get(orderId);
        assert.ok(attempt, 'Payment non ha ricevuto questo ordine');
        return message('payments', 'pagamento.esito', orderId, 1, {
          orderId,
          attemptId: attempt.attemptId,
          outcome,
          provider: 'fake',
          providerPaymentId: `fake_${attempt.attemptId}`,
          buyerSubject: attempt.input.buyerSubject,
          amountMinor: attempt.input.amountMinor,
          currency: attempt.input.currency,
          verifiedAt: new Date().toISOString(),
          ...changes,
        });
      },
      issued: (order, changes = {}) =>
        message('tickets', 'biglietti.emessi', order._id, 1, {
          orderId: order._id,
          eventId: order.eventId,
          organizerId: order.organizerId,
          ticketCount: order.items.length,
          issuedAt: new Date().toISOString(),
          ...changes,
        }),
      messages: (aggregateId, eventType) =>
        db
          .collection('outbox')
          .find({ 'envelope.aggregateId': aggregateId, 'envelope.eventType': eventType })
          .map((item) => item.envelope)
          .toArray(),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
