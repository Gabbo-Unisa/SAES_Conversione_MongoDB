/**
 * Il servizio Payment vero, su un database MongoDB temporaneo. Le richieste di Order si fanno con
 * il suo token; i controlli dei tentativi li fa partire il test con `process`, oppure il servizio da
 * solo se c'è un `namespace` (allora partono anche i lavori di RabbitMQ). Con `provider` si usa un
 * altro provider di pagamento (per esempio Stripe contro un finto server).
 */
import { randomUUID } from 'node:crypto';
import { createApplication } from '../../packages/service-runtime/dist/index.js';
import { message } from '../../packages/event-contracts/dist/index.js';
import { AppModule } from '../../services/payments/dist/app.module.js';
import { ProcessAttempt } from '../../services/payments/dist/attempts/process.js';
import { collections } from '../../services/payments/dist/collections.js';
import { PaymentProviders } from '../../services/payments/dist/providers/registry.js';
import { readPaymentsConfig } from '../../services/payments/dist/config.js';
import { PaymentMessages } from '../../services/payments/dist/messages.js';
import { applyMongoSchema } from '../../services/payments/dist/mongo-schema.js';
import { jsonRequest, testIdentity } from './identity.mjs';
import { mongoDatabase } from './mongo-database.mjs';

export async function paymentsService({
  namespace,
  identity: given,
  provider,
  database,
  ...overrides
} = {}) {
  const identity = given ?? (await testIdentity());
  let fixture, app;
  async function close() {
    try {
      await app?.close();
    } finally {
      if (!database) await fixture?.close();
      if (!given) await identity.close();
    }
  }
  try {
    fixture = database ?? (await mongoDatabase('payments', applyMongoSchema));
    const config = readPaymentsConfig({
      ...process.env,
      PAYMENTS_MONGODB_URL: fixture.url,
      IDENTITY_ISSUER: identity.issuer,
      PAYMENT_PROVIDER: 'fake',
      // Le chiavi di Stripe dell'ambiente non entrano nei test: chi le vuole le passa in `overrides`.
      STRIPE_SECRET_KEY: '',
      STRIPE_PUBLISHABLE_KEY: '',
      STRIPE_WEBHOOK_SECRET: '',
      EVENTFLOW_WORKLOAD: namespace ? 'combined' : 'http',
      MESSAGE_NAMESPACE: namespace ?? `eventflow-test-${randomUUID()}`,
      ...overrides,
    });
    const module = AppModule.configure(config);
    if (provider)
      module.providers.find((item) => item.provide === 'PAYMENT_PROVIDER').useFactory = () =>
        provider;
    app = await createApplication(module, { name: 'payments', rawBody: true });
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const { db } = fixture;
    const data = collections(db);
    const processor = app.get(ProcessAttempt);
    const request = (...args) => jsonRequest(origin, ...args);
    const buyer = (subject) =>
      identity.token(subject, { aud: 'eventflow-payments', roles: ['customer'] });
    const service = () =>
      identity.token('eventflow-orders', {
        aud: 'eventflow-payments',
        azp: 'eventflow-orders',
        roles: ['payments-start'],
      });
    const input = (changes = {}) => ({
      orderId: randomUUID(),
      buyerSubject: `cliente-${randomUUID()}`,
      amountMinor: 5000,
      currency: 'EUR',
      deadline: new Date(Date.now() + 120_000).toISOString(),
      ...changes,
    });
    const start = async (body) =>
      request('/internal/payment-attempts', await service(), 'POST', body);

    return {
      app,
      db,
      data,
      fixture,
      identity,
      origin,
      processor,
      provider: app.get('PAYMENT_PROVIDER'),
      providers: app.get(PaymentProviders),
      request,
      buyer,
      service,
      input,
      start,
      close,
      /** Un ordine con il pagamento già aperto presso il provider: il cliente può pagare. */
      async payable(changes) {
        const body = input(changes);
        const { body: attempt } = await start(body);
        await processor.run(attempt.attemptId);
        return { ...body, attemptId: attempt.attemptId, token: await buyer(body.buyerSubject) };
      },
      status: (order) => request(`/api/v1/orders/${order.orderId}/payment-status`, order.token),
      confirm: (order, outcome) =>
        request(
          `/api/v1/orders/${order.orderId}/payment-attempt/fake-confirm`,
          order.token,
          'POST',
          { outcome },
        ),
      stored: (order) => data.attempts.findOne({ _id: order.attemptId }),
      /** Ricontrolla subito il tentativo, come farebbe il servizio al prossimo giro. */
      async process(order) {
        await processor.wake(order.attemptId);
        return processor.run(order.attemptId);
      },
      /** Porta nel passato il tempo massimo di attesa dell'esito. */
      deadlineAt: (order, deadline = new Date(Date.now() - 1)) =>
        data.attempts.updateOne({ _id: order.attemptId }, { $set: { deadline } }),
      cancelled: (orderId, reason = 'TEMPO_SCADUTO') =>
        message('orders', 'ordine.annullato', orderId, 1, {
          orderId,
          reservationId: randomUUID(),
          eventId: randomUUID(),
          reason,
        }),
      deliver: (event) => app.get(PaymentMessages).handle(event),
      messages: (orderId, eventType = 'pagamento.esito') =>
        db
          .collection('outbox')
          .find({ 'envelope.aggregateId': orderId, 'envelope.eventType': eventType })
          .map((item) => item.envelope)
          .toArray(),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
