import assert from 'node:assert/strict';
import test from 'node:test';
import { readIdentityConfig } from '../dist/config.js';
import { parseRoles } from '../dist/auth.js';
import { serviceClients } from '../dist/service-tokens.js';

const secret = (letter) => letter.repeat(64);
const env = {
  PUBLIC_ORIGIN: 'http://localhost:8080',
  IDENTITY_MONGODB_URL: 'mongodb://identity:x@mongo1:27017/identity?replicaSet=rs0',
  IDENTITY_ISSUER: 'http://localhost:8080/api/v1/identity',
  AMQP_URL: 'amqp://eventflow:x@rabbitmq:5672',
  BETTER_AUTH_SECRET: secret('a'),
  ORDERS_CLIENT_SECRET: secret('c'),
  NOTIFICATION_CLIENT_SECRET: secret('e'),
};

test('la configurazione richiede segreti lunghi e HTTPS fuori da localhost', () => {
  assert.equal(readIdentityConfig(env).secure, false);
  assert.equal(readIdentityConfig({ ...env, PUBLIC_ORIGIN: 'https://saes.test' }).secure, true);
  assert.throws(() => readIdentityConfig({ ...env, BETTER_AUTH_SECRET: 'corto' }));
  assert.throws(() => readIdentityConfig({ ...env, PUBLIC_ORIGIN: 'http://saes.test' }));
  assert.throws(() => readIdentityConfig({ ...env, PUBLIC_ORIGIN: 'http://localhost:8080/x' }));
  assert.doesNotThrow(() =>
    readIdentityConfig({ ...env, PUBLIC_ORIGIN: 'http://saes.test', ALLOW_INSECURE_HTTP: 'true' }),
  );
});

test('i ruoli separati da virgola diventano un elenco', () => {
  assert.deepEqual(parseRoles('organizer, staff'), ['organizer', 'staff']);
  assert.deepEqual(parseRoles(''), []);
  assert.deepEqual(parseRoles(null), []);
});

test('ogni servizio ha solo i permessi che gli servono e il suo segreto', () => {
  const clients = serviceClients(readIdentityConfig(env));
  assert.deepEqual(clients, {
    'eventflow-orders': {
      secret: secret('c'),
      roles: ['reservations-payment', 'payments-start'],
      audience: ['eventflow-reservations', 'eventflow-payments'],
    },
    'eventflow-notification': {
      secret: secret('e'),
      roles: ['orders-delivery', 'event-holders', 'users-contacts'],
      audience: ['eventflow-orders', 'eventflow-reservations', 'eventflow-identity'],
    },
  });
});
