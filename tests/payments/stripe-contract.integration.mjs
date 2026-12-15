/**
 * Stripe in modalità test: il servizio Payment vero contro un finto server che risponde come
 * Stripe. Le prove con Stripe vero si fanno a mano (docs/STRIPE.md).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { readPaymentsConfig } from '../../services/payments/dist/config.js';
import {
  ProviderMismatch,
  ProviderUnavailable,
} from '../../services/payments/dist/providers/provider.js';
import { StripePaymentProvider } from '../../services/payments/dist/providers/stripe.js';
import { ProcessWebhooks } from '../../services/payments/dist/webhooks/process.js';
import { paymentsService } from '../helpers/payments-service.mjs';
import { stripeContract } from '../helpers/stripe-contract.mjs';

// Registrazione di una risposta vera di Stripe, senza dati personali.
const recorded = JSON.parse(
  readFileSync(new URL('./fixtures/stripe-sandbox-contract.json', import.meta.url), 'utf8'),
);
let stripe, provider, service;
before(async () => {
  stripe = await stripeContract();
  provider = new StripePaymentProvider(stripe.secret, stripe.signingSecret, stripe.client);
  service = await paymentsService({
    provider,
    PAYMENT_PROVIDER: 'stripe',
    STRIPE_SECRET_KEY: stripe.secret,
    STRIPE_PUBLISHABLE_KEY: 'pk_test_synthetic',
    STRIPE_WEBHOOK_SECRET: stripe.signingSecret,
  });
});
beforeEach(() => stripe.reset());
after(async () => {
  await service?.close();
  await stripe?.close();
});

const input = () => ({
  orderId: randomUUID(),
  attemptId: randomUUID(),
  amountMinor: 1500,
  currency: 'EUR',
});

test('la richiesta a Stripe: versione, metodi, importo del server e chiave sempre uguale', async () => {
  const order = input();
  const first = await provider.create(order);
  assert.deepEqual(await provider.create(order), first);
  assert.equal(first.status, 'requires_action');
  const requests = stripe.state.requests.slice(-2);
  assert.equal(requests[0].key, `eventflow:payment:${order.attemptId}`);
  assert.equal(requests[1].key, requests[0].key);
  assert.equal(requests[0].version, recorded.apiVersion);
  assert.equal(requests[0].fields.amount, '1500');
  assert.equal(requests[0].fields.currency, 'eur');
  assert.deepEqual(
    Object.entries(requests[0].fields)
      .filter(([name]) => name.startsWith('allowed_payment_method_types'))
      .map(([, value]) => value),
    ['card', 'paypal'],
  );
  assert.equal(requests[0].fields.capture_method, 'automatic');
  assert.equal(requests[0].fields['metadata[orderId]'], order.orderId);
});

test('si accettano solo carta e PayPal, importo completo e modalità test', async () => {
  const { id } = await provider.create(input());
  const refused = async (changes, error = ProviderMismatch) => {
    const payment = stripe.payment(id);
    const original = { ...payment };
    Object.assign(payment, changes);
    await assert.rejects(provider.retrieve(id), error);
    Object.assign(payment, original);
  };
  stripe.payment(id).payment_method_types = ['paypal'];
  assert.equal((await provider.retrieve(id)).id, id);
  await refused({ payment_method_types: ['card', 'klarna'] });
  await refused({ payment_method_types: [] });
  await refused({ status: 'succeeded', amount_received: 1 });
  await refused({ livemode: true });
  await refused({ currency: 'usd' });
  await refused({ metadata: {} });
  stripe.state.failRequest = true;
  await assert.rejects(provider.retrieve(id), ProviderUnavailable);
});

test('un pagamento riuscito ha la stessa forma di quello registrato da Stripe vero', async () => {
  const { id } = await provider.create(input());
  stripe.succeed(id);
  const payment = stripe.payment(id);
  assert.equal((await provider.retrieve(id)).status, 'succeeded');
  assert.deepEqual(
    {
      object: payment.object,
      livemode: payment.livemode,
      currency: payment.currency,
      status: payment.status,
      captureMethod: payment.capture_method,
      paymentMethodTypes: payment.payment_method_types,
      amountMatchesReceived: payment.amount === payment.amount_received,
      metadataKeys: Object.keys(payment.metadata).sort(),
    },
    recorded.payment,
  );
});

test('il cliente riceve solo la chiave pubblica e il codice del suo pagamento', async () => {
  const order = await service.payable();
  const { body } = await service.status(order);
  assert.equal(body.canPay, true);
  assert.equal(body.publishableKey, 'pk_test_synthetic');
  assert.match(body.clientSecret, /^synthetic-/);
  assert.equal(JSON.stringify(body).includes(stripe.secret), false);
  assert.equal(JSON.stringify(body).includes(stripe.signingSecret), false);
  const stranger = { ...order, token: await service.buyer('un-altro-cliente') };
  assert.equal((await service.status(stranger)).status, 404);
  // Scegliere l'esito si può solo con il pagamento simulato.
  assert.equal((await service.confirm(order, 'success')).status, 404);
});

test('carta rifiutata: il pagamento si chiude su Stripe e l’esito è Rifiutato (6b)', async () => {
  const order = await service.payable();
  const { providerPaymentId: id } = await service.stored(order);
  // Finché il cliente non ha provato, «requires_payment_method» vuol dire solo «da pagare».
  await service.process(order);
  assert.equal((await service.stored(order)).state, 'DA_PAGARE');
  stripe.payment(id).last_payment_error = { type: 'card_error', code: 'card_declined' };
  await service.process(order);
  assert.equal(stripe.payment(id).status, 'canceled');
  assert.equal((await service.stored(order)).state, 'RIFIUTATO');
  const outcomes = await service.messages(order.orderId);
  assert.deepEqual(
    outcomes.map(({ data }) => data.outcome),
    ['RIFIUTATO'],
  );
});

test('se Stripe non riesce a chiudere il pagamento, nessun esito finché non è certo', async () => {
  const order = await service.payable();
  const { providerPaymentId: id } = await service.stored(order);
  stripe.payment(id).last_payment_error = { type: 'card_error', code: 'card_declined' };
  stripe.state.failCancel = true;
  for (let i = 0; i < 2; i++) {
    await service.process(order);
    // Su Stripe si può ancora pagare: dire «rifiutato» adesso libererebbe la prenotazione.
    assert.equal((await service.stored(order)).state, 'DA_PAGARE');
    assert.deepEqual(await service.messages(order.orderId), []);
  }
  stripe.state.failCancel = false;
  await service.process(order);
  assert.equal(stripe.payment(id).status, 'canceled');
  assert.equal((await service.stored(order)).state, 'RIFIUTATO');
  assert.equal((await service.messages(order.orderId)).length, 1);
});

test('una seconda carta accettata mentre si chiudeva il rifiuto: vale il pagamento', async () => {
  const order = await service.payable();
  const { providerPaymentId: id } = await service.stored(order);
  stripe.payment(id).last_payment_error = { type: 'card_error', code: 'card_declined' };
  // Stripe rifiuta la chiusura perché nel frattempo il pagamento è riuscito.
  stripe.state.onCancel = () => stripe.succeed(id);
  await service.process(order);
  assert.equal((await service.stored(order)).state, 'ACCETTATO');
  const [outcome] = await service.messages(order.orderId);
  assert.equal(outcome.data.outcome, 'ACCETTATO');
});

const event = (id, overrides = {}) => ({
  id: `evt_${randomUUID().replaceAll('-', '')}`,
  object: 'event',
  livemode: false,
  type: 'payment_intent.succeeded',
  data: { object: { ...stripe.payment(id) } },
  ...overrides,
});
const send = (raw, signature = stripe.sign(raw)) =>
  fetch(`${service.origin}/api/v1/webhooks/stripe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': signature },
    body: raw,
  });

test('notifiche: contano la firma sul testo esatto, l’ora e la modalità test', async () => {
  const { id } = await provider.create(input());
  const payload = JSON.stringify(event(id), null, 2);
  const status = async (...args) => (await send(...args)).status;
  assert.equal(await status(payload, 'forged'), 400);
  assert.equal(await status(payload + ' ', stripe.sign(payload)), 400);
  const old = Math.floor(Date.now() / 1000) - 600;
  assert.equal(await status(payload, stripe.sign(payload, old)), 400);
  assert.equal(await status(JSON.stringify(event(id, { livemode: true }))), 400);
  assert.equal(await status(JSON.stringify(event(id, { account: 'acct_untrusted' }))), 400);
  // Firmata ma su un altro argomento: si risponde di sì, così Stripe non la rimanda, e si ignora.
  assert.equal(await status(JSON.stringify(event(id, { type: 'customer.created' }))), 200);
  assert.equal(await service.data.webhooks.countDocuments(), 0);

  const repeated = await Promise.all(Array.from({ length: 12 }, () => status(payload)));
  assert.ok(repeated.every((value) => value === 200));
  const saved = await service.data.webhooks.find().toArray();
  assert.equal(saved.length, 1);
  assert.equal(JSON.stringify(saved).includes('synthetic-'), false);
  const changed = JSON.parse(payload);
  changed.data.object.id = 'pi_different';
  assert.equal(await status(JSON.stringify(changed)), 400);

  // Un pagamento che non conosciamo si mette da parte, senza inventare un ordine pagato.
  await service.app.get(ProcessWebhooks).run();
  const receipt = await service.data.webhooks.findOne();
  assert.equal(receipt.reviewCode, 'UNKNOWN_OR_MISMATCHED_PAYMENT');
  assert.ok(receipt.processedAt);
});

test('una notifica sveglia il tentativo, ma lo stato si legge da Stripe', async () => {
  const order = await service.payable();
  const { providerPaymentId: id } = await service.stored(order);
  const webhooks = service.app.get(ProcessWebhooks);
  // La notifica dice «riuscito», Stripe dice ancora «da pagare»: non vale la notifica.
  assert.equal((await send(JSON.stringify(event(id)))).status, 200);
  await webhooks.run();
  assert.equal(await service.processor.run(order.attemptId), true);
  assert.equal((await service.stored(order)).state, 'DA_PAGARE');

  stripe.succeed(id);
  assert.equal((await send(JSON.stringify(event(id)))).status, 200);
  await webhooks.run();
  assert.equal(await service.processor.run(order.attemptId), true);
  assert.equal((await service.stored(order)).state, 'ACCETTATO');
  assert.equal((await service.messages(order.orderId)).length, 1);
});

test('Stripe irraggiungibile: la notifica si riprova, poi si mette da parte', async () => {
  const { id } = await provider.create(input());
  const body = event(id);
  assert.equal((await send(JSON.stringify(body))).status, 200);
  stripe.state.failRequest = true;
  const webhooks = service.app.get(ProcessWebhooks);
  const again = { $set: { nextRunAt: new Date(0) } };
  for (let failures = 1; failures <= 8; failures++) {
    await service.data.webhooks.updateOne({ _id: body.id }, again);
    await webhooks.run();
    const saved = await service.data.webhooks.findOne({ _id: body.id });
    assert.equal(saved.failures, failures);
    assert.equal(saved.reviewCode, failures < 8 ? null : 'RETRY_LIMIT');
  }
});

test('importi sotto il minimo di Stripe, chiavi vere e configurazione incompleta: rifiutati', async () => {
  const small = await service.start(service.input({ amountMinor: 49 }));
  assert.equal(small.status, 422);
  assert.equal(small.body.code, 'PAYMENT_AMOUNT_UNSUPPORTED');

  const base = {
    ...process.env,
    PAYMENTS_MONGODB_URL: 'mongodb://esempio/prova',
    IDENTITY_ISSUER: 'http://127.0.0.1:1',
    PAYMENT_PROVIDER: 'stripe',
    STRIPE_SECRET_KEY: stripe.secret,
    STRIPE_WEBHOOK_SECRET: stripe.signingSecret,
    STRIPE_PUBLISHABLE_KEY: 'pk_test_synthetic',
  };
  assert.equal(readPaymentsConfig(base).PAYMENT_PROVIDER, 'stripe');
  assert.throws(() => readPaymentsConfig({ ...base, STRIPE_SECRET_KEY: 'sk_live_forbidden' }));
  assert.throws(() => readPaymentsConfig({ ...base, STRIPE_WEBHOOK_SECRET: '' }));
});

test('Stripe e pagamento simulato insieme: il metodo si sceglie a ogni tentativo', async () => {
  const token = await service.buyer('due-metodi');
  const methods = await service.request('/api/v1/payment-methods', token);
  assert.deepEqual(methods.body, { methods: ['stripe', 'fake'], preferred: 'stripe' });

  // Senza scelta vale Stripe, che è il metodo proposto.
  const proposed = await service.payable();
  assert.equal((await service.stored(proposed)).provider, 'stripe');
  const stripeStatus = await service.status(proposed);
  assert.deepEqual(
    [stripeStatus.body.provider, stripeStatus.body.canPay, stripeStatus.body.publishableKey],
    ['stripe', true, 'pk_test_synthetic'],
  );

  // Un altro tentativo sceglie il pagamento simulato: Stripe non viene toccato.
  const before = stripe.state.requests.length;
  const simulated = await service.payable({ method: 'fake' });
  assert.equal(stripe.state.requests.length, before);
  assert.equal((await service.stored(simulated)).provider, 'fake');
  const fakeStatus = await service.status(simulated);
  assert.deepEqual(
    [fakeStatus.body.provider, fakeStatus.body.canPay, fakeStatus.body.publishableKey],
    ['fake', true, null],
  );
  assert.equal((await service.confirm(simulated, 'success')).status, 202);
  await service.process(simulated);
  assert.equal((await service.stored(simulated)).state, 'ACCETTATO');
  // Il pulsante del simulato non vale per un pagamento di Stripe.
  assert.equal((await service.confirm(proposed, 'success')).status, 404);

  // Lo stesso ordine non cambia metodo a metà: una richiesta ripetuta ritrova il tentativo di prima.
  const { orderId, attemptId, buyerSubject, amountMinor, currency, deadline } = proposed;
  const switched = await service.start({
    orderId,
    buyerSubject,
    amountMinor,
    currency,
    deadline,
    method: 'fake',
  });
  assert.equal(switched.status, 200, JSON.stringify(switched.body));
  assert.equal(switched.body.attemptId, attemptId);
  assert.equal((await service.stored(proposed)).provider, 'stripe');
  assert.equal(await service.data.attempts.countDocuments({ orderId }), 1);
});
