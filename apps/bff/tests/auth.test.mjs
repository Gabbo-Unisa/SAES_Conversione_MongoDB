import assert from 'node:assert/strict';
import test from 'node:test';
import { readAuthConfig, safeReturnTo } from '../dist/auth/config.js';
import { AuthService } from '../dist/auth/auth.service.js';
import { csrfToken } from '../dist/auth/identity-client.js';

const config = {
  PUBLIC_ORIGIN: 'http://127.0.0.1:18000',
  IDENTITY_ISSUER: 'http://127.0.0.1:18000/api/v1/identity',
  BFF_MONGODB_URL: 'mongodb://bff:x@mongo1:27017/bff?replicaSet=rs0&authSource=bff',
  EVENTS_URL: 'http://127.0.0.1:4001',
};

test('returnTo permits internal pages and rejects external, encoded and API redirect targets', () => {
  assert.equal(safeReturnTo('/organizer/?tab=members'), '/organizer/?tab=members');
  for (const value of [
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    '/%2f%2fevil.test',
    '/%5cevil.test',
    '/\n/evil.test',
    '/api/v1/auth/login',
    '/x/../api/v1/auth/login',
    '%',
    undefined,
  ]) {
    assert.equal(safeReturnTo(value), '/organizer/');
  }
});
test('configuration forbids cleartext nonlocal identity and production origins', () => {
  assert.equal(readAuthConfig(config).secure, false);
  assert.equal(readAuthConfig(config).IDENTITY_URL, 'http://127.0.0.1:4005');
  assert.throws(() => readAuthConfig({ ...config, PUBLIC_ORIGIN: 'http://example.test' }));
  assert.throws(() => readAuthConfig({ ...config, NODE_ENV: 'production' }));
  assert.throws(() => readAuthConfig({ ...config, PUBLIC_ORIGIN: 'http://127.0.0.1:18000/extra' }));
});
test('every public name is a valid origin, and only those', () => {
  const names = {
    ...config,
    PUBLIC_ORIGINS: 'http://127.0.0.1:18000, http://localhost:18000',
  };
  const read = readAuthConfig(names);
  assert.deepEqual(read.PUBLIC_ORIGINS, ['http://127.0.0.1:18000', 'http://localhost:18000']);
  assert.deepEqual(readAuthConfig(config).PUBLIC_ORIGINS, [config.PUBLIC_ORIGIN]);
  assert.throws(() => readAuthConfig({ ...config, PUBLIC_ORIGINS: 'http://localhost:18000/x' }));
  assert.throws(() => readAuthConfig({ ...config, PUBLIC_ORIGINS: 'https://localhost:18000' }));
  assert.throws(() => readAuthConfig({ ...config, PUBLIC_ORIGINS: 'http://saes.test' }));
  const service = new AuthService(read, null, null);
  const token = 'a'.repeat(43);
  const request = (origin) => ({ header: (name) => ({ origin, 'x-csrf-token': token })[name] });
  assert.doesNotThrow(() => service.assertCsrf(request('http://localhost:18000'), token));
  assert.throws(
    () => service.assertCsrf(request('http://localhost:18001'), token),
    (error) => error.getStatus() === 403,
  );
});

test('mutations require both the session token and exact Origin', () => {
  const service = new AuthService(readAuthConfig(config), null, null);
  const token = 'a'.repeat(43);
  const request = (origin, csrf) => ({
    header: (name) => ({ origin, 'x-csrf-token': csrf })[name],
  });
  assert.doesNotThrow(() => service.assertCsrf(request(config.PUBLIC_ORIGIN, token), token));
  for (const requestValue of [
    request(undefined, token),
    request('https://evil.test', token),
    request(config.PUBLIC_ORIGIN, ''),
    request(config.PUBLIC_ORIGIN, 'b'.repeat(43)),
  ]) {
    assert.throws(
      () => service.assertCsrf(requestValue, token),
      (error) => error.getStatus() === 403,
    );
  }
});
test('the CSRF token depends on the session and does not reveal it', () => {
  const first = csrfToken('sessione-uno.firma');
  assert.equal(first, csrfToken('sessione-uno.firma'));
  assert.notEqual(first, csrfToken('sessione-due.firma'));
  assert.ok(!first.includes('sessione'));
  assert.equal(first.length, 43);
});
test('the session cookie is read verbatim and only under its own name', () => {
  const service = new AuthService(readAuthConfig(config), null, null);
  const read = (cookie) => service.readSessionCookie({ headers: { cookie } });
  assert.equal(read('a=1; saes.session_token=abc.def%3D; b=2'), 'abc.def%3D');
  assert.equal(read('xsaes.session_token=abc'), undefined);
  assert.equal(read('saes.session_token=bad value'), undefined);
  assert.equal(read(`saes.session_token=${'x'.repeat(2000)}`), undefined);
  assert.equal(read(undefined), undefined);
});
test('HTTPS sessions use the Secure cookie name and are cleared with a host-only cookie', () => {
  const service = new AuthService({ ...readAuthConfig(config), secure: true }, null, null);
  assert.equal(service.sessionCookieName(), '__Secure-saes.session_token');
  const cookie = service.expiredSessionCookie();
  for (const part of ['__Secure-saes.session_token=', 'Path=/', 'HttpOnly', 'Secure', 'Max-Age=0'])
    assert.ok(cookie.includes(part));
  assert.ok(!cookie.includes('Domain='));
});

// UC-ACC-02: un aggiornamento automatico della pagina non tiene viva la sessione.
test('solo le richieste fatte subito dopo un gesto dell’utente contano come attività', async () => {
  const seen = [];
  const identity = {
    session: async (_cookie, _token, activity) => {
      seen.push(activity);
      return { id: 's', user: { passwordChangeRequired: false } };
    },
  };
  const service = new AuthService(readAuthConfig(config), null, identity);
  const token = 'a'.repeat(43);
  const request = (idle, method = 'GET') => ({
    method,
    headers: { cookie: `saes.session_token=${token}` },
    header: (name) => (name === 'x-saes-idle-ms' ? idle : undefined),
  });
  for (const idle of [undefined, '0', '90000', '1800000', '120001'])
    await service.requireSession(request(idle));
  assert.deepEqual(seen, [true, true, true, false, false]);
  // Una scrittura (per esempio un ingresso registrato dopo la scansione) conta sempre.
  seen.length = 0;
  await service.requireSession(request('1800000', 'POST'));
  assert.deepEqual(seen, [true]);
  // Chi chiede esplicitamente di non contare (per esempio il controllo periodico) non conta mai.
  seen.length = 0;
  await service.requireSession(request('0'), { activity: false });
  assert.deepEqual(seen, [false]);
});
