/** Un finto server che risponde come Stripe, per provare Payment senza rete e senza un account. */
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../services/payments/package.json', import.meta.url));
export const Stripe = require('stripe');

export async function stripeContract() {
  const secret = `sk_test_${randomBytes(16).toString('hex')}`;
  const signingSecret = `whsec_${randomBytes(16).toString('hex')}`;
  const payments = new Map();
  // `failCancel`: Stripe risponde, ma la chiusura di un pagamento non riesce.
  const state = { requests: [], failRequest: false, failCancel: false, onCancel: null };
  const failedKeys = new Set();

  function create(fields, key) {
    // Come Stripe: la stessa chiave ritrova il pagamento già creato.
    const known = [...payments.values()].find((payment) => payment.key === key);
    if (known) return known.value;
    const value = {
      id: `pi_${randomBytes(12).toString('hex')}`,
      object: 'payment_intent',
      livemode: false,
      amount: Number(fields.amount),
      amount_received: 0,
      currency: fields.currency,
      capture_method: fields.capture_method,
      payment_method_types: ['card'],
      status: 'requires_payment_method',
      last_payment_error: null,
      client_secret: `synthetic-${randomBytes(8).toString('hex')}`,
      metadata: {
        application: fields['metadata[application]'],
        orderId: fields['metadata[orderId]'],
        attemptId: fields['metadata[attemptId]'],
      },
    };
    payments.set(value.id, { key, value });
    return value;
  }

  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const fields = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()));
    const key = request.headers['idempotency-key'];
    state.requests.push({
      path: request.url,
      method: request.method,
      key,
      version: request.headers['stripe-version'],
      fields,
    });
    response.setHeader('content-type', 'application/json');
    const refuse = (status) => {
      response.statusCode = status;
      response.end(
        JSON.stringify({ error: { type: 'invalid_request_error', message: 'Errore di prova' } }),
      );
    };
    if (state.failRequest) return refuse(503);
    const [, , resource, id, action] = request.url.split('/');
    if (resource !== 'payment_intents') return refuse(404);
    if (!id) return response.end(JSON.stringify(create(fields, key)));
    const payment = payments.get(id)?.value;
    if (!payment) return refuse(404);
    if (action === 'cancel') {
      state.onCancel?.();
      // Come Stripe: con la stessa chiave si riceve per 24 ore la prima risposta, anche se era un errore.
      if (state.failCancel && key) failedKeys.add(key);
      if (state.failCancel || failedKeys.has(key)) return refuse(503);
      if (!payment.status.startsWith('requires_')) return refuse(400);
      payment.status = 'canceled';
    }
    response.end(JSON.stringify(payment));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const client = new Stripe(secret, {
    host: '127.0.0.1',
    port: server.address().port,
    protocol: 'http',
    timeout: 1000,
    maxNetworkRetries: 0,
    apiVersion: '2026-09-30.endive',
  });
  const payment = (id) => payments.get(id).value;
  return {
    secret,
    signingSecret,
    client,
    state,
    payment,
    reset: () => Object.assign(state, { failRequest: false, failCancel: false, onCancel: null }),
    succeed(id) {
      const value = payment(id);
      Object.assign(value, {
        status: 'succeeded',
        amount_received: value.amount,
        last_payment_error: null,
      });
    },
    sign: (payload, timestamp) =>
      client.webhooks.generateTestHeaderString({
        payload,
        secret: signingSecret,
        ...(timestamp ? { timestamp } : {}),
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
