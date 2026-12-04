import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clientConfigurations,
  googleIdentityProvider,
  italianLoginTexts,
  realmConfiguration,
  realmName,
} from '../infra/keycloak/config.mjs';

export async function seedKeycloak(env, directory = process.cwd()) {
  const base = new URL(env.KEYCLOAK_URL);
  const origin = new URL(env.PUBLIC_ORIGIN);
  // KEYCLOAK_URL può avere un percorso (nel deploy Keycloak risponde sotto /auth).
  const keycloak = base.href.replace(/\/$/, '');
  const loopback = (url) =>
    url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
  // Con docker compose (DEPLOY_MODE=compose) Keycloak sta in un altro container e il sito ha
  // l'indirizzo del server: il controllo sugli indirizzi locali non si applica.
  if (env.DEPLOY_MODE !== 'compose' && ![base, origin].every(loopback)) {
    throw new Error('This development seed is restricted to loopback HTTP endpoints.');
  }
  for (const name of [
    'KEYCLOAK_ADMIN_PASSWORD',
    'OIDC_CLIENT_ID',
    'OIDC_CLIENT_SECRET',
    'POLICY_CLIENT_SECRET',
    'PAYMENTS_CLIENT_SECRET',
    'PAYMENTS_OPERATOR_SECRET',
    'TICKET_DELIVERY_CLIENT_SECRET',
    'MAIL_OPERATOR_SECRET',
  ]) {
    if (!env[name]) throw new Error(`Missing ${name}; run pnpm env:init`);
  }
  const response = await fetch(`${keycloak}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      client_id: 'admin-cli',
      grant_type: 'password',
      username: 'admin',
      password: env.KEYCLOAK_ADMIN_PASSWORD,
    }),
  });
  if (!response.ok)
    throw new Error(`Keycloak bootstrap authentication failed: HTTP ${response.status}`);
  const { access_token: token } = await response.json();
  async function admin(path, method = 'GET', body, allowMissing = false) {
    const result = await fetch(`${keycloak}/admin/realms${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000),
    });
    if (allowMissing && result.status === 404) return null;
    if (!result.ok)
      throw new Error(
        `Keycloak configuration request failed: ${method} ${path} HTTP ${result.status}`,
      );
    return result.status === 204 || result.status === 201 ? null : result.json();
  }
  const current = await admin(`/${realmName}`, 'GET', undefined, true);
  await admin(current ? `/${realmName}` : '', current ? 'PUT' : 'POST', realmConfiguration());
  await admin(`/${realmName}/localization/it`, 'POST', italianLoginTexts);
  // Accesso con Google: c'è solo se in .env ci sono le credenziali del progetto Google.
  const providerPath = `/${realmName}/identity-provider/instances/google`;
  const google = googleIdentityProvider(env);
  const existingGoogle = await admin(providerPath, 'GET', undefined, true);
  if (google)
    await admin(
      existingGoogle ? providerPath : `/${realmName}/identity-provider/instances`,
      existingGoogle ? 'PUT' : 'POST',
      google,
    );
  // Senza credenziali il pulsante sparisce, ma i collegamenti degli utenti a Google restano:
  // cancellare il provider li perderebbe.
  else if (existingGoogle?.enabled)
    await admin(providerPath, 'PUT', { ...existingGoogle, enabled: false });
  const availableScopes = await admin(`/${realmName}/client-scopes`);
  for (const configuration of clientConfigurations(env)) {
    const [client] = await admin(`/${realmName}/clients?clientId=${configuration.clientId}`);
    await admin(
      client ? `/${realmName}/clients/${client.id}` : `/${realmName}/clients`,
      client ? 'PUT' : 'POST',
      configuration,
    );
    const [configured] = await admin(`/${realmName}/clients?clientId=${configuration.clientId}`);
    const assigned = await admin(`/${realmName}/clients/${configured.id}/default-client-scopes`);
    for (const name of configuration.defaultClientScopes) {
      const scope = availableScopes.find((scope) => scope.name === name);
      if (!scope) throw new Error(`Required Keycloak scope is missing: ${name}`);
      await admin(
        `/${realmName}/clients/${configured.id}/default-client-scopes/${scope.id}`,
        'PUT',
      );
    }
    for (const scope of assigned) {
      if (!configuration.defaultClientScopes.includes(scope.name))
        await admin(
          `/${realmName}/clients/${configured.id}/default-client-scopes/${scope.id}`,
          'DELETE',
        );
    }
  }
  for (const [clientId, roleName] of [
    ['eventflow-policy', 'policy-check'],
    ['eventflow-payments', 'booking-payments'],
    ['eventflow-operator', 'payments-reconcile'],
    ['eventflow-ticket-delivery', 'booking-ticket-delivery'],
    ['eventflow-mail-operator', 'mail-retry'],
  ]) {
    let role = await admin(`/${realmName}/roles/${roleName}`, 'GET', undefined, true);
    if (!role) {
      await admin(`/${realmName}/roles`, 'POST', { name: roleName });
      role = await admin(`/${realmName}/roles/${roleName}`);
    }
    const [client] = await admin(`/${realmName}/clients?clientId=${clientId}`);
    const serviceUser = await admin(`/${realmName}/clients/${client.id}/service-account-user`);
    await admin(`/${realmName}/users/${serviceUser.id}/role-mappings/realm`, 'POST', [role]);
  }

  const path = env.DEMO_USERS_FILE
    ? resolve(env.DEMO_USERS_FILE)
    : resolve(directory, 'work/local/demo-users.json');
  mkdirSync(dirname(path), { recursive: true });
  const users = existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : ['owner', 'manager', 'staff', 'outsider'].map((name) => ({
        username: name,
        email: `${name}@eventflow.test`,
        password: randomBytes(18).toString('base64url'),
      }));
  for (const username of ['ops-viewer', 'operator'])
    if (!users.some((user) => user.username === username))
      users.push({
        username,
        email: `${username}@eventflow.test`,
        password: randomBytes(18).toString('base64url'),
      });
  const operatorRoles = [];
  for (const name of ['ops-view', 'ops-recover']) {
    let role = await admin(`/${realmName}/roles/${name}`, 'GET', undefined, true);
    if (!role) {
      await admin(`/${realmName}/roles`, 'POST', { name });
      role = await admin(`/${realmName}/roles/${name}`);
    }
    operatorRoles.push(role);
  }
  // Persist generated credentials before requests so an interrupted seed can be resumed.
  writeFileSync(path, JSON.stringify(users, null, 2) + '\n', { mode: 0o600 });
  for (const user of users) {
    const [existing] = await admin(
      `/${realmName}/users?email=${encodeURIComponent(user.email)}&exact=true`,
    );
    if (!existing)
      await admin(`/${realmName}/users`, 'POST', {
        username: user.email,
        email: user.email,
        emailVerified: true,
        enabled: true,
        firstName: user.username,
        lastName: 'Demo',
        requiredActions: [],
        credentials: [{ type: 'password', value: user.password, temporary: false }],
      });
    if (['ops-viewer', 'operator'].includes(user.username)) {
      const [account] = await admin(
        `/${realmName}/users?email=${encodeURIComponent(user.email)}&exact=true`,
      );
      if (
        !account?.emailVerified ||
        account.firstName !== user.username ||
        account.lastName !== 'Demo'
      )
        throw new Error('Operator demo account does not match the local seed');
      await admin(
        `/${realmName}/users/${account.id}/role-mappings/realm`,
        'POST',
        operatorRoles.filter((role) => user.username === 'operator' || role.name === 'ops-view'),
      );
    }
  }
  console.log(`Keycloak eventflow realm is ready. Local demo credentials: ${path}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await seedKeycloak(process.env);
