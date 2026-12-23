/**
 * Test di Identity (Better Auth su MongoDB) contro il servizio vero, dentro la rete di compose:
 *   docker compose run --rm test-identity
 */
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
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
  const user = await new TokenVerifier(issuer(), 'eventflow-orders').user(bearer(token));
  assert.equal(user.subject, session.user.id);
  assert.equal(user.email, email.toLowerCase());
  assert.equal(user.givenName, 'Anna');
  assert.equal(user.familyName, 'Bianchi');
  const header = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString());
  assert.equal(header.alg, 'RS256');
});

/** Chiede l'accesso con Google come fa il browser, con il nome del sito indicato (header Host). */
function askGoogle(host, origin, cookie) {
  return new Promise((done, fail) => {
    const call = httpRequest(
      `${process.env.IDENTITY_URL}/api/v1/identity/sign-in/social`,
      {
        method: 'POST',
        headers: {
          host,
          origin,
          'content-type': 'application/json',
          'x-real-ip': randomIp(),
          ...(cookie ? { cookie } : {}),
        },
      },
      async (response) => {
        let text = '';
        for await (const chunk of response) text += chunk;
        done({ status: response.statusCode, body: JSON.parse(text) });
      },
    );
    call.once('error', fail);
    call.end(JSON.stringify({ provider: 'google', callbackURL: '/', disableRedirect: true }));
  });
}

test('UC-ACC-03: Google rimanda al nome da cui è partito il cliente, se è tra quelli ammessi', async () => {
  const [main, second] = process.env.PUBLIC_ORIGINS.split(',');
  const returnTo = ({ body }) => new URL(new URL(body.url).searchParams.get('redirect_uri'));
  for (const origin of [main, second]) {
    const asked = await askGoogle(new URL(origin).host, origin);
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
    assert.equal(returnTo(asked).href, `${origin}/api/v1/identity/callback/google`);
  }
  // Un nome sconosciuto non finisce mai nell'indirizzo di ritorno: vale quello principale.
  const forged = await askGoogle('evil.test', second);
  assert.equal(returnTo(forged).origin, main);
  // Con una sessione aperta, la richiesta vale da tutti i nomi del sito ma non da un sito estraneo.
  const { cookie } = await signUp({ email: uniqueEmail('origini') });
  assert.equal((await askGoogle(new URL(second).host, second, cookie)).status, 200);
  assert.equal((await askGoogle(new URL(main).host, 'https://evil.test', cookie)).status, 403);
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
  const user = await new TokenVerifier(issuer(), 'eventflow-orders').user(bearer(token));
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

test('servizi: token con il solo permesso e il solo destinatario previsti', async () => {
  const issued = await serviceToken('eventflow-orders', process.env.ORDERS_CLIENT_SECRET);
  assert.equal(issued.status, 200, JSON.stringify(issued.body));
  assert.equal(issued.body.expires_in, 300);
  const auth = bearer(issued.body.access_token);
  const reservations = new TokenVerifier(issuer(), 'eventflow-reservations');
  const payments = new TokenVerifier(issuer(), 'eventflow-payments');
  assert.ok((await reservations.service(auth, 'eventflow-orders', 'reservations-payment')).subject);
  assert.ok((await payments.service(auth, 'eventflow-orders', 'payments-start')).subject);
  // Un token di servizio non vale come utente, né per un altro destinatario o permesso.
  await assert.rejects(reservations.user(auth));
  await assert.rejects(
    new TokenVerifier(issuer(), 'eventflow-events').service(
      auth,
      'eventflow-orders',
      'reservations-payment',
    ),
  );
  // Il catalogo non risponde più a domande sui permessi: il suo "client" non esiste più (4b).
  assert.equal((await serviceToken('eventflow-policy', 'x'.repeat(64))).status, 401);
});

test('servizi: segreto sbagliato o servizio sconosciuto rifiutati', async () => {
  assert.equal((await serviceToken('eventflow-orders', 'x'.repeat(64))).status, 401);
  assert.equal((await serviceToken('sconosciuto', process.env.ORDERS_CLIENT_SECRET)).status, 401);
  assert.equal((await serviceToken('constructor', 'x')).status, 401);
});

test('un token d’utente non vale come token di servizio', async () => {
  const user = demoUser('outsider');
  const { token } = await userToken((await signIn(user.email, user.password)).cookie);
  await assert.rejects(
    new TokenVerifier(issuer(), 'eventflow-reservations').service(
      bearer(token),
      'eventflow-orders',
      'reservations-payment',
    ),
  );
});

test('dal gateway i token dei servizi non si possono chiedere', async () => {
  const response = await fetch('http://gateway:8080/api/v1/identity/service-token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      clientId: 'eventflow-orders',
      clientSecret: process.env.ORDERS_CLIENT_SECRET,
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

test('avvisi di variazione: solo Notification ottiene le email dei clienti', async () => {
  const email = uniqueEmail('avvisato');
  const created = await signUp({ email });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const subject = created.body.user.id;
  const ask = (authorization, subjects = [subject, 'sconosciuto', '0'.repeat(24)]) =>
    fetch(`${process.env.IDENTITY_URL}/internal/users/contacts`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(authorization ? { authorization } : {}),
      },
      body: JSON.stringify({ subjects }),
    });
  const notification = await serviceToken(
    'eventflow-notification',
    process.env.NOTIFICATION_CLIENT_SECRET,
  );
  assert.equal(notification.status, 200, JSON.stringify(notification.body));
  const allowed = await ask(bearer(notification.body.access_token));
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), { contacts: [{ subject, email }] });
  assert.equal((await ask(bearer(notification.body.access_token), [])).status, 422);

  assert.equal((await ask()).status, 401);
  const orders = await serviceToken('eventflow-orders', process.env.ORDERS_CLIENT_SECRET);
  assert.ok([401, 403].includes((await ask(bearer(orders.body.access_token))).status));
  const { token } = await userToken((await signIn(email, 'password-di-prova')).cookie);
  assert.equal((await ask(bearer(token))).status, 403);
  // Dal sito l'indirizzo interno non esiste.
  const outside = await fetch('http://gateway:8080/internal/users/contacts', { method: 'POST' });
  assert.equal(outside.status, 404);
});
