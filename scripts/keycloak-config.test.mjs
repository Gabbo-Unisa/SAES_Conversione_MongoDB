import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clientConfigurations,
  googleIdentityProvider,
  realmConfiguration,
} from '../infra/keycloak/config.mjs';

test('web client restricts redirects and requires PKCE without password or implicit grants', () => {
  const clients = clientConfigurations({
    PUBLIC_ORIGIN: 'http://127.0.0.1:18000',
    OIDC_CLIENT_ID: 'test',
  });
  const web = clients.find((client) => client.clientId === 'test');
  const machine = clients.find((client) => client.clientId === 'eventflow-policy');
  assert.deepEqual(web.redirectUris, ['http://127.0.0.1:18000/api/v1/auth/callback']);
  assert.equal(web.attributes['pkce.code.challenge.method'], 'S256');
  assert.equal(web.publicClient, false);
  assert.equal(web.directAccessGrantsEnabled, false);
  assert.equal(web.implicitFlowEnabled, false);
  assert.equal(web.serviceAccountsEnabled, false);
  assert.equal(machine.standardFlowEnabled, false);
  assert.equal(machine.serviceAccountsEnabled, true);
  assert.ok(web.defaultClientScopes.includes('basic'));
  assert.ok(machine.defaultClientScopes.includes('basic'));
  assert.equal(realmConfiguration().verifyEmail, false);
  assert.equal(realmConfiguration().defaultLocale, 'it');
  assert.equal(realmConfiguration().revokeRefreshToken, true);
});

test('Google login appears only with both credentials and always asks which account to use', () => {
  assert.equal(googleIdentityProvider({}), null);
  assert.equal(googleIdentityProvider({ GOOGLE_CLIENT_ID: 'id' }), null);
  const google = googleIdentityProvider({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' });
  assert.equal(google.alias, 'google');
  assert.equal(google.providerId, 'google');
  assert.equal(google.enabled, true);
  assert.equal(google.trustEmail, true);
  assert.equal(google.config.prompt, 'select_account');
  assert.equal(google.config.clientId, 'id');
});
