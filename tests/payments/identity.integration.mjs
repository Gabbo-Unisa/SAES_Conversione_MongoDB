import assert from 'node:assert/strict';
import test from 'node:test';
import { routeIdentityRequests, TokenVerifier } from '../../packages/service-runtime/dist/index.js';

// I token hanno come emittente l'indirizzo pubblico: dentro i container si va a quello interno.
routeIdentityRequests(process.env);

async function token(client, secret) {
  const response = await fetch(`${process.env.IDENTITY_ISSUER}/service-token`, {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: client, clientSecret: secret }),
  });
  assert.equal(response.status, 200);
  return `Bearer ${(await response.json()).access_token}`;
}

test('real Identity payments identity has only its Booking audience and cannot impersonate a buyer', async () => {
  const auth = await token('eventflow-payments', process.env.PAYMENTS_CLIENT_SECRET);
  const verifier = new TokenVerifier(process.env.IDENTITY_ISSUER, 'eventflow-booking');
  assert.ok((await verifier.service(auth, 'eventflow-payments', 'booking-payments')).subject);
  await assert.rejects(verifier.user(auth));
  await assert.rejects(
    new TokenVerifier(process.env.IDENTITY_ISSUER, 'eventflow-events').service(
      auth,
      'eventflow-payments',
      'booking-payments',
    ),
  );
  const delivery = await token(
    'eventflow-ticket-delivery',
    process.env.TICKET_DELIVERY_CLIENT_SECRET,
  );
  await assert.rejects(verifier.service(delivery, 'eventflow-payments', 'booking-payments'));
});

test('real Identity operator identity is scoped to reconciliation in Payments', async () => {
  const auth = await token('eventflow-operator', process.env.PAYMENTS_OPERATOR_SECRET);
  const verifier = new TokenVerifier(process.env.IDENTITY_ISSUER, 'eventflow-payments');
  assert.ok((await verifier.service(auth, 'eventflow-operator', 'payments-reconcile')).subject);
  await assert.rejects(verifier.user(auth));
  await assert.rejects(
    new TokenVerifier(process.env.IDENTITY_ISSUER, 'eventflow-booking').service(
      auth,
      'eventflow-payments',
      'booking-payments',
    ),
  );
});
