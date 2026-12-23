/**
 * Test del login nel BFF con il vero Identity (Better Auth), dentro la rete di compose:
 *   docker compose run --rm test-identity
 * Il BFF gira dentro il test, con un finto servizio Event che registra le richieste che riceve. Identity
 * e il database del BFF sono quelli temporanei di tests/helpers/identity-sandbox.mjs.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { connect as tcpConnect, createServer as createTcpServer } from 'node:net';
import { after, before, test } from 'node:test';
import {
  createApplication,
  routeIdentityRequests,
  TokenVerifier,
} from '@eventflow/service-runtime';
import { AppModule } from '../dist/app.module.js';
import { readAuthConfig } from '../dist/auth/config.js';
import { GatewayStore, storeKey } from '../dist/gateway-store.js';
import { StreamQuota } from '../dist/realtime/quota.js';
import { cleanBroker } from '../../../tests/helpers/broker.mjs';
import {
  demoUser,
  identityRequest,
  sessionCookieName,
  signIn,
  signUp,
  uniqueEmail,
  withIdentityDb,
} from '../../../tests/helpers/identity-live.mjs';
import { eventually } from '../../../tests/helpers/eventually.mjs';

const config = readAuthConfig({
  ...process.env,
  MESSAGE_NAMESPACE: `eventflow-test-${randomUUID()}`,
});
const origin = config.PUBLIC_ORIGIN;
process.env.EVENTFLOW_LOG_REQUESTS = '0';
let app, store, upstream, bff;
const forwarded = [];
let upstreamStatus = 200;

before(async () => {
  routeIdentityRequests(process.env);
  upstream = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    forwarded.push({ headers: request.headers, method: request.method, body });
    response.statusCode = upstreamStatus;
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify(
        upstreamStatus === 200 ? { organizations: [] } : { stack: 'private upstream details' },
      ),
    );
  });
  await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
  config.EVENTS_URL = `http://127.0.0.1:${upstream.address().port}`;
  app = await createApplication(AppModule.configure(config));
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  bff = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  store = app.get(GatewayStore);
});

// Il database del BFF lo cancella identity-sandbox.mjs alla fine di tutti i test.
after(async () => {
  await app?.close();
  await cleanBroker(config.MESSAGE_NAMESPACE);
  await new Promise((done) => upstream.close(done));
});

/** Richiesta al BFF con il cookie di sessione, come dal browser. */
function call(path, { cookie, method = 'GET', headers = {}, body } = {}) {
  return fetch(`${bff}${path}`, {
    method,
    redirect: 'manual',
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function login(username) {
  const user = demoUser(username);
  const signedIn = await signIn(user.email, user.password);
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body));
  const session = await (await call('/api/v1/auth/session', { cookie: signedIn.cookie })).json();
  return { cookie: signedIn.cookie, session };
}

test('il pulsante Accedi porta alla pagina di accesso, senza uscire dal sito', async () => {
  const response = await call('/api/v1/auth/login?returnTo=/orders');
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/accedi?returnTo=%2Forders');
  const external = await call('/api/v1/auth/login?returnTo=https://evil.test');
  assert.equal(external.headers.get('location'), '/accedi?returnTo=%2Forganizer%2F');
});

test('sessione: solo i dati pubblici dell’utente, mai il token; CSRF richiesto per uscire', async () => {
  const { cookie, session } = await login('owner');
  assert.equal(session.user.email, 'owner@eventflow.test');
  assert.equal(session.user.emailVerified, true);
  // owner è il gestore dell'organizzatore di prova (passo 2b).
  assert.deepEqual(session.user.roles, ['organizer']);
  assert.equal(session.user.passwordChangeRequired, false);
  assert.deepEqual(Object.keys(session).sort(), ['csrfToken', 'user']);
  assert.ok(session.csrfToken.length >= 32);
  assert.ok(!JSON.stringify(session).includes('eyJ'), 'il token non deve arrivare al browser');
  const missingCsrf = await call('/api/v1/auth/logout', {
    cookie,
    method: 'POST',
    headers: { origin },
  });
  assert.equal(missingCsrf.status, 403);
  const wrongOrigin = await call('/api/v1/auth/logout', {
    cookie,
    method: 'POST',
    headers: { origin: 'https://evil.test', 'x-csrf-token': session.csrfToken },
  });
  assert.equal(wrongOrigin.status, 403);
  const loggedOut = await call('/api/v1/auth/logout', {
    cookie,
    method: 'POST',
    headers: { origin, 'x-csrf-token': session.csrfToken },
  });
  assert.equal(loggedOut.status, 200);
  assert.deepEqual(await loggedOut.json(), { logoutUrl: '/' });
  assert.ok(
    loggedOut.headers
      .getSetCookie()
      .some((value) => value.startsWith(`${sessionCookieName()}=;`) || /Max-Age=0/.test(value)),
  );
  // La sessione chiusa non torna valida, neanche rimandando il vecchio cookie.
  const replay = await call('/api/v1/auth/session', { cookie });
  assert.deepEqual(await replay.json(), { user: null });
});

test('da un altro nome del sito: le operazioni passano e l’uscita chiude davvero la sessione', async () => {
  const second = config.PUBLIC_ORIGINS.find((name) => name !== origin);
  assert.ok(second, 'manca il secondo nome del sito di prova');
  const { cookie, session } = await login('owner');
  const loggedOut = await call('/api/v1/auth/logout', {
    cookie,
    method: 'POST',
    headers: { origin: second, 'x-csrf-token': session.csrfToken },
  });
  assert.equal(loggedOut.status, 200);
  // Identity ha cancellato la sessione, non solo il BFF: il vecchio cookie non vale più neanche lì.
  assert.equal((await identityRequest('/get-session', { cookie })).body, null);
});

test('profilo senza cognome: il BFF lo segnala e vede subito il cognome salvato', async () => {
  const created = await signUp({
    email: uniqueEmail('google'),
    givenName: 'Lucia',
    familyName: undefined,
    name: 'Lucia',
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const first = await (await call('/api/v1/auth/session', { cookie: created.cookie })).json();
  assert.equal(first.user.profileComplete, false);
  const updated = await identityRequest('/update-user', {
    cookie: created.cookie,
    body: { givenName: 'Lucia', familyName: 'Galli' },
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  // Il profilo incompleto non resta in memoria nel BFF: il nuovo cognome si vede subito.
  const second = await (await call('/api/v1/auth/session', { cookie: created.cookie })).json();
  assert.equal(second.user.profileComplete, true);
  assert.equal(second.user.name, 'Lucia Galli');
  const demo = await login('owner');
  assert.equal(demo.session.user.profileComplete, true);
});

test('password temporanea: la sessione la segnala e il BFF blocca le API finché non si cambia', async () => {
  const email = uniqueEmail('temporanea');
  const created = await signUp({ email });
  assert.equal(created.status, 200);
  // Come un gestore o un addetto appena creati: password da cambiare al primo accesso.
  await withIdentityDb((db) =>
    db.collection('user').updateOne({ email }, { $set: { mustChangePassword: true } }),
  );
  const session = await (await call('/api/v1/auth/session', { cookie: created.cookie })).json();
  assert.equal(session.user.passwordChangeRequired, true);
  const blocked = await call('/api/v1/organizations', { cookie: created.cookie });
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).code, 'PASSWORD_CHANGE_REQUIRED');
  const changed = await identityRequest('/change-password', {
    cookie: created.cookie,
    body: { currentPassword: 'password-di-prova', newPassword: 'password-nuova-123' },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  const cookie = changed.cookie ?? created.cookie;
  const after = await (await call('/api/v1/auth/session', { cookie })).json();
  assert.equal(after.user.passwordChangeRequired, false);
  assert.equal((await call('/api/v1/organizations', { cookie })).status, 200);
});

test('due sessioni diverse hanno token CSRF diversi', async () => {
  const first = await login('manager');
  const second = await login('manager');
  assert.notEqual(first.session.csrfToken, second.session.csrfToken);
  assert.equal(first.session.user.sub, second.session.user.sub);
});

test('cookie falso o assente: nessun utente', async () => {
  assert.deepEqual(await (await call('/api/v1/auth/session')).json(), { user: null });
  const forged = await call('/api/v1/auth/session', {
    cookie: `${sessionCookieName()}=falso.${'x'.repeat(40)}`,
  });
  assert.deepEqual(await forged.json(), { user: null });
});

test('il BFF sostituisce gli header d’identità del browser con un token verificato', async () => {
  const email = uniqueEmail('proxy');
  const created = await signUp({ email, givenName: 'Paolo', familyName: 'Verdi' });
  assert.equal(created.status, 200);
  const cookie = created.cookie;
  const session = await (await call('/api/v1/auth/session', { cookie })).json();
  try {
    const requestId = randomUUID();
    const response = await call('/api/v1/organizations', {
      cookie,
      headers: {
        authorization: 'Bearer forged',
        'x-user-id': 'owner',
        'x-role': 'OWNER',
        'x-request-id': requestId,
      },
    });
    assert.equal(response.status, 200);
    const request = forwarded.at(-1);
    assert.equal(request.headers['x-user-id'], undefined);
    assert.equal(request.headers['x-role'], undefined);
    assert.equal(request.headers.cookie, undefined);
    assert.equal(request.headers['x-request-id'], requestId);
    const token = request.headers.authorization.split(' ')[1];
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    assert.ok([payload.aud].flat().includes('eventflow-events'));
    assert.equal(payload.iss, config.IDENTITY_ISSUER);
    assert.equal(typeof payload.iat, 'number');
    assert.ok(payload.exp > Date.now() / 1000);
    const user = await new TokenVerifier(config.IDENTITY_ISSUER, 'eventflow-events').user(
      request.headers.authorization,
    );
    assert.equal(user.email, email);
    assert.equal(user.givenName, 'Paolo');
    const count = forwarded.length;
    // Una scrittura che il BFF inoltra a Event: la creazione di un evento.
    const events = `/api/v1/organizations/${randomUUID()}/events`;
    const denied = await call(events, {
      cookie,
      method: 'POST',
      body: { title: 'Negata' },
    });
    assert.equal(denied.status, 403);
    assert.equal((await call('/internal/policy/check', { cookie, method: 'POST' })).status, 404);
    assert.equal(forwarded.length, count);
    const write = await call(events, {
      cookie,
      method: 'POST',
      headers: { origin, 'x-csrf-token': session.csrfToken },
      body: { title: 'Permessa' },
    });
    assert.equal(write.status, 200);
    assert.deepEqual(JSON.parse(forwarded.at(-1).body), { title: 'Permessa' });
    upstreamStatus = 500;
    const unavailable = await call('/api/v1/organizations', { cookie });
    assert.equal(unavailable.status, 503);
    assert.ok(!(await unavailable.text()).includes('private upstream'));
  } finally {
    upstreamStatus = 200;
  }
});

test('limiti di richieste: un minuto dalla prima richiesta, contati per tutte le copie del BFF', async () => {
  const rate = `test:${randomUUID()}`;
  const _id = storeKey(rate);
  await store.rateLimit(rate, 3);
  const counter = await store.rateCounters.findOne({ _id });
  assert.equal(counter.count, 1);
  const left = counter.windowEndsAt.getTime() - Date.now();
  assert.ok(left > 55_000 && left <= 61_000, String(left));
  // Una seconda copia del BFF usa lo stesso database: conta sullo stesso contatore.
  const other = new GatewayStore(config);
  await other.onModuleInit();
  try {
    await other.rateLimit(rate, 3);
    await store.rateLimit(rate, 3);
    await assert.rejects(other.rateLimit(rate, 3), (error) => error.getStatus() === 429);
  } finally {
    await other.onModuleDestroy();
  }
  // Finestra chiusa: si riparte da 1.
  await store.rateCounters.updateOne({ _id }, { $set: { windowEndsAt: new Date(Date.now() - 1) } });
  await store.rateLimit(rate, 3);
  assert.equal((await store.rateCounters.findOne({ _id })).count, 1);
});

test('limiti di richieste: 20 richieste nello stesso istante con limite 10, ne passano 10', async () => {
  const rate = `test:${randomUUID()}`;
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => store.rateLimit(rate, 10)),
  );
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 10);
  assert.ok(
    results.every((result) => result.status === 'fulfilled' || result.reason.getStatus() === 429),
  );
  assert.equal((await store.rateCounters.findOne({ _id: storeKey(rate) })).count, 20);
});

test('tempo reale: le connessioni attive si rinnovano, quelle scadute no', async () => {
  const quota = app.get(StreamQuota);
  const principal = `user:${randomUUID()}`;
  const lease = randomUUID();
  const _id = storeKey(principal);
  const expiry = async () =>
    (await store.streamLeases.findOne({ _id })).leases.find((item) => item.id === lease).expiresAt;
  try {
    assert.equal(await quota.acquire(principal, lease), true);
    const first = await expiry();
    // Quasi scaduta: il rinnovo la riporta a 30 secondi da adesso.
    await store.streamLeases.updateOne(
      { _id, 'leases.id': lease },
      { $set: { 'leases.$.expiresAt': new Date(Date.now() + 2_000) } },
    );
    assert.equal(await quota.renew(principal, lease), true);
    assert.ok((await expiry()).getTime() >= first.getTime() - 1_000);
    // Scaduta: non si rinnova più, e al prossimo ingresso il suo posto si libera.
    await store.streamLeases.updateOne(
      { _id, 'leases.id': lease },
      { $set: { 'leases.$.expiresAt': new Date(0) } },
    );
    assert.equal(await quota.renew(principal, lease), false);
  } finally {
    await quota.release(principal, lease);
  }
});

test('tempo reale: 12 connessioni nello stesso istante, ne entrano solo quante ammesse', async () => {
  const quota = app.get(StreamQuota);
  const principal = `user:${randomUUID()}`;
  const leases = Array.from({ length: 12 }, () => randomUUID());
  const accepted = await Promise.all(leases.map((lease) => quota.acquire(principal, lease)));
  assert.equal(accepted.filter(Boolean).length, config.REALTIME_USER_CONNECTIONS);
  const saved = await store.streamLeases.findOne({ _id: storeKey(principal) });
  assert.equal(saved.leases.length, config.REALTIME_USER_CONNECTIONS);
  // Chiusa una connessione, ne entra un'altra.
  await quota.release(principal, leases[accepted.indexOf(true)]);
  assert.equal(await quota.acquire(principal, randomUUID()), true);
});

/**
 * Un MongoDB «in ritardo»: una porta che all'inizio rifiuta i collegamenti e, dopo open(), li
 * inoltra alla prima copia vera del replica set. Il driver poi trova da solo le altre copie.
 */
async function lateMongo() {
  const [, hosts] = /^mongodb:\/\/[^@]*@([^/]+)\//.exec(config.BFF_MONGODB_URL);
  const [host, port = '27017'] = hosts.split(',')[0].split(':');
  const probe = createTcpServer();
  await new Promise((done) => probe.listen(0, '127.0.0.1', done));
  const free = probe.address().port;
  await new Promise((done) => probe.close(done));
  const sockets = new Set();
  const proxy = createTcpServer((socket) => {
    const upstream = tcpConnect(Number(port), host);
    for (const [one, other] of [
      [socket, upstream],
      [upstream, socket],
    ]) {
      sockets.add(one);
      one.on('error', () => other.destroy());
      one.on('close', () => {
        sockets.delete(one);
        other.destroy();
      });
    }
    socket.pipe(upstream).pipe(socket);
  });
  return {
    url: config.BFF_MONGODB_URL.replace(`@${hosts}/`, `@127.0.0.1:${free}/`),
    open: () => new Promise((done) => proxy.listen(free, '127.0.0.1', done)),
    async close() {
      for (const socket of sockets) socket.destroy();
      if (proxy.listening) await new Promise((done) => proxy.close(done));
    },
  };
}

test('MongoDB del BFF non ancora pronto all’avvio: 503 sulle API e sessione leggibile; quando MongoDB arriva, il BFF si riprende da solo', async () => {
  const { cookie } = await login('outsider');
  const mongo = await lateMongo();
  // Una copia del BFF che parte prima di MongoDB, come quando tutti i container ripartono insieme.
  const late = await createApplication(
    AppModule.configure({ ...config, BFF_MONGODB_URL: mongo.url, AMQP_URL: undefined }),
  );
  late.useLogger(false);
  await late.listen(0, '127.0.0.1');
  const origin = `http://127.0.0.1:${late.getHttpServer().address().port}`;
  try {
    assert.equal((await fetch(`${origin}/health/ready`)).status, 503);
    assert.equal((await fetch(`${origin}/health/live`)).status, 200);
    const session = await fetch(`${origin}/api/v1/auth/session`, { headers: { cookie } });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).user.email, 'outsider@eventflow.test');
    const unavailable = await fetch(`${origin}/api/v1/organizations`, { headers: { cookie } });
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).code, 'GATEWAY_UNAVAILABLE');
    // MongoDB diventa raggiungibile: senza riavviare il BFF, tornano prontezza e API.
    await mongo.open();
    await eventually(
      async () => (await fetch(`${origin}/health/ready`)).status,
      (status) => status === 200,
    );
    assert.equal(
      (await fetch(`${origin}/api/v1/organizations`, { headers: { cookie } })).status,
      200,
    );
  } finally {
    await late.close();
    await mongo.close();
  }
});
