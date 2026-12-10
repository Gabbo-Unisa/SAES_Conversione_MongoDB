/**
 * Test di Identity (Better Auth su MongoDB) contro il servizio vero, dentro la rete di compose:
 *   docker compose run --rm test-identity
 */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { MongoClient } from 'mongodb';
import { routeIdentityRequests, TokenVerifier } from '@eventflow/service-runtime';
import {
  demoUser,
  identityRequest,
  randomIp,
  serviceToken,
  signIn,
  signUp,
  uniqueEmail,
} from '../../../tests/helpers/identity-live.mjs';

const issuer = () => process.env.IDENTITY_ISSUER;
const bearer = (token) => `Bearer ${token}`;

/** Token dell'utente: Identity lo mette nell'header set-auth-jwt della sessione. */
async function userToken(cookie) {
  const session = await identityRequest('/get-session', { cookie });
  assert.equal(session.status, 200);
  const token = session.headers.get('set-auth-jwt');
  assert.ok(token, 'manca il token dell’utente');
  return { session: session.body, token };
}

before(() => {
  // I token hanno come emittente l'indirizzo pubblico: dentro i container si va a quello interno.
  routeIdentityRequests(process.env);
});

test('registrazione: si entra subito, email in minuscolo, nome e cognome nel token', async () => {
  const email = uniqueEmail('Registrazione');
  const created = await signUp({ email, givenName: ' Anna ', familyName: 'Bianchi ' });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.ok(created.cookie, 'dopo la registrazione manca il cookie di sessione');
  const { session, token } = await userToken(created.cookie);
  assert.equal(session.user.email, email.toLowerCase());
  assert.equal(session.user.role, 'customer');
  assert.equal(session.user.emailVerified, false);
  const user = await new TokenVerifier(issuer(), 'eventflow-booking').user(bearer(token));
  assert.equal(user.subject, session.user.id);
  assert.equal(user.email, email.toLowerCase());
  assert.equal(user.givenName, 'Anna');
  assert.equal(user.familyName, 'Bianchi');
  const header = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());
  assert.equal(header.alg, 'RS256');
});

test('registrazione: nessuno si dà da solo un ruolo o l’email verificata', async () => {
  const created = await signUp({
    email: uniqueEmail('ruolo'),
    role: 'admin',
    emailVerified: true,
  });
  assert.ok([200, 400].includes(created.status), JSON.stringify(created.body));
  if (created.status === 200) {
    const { session } = await userToken(created.cookie);
    assert.equal(session.user.role, 'customer');
    assert.equal(session.user.emailVerified, false);
  }
});

test('registrazione: 8 richieste insieme con la stessa email creano un solo account', async () => {
  const email = uniqueEmail('doppione');
  const results = await Promise.all(
    Array.from({ length: 8 }, () => signUp({ email }, { ip: randomIp() })),
  );
  assert.equal(results.filter((result) => result.status === 200).length, 1);
  for (const result of results.filter((result) => result.status !== 200))
    assert.ok([400, 422].includes(result.status), JSON.stringify(result.body));
  const client = await new MongoClient(process.env.IDENTITY_MONGODB_URL).connect();
  try {
    assert.equal(await client.db().collection('user').countDocuments({ email }), 1);
  } finally {
    await client.close();
  }
});

test('profilo senza cognome (come un account Google): si completa, ma il ruolo non si cambia', async () => {
  const created = await signUp({
    email: uniqueEmail('senza-cognome'),
    givenName: 'Gabriele',
    familyName: undefined,
    name: 'Gabriele',
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal((await userToken(created.cookie)).session.user.familyName ?? null, null);
  const updated = await identityRequest('/update-user', {
    cookie: created.cookie,
    body: { givenName: ' Gabriele ', familyName: ' Neri ' },
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  const { session, token } = await userToken(created.cookie);
  assert.equal(session.user.givenName, 'Gabriele');
  assert.equal(session.user.familyName, 'Neri');
  assert.equal(session.user.name, 'Gabriele Neri');
  const user = await new TokenVerifier(issuer(), 'eventflow-booking').user(bearer(token));
  assert.equal(user.familyName, 'Neri');
  // Da questa strada non passano il ruolo, l'email verificata o l'email.
  await identityRequest('/update-user', {
    cookie: created.cookie,
    body: { role: 'admin', emailVerified: false, email: uniqueEmail('altra') },
  });
  const after = (await userToken(created.cookie)).session.user;
  assert.equal(after.role, 'customer');
  assert.equal(after.email, session.user.email);
  const anonymous = await identityRequest('/update-user', { body: { familyName: 'Neri' } });
  assert.equal(anonymous.status, 401);
});

test('registrazione: la password deve avere almeno 8 caratteri', async () => {
  const short = await signUp({ email: uniqueEmail('corta'), password: 'corta' });
  assert.equal(short.status, 400);
  assert.equal(short.body.code, 'PASSWORD_TOO_SHORT');
});

test('accesso: password sbagliata rifiutata, e dopo 10 tentativi in un minuto si aspetta', async () => {
  const ip = randomIp();
  const user = demoUser('outsider');
  const wrong = await signIn(user.email, 'password-sbagliata', { ip });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.code, 'INVALID_EMAIL_OR_PASSWORD');
  assert.equal(wrong.cookie, undefined);
  let limited = false;
  for (let attempt = 0; attempt < 12 && !limited; attempt++)
    limited = (await signIn(user.email, 'password-sbagliata', { ip })).status === 429;
  assert.ok(limited, 'dopo molti tentativi Identity deve rispondere 429');
  // Da un altro indirizzo la persona giusta entra lo stesso.
  assert.equal((await signIn(user.email, user.password)).status, 200);
});

test('accesso da un altro sito rifiutato (controllo dell’Origin)', async () => {
  const user = demoUser('outsider');
  const response = await fetch(`${process.env.IDENTITY_URL}/api/v1/identity/sign-in/email`, {
    method: 'POST',
    headers: {
      origin: 'https://sito-estraneo.test',
      'content-type': 'application/json',
      'x-real-ip': randomIp(),
    },
    body: JSON.stringify({ email: user.email, password: user.password }),
  });
  assert.equal(response.status, 403);
});

test('operatori: i ruoli degli account di prova arrivano nel token', async () => {
  const operator = demoUser('operator');
  const signedIn = await signIn(operator.email, operator.password);
  assert.equal(signedIn.status, 200);
  const { token } = await userToken(signedIn.cookie);
  const verifier = new TokenVerifier(issuer(), 'eventflow-catalog');
  assert.equal((await verifier.operator(bearer(token), true)).canRecover, true);
  const customer = demoUser('outsider');
  const { token: customerToken } = await userToken(
    (await signIn(customer.email, customer.password)).cookie,
  );
  await assert.rejects(
    verifier.operator(bearer(customerToken)),
    (error) => error.getStatus() === 403,
  );
});

test('servizi: token con il solo permesso e il solo destinatario previsti', async () => {
  const issued = await serviceToken('eventflow-payments', process.env.PAYMENTS_CLIENT_SECRET);
  assert.equal(issued.status, 200, JSON.stringify(issued.body));
  assert.equal(issued.body.expires_in, 300);
  const auth = bearer(issued.body.access_token);
  const booking = new TokenVerifier(issuer(), 'eventflow-booking');
  assert.ok((await booking.service(auth, 'eventflow-payments', 'booking-payments')).subject);
  // Un token di servizio non vale come utente, né per un altro destinatario o permesso.
  await assert.rejects(booking.user(auth));
  await assert.rejects(booking.machine(auth));
  await assert.rejects(
    new TokenVerifier(issuer(), 'eventflow-catalog').service(
      auth,
      'eventflow-payments',
      'booking-payments',
    ),
  );
  const policy = await serviceToken('eventflow-policy', process.env.POLICY_CLIENT_SECRET);
  assert.ok(
    (
      await new TokenVerifier(issuer(), 'eventflow-catalog').machine(
        bearer(policy.body.access_token),
      )
    ).subject,
  );
});

test('servizi: segreto sbagliato o servizio sconosciuto rifiutati', async () => {
  assert.equal((await serviceToken('eventflow-payments', 'x'.repeat(64))).status, 401);
  assert.equal((await serviceToken('sconosciuto', process.env.PAYMENTS_CLIENT_SECRET)).status, 401);
  assert.equal((await serviceToken('constructor', 'x')).status, 401);
});

test('un token d’utente non vale come token di servizio', async () => {
  const user = demoUser('outsider');
  const { token } = await userToken((await signIn(user.email, user.password)).cookie);
  await assert.rejects(
    new TokenVerifier(issuer(), 'eventflow-booking').service(
      bearer(token),
      'eventflow-payments',
      'booking-payments',
    ),
  );
});

test('dal gateway i token dei servizi non si possono chiedere', async () => {
  const response = await fetch('http://gateway:8080/api/v1/identity/service-token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      clientId: 'eventflow-payments',
      clientSecret: process.env.PAYMENTS_CLIENT_SECRET,
    }),
  });
  assert.equal(response.status, 404);
});

test('limiti: le chiamate interne a sessione e chiavi non finiscono in un contatore comune', async () => {
  // 150 letture delle chiavi pubbliche senza x-real-ip, come fanno i servizi dalla rete interna.
  const statuses = await Promise.all(
    Array.from({ length: 150 }, () =>
      fetch(`${process.env.IDENTITY_URL}/api/v1/identity/jwks`).then((response) => response.status),
    ),
  );
  assert.ok(
    statuses.every((status) => status === 200),
    JSON.stringify(statuses),
  );
});
