import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, get } from 'node:http';
import { createGateway } from '../src/gateway.mjs';

test('gateway preserves same-origin routes and cookies, blocks private policy and handles unavailable upstream', async () => {
  const servers = [];
  const listen = async (server) => {
    servers.push(server);
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    return `http://127.0.0.1:${server.address().port}`;
  };
  try {
    const targets = {};
    for (const name of ['bff', 'organizer', 'storefront'])
      targets[name] = await listen(
        createServer((request, response) => {
          response.setHeader('set-cookie', 'session=opaque; HttpOnly; SameSite=Lax; Path=/');
          response.end(
            JSON.stringify({
              name,
              url: request.url,
              origin: request.headers.origin,
              idle: request.headers['x-saes-idle-ms'],
            }),
          );
        }),
      );
    const origin = await listen(createGateway(targets));
    for (const [path, name] of [
      ['/api/v1/auth/session', 'bff'],
      ['/organizer/?org=example', 'organizer'],
      ['/', 'storefront'],
    ]) {
      // x-saes-idle-ms (inattività dell'utente) deve arrivare al BFF così com'è.
      const response = await fetch(origin + path, { headers: { origin, 'x-saes-idle-ms': '42' } });
      assert.deepEqual(await response.json(), { name, url: path, origin, idle: '42' });
      assert.match(response.headers.get('set-cookie'), /HttpOnly/);
      assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    }
    assert.equal((await fetch(origin + '/internal/policy/check')).status, 404);
    // Token dei servizi e amministrazione interna di Better Auth: mai dall'esterno.
    for (const path of [
      '/api/v1/identity/service-token',
      '/api/v1/identity/admin/set-role',
      '/api/v1/identity/admin/ban-user',
    ])
      assert.equal((await fetch(origin + path, { method: 'POST' })).status, 404, path);
    assert.equal((await fetch(origin + '/organizer', { redirect: 'manual' })).status, 308);
    await new Promise((done) => {
      servers[0].closeAllConnections();
      servers[0].close(done);
    });
    const unavailable = await fetch(origin + '/api/v1/auth/session');
    const problem = await unavailable.json();
    assert.equal(unavailable.status, 503);
    assert.match(problem.message, /non è disponibile/);
    assert.equal(problem.requestId, unavailable.headers.get('x-request-id'));
    assert.equal((await fetch(origin + '/health/ready')).status, 200);
  } finally {
    await Promise.all(
      servers.map(
        (server) =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(done);
          }),
      ),
    );
  }
});

test('il gateway scrive l’indirizzo vero di chi chiama e ignora quello mandato dal browser', async () => {
  const upstream = createServer((request, response) =>
    response.end(JSON.stringify({ address: request.headers['x-real-ip'] ?? null })),
  );
  let gateway;
  try {
    await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
    const target = `http://127.0.0.1:${upstream.address().port}`;
    gateway = createGateway({ bff: target, identity: target });
    await new Promise((done) => gateway.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${gateway.address().port}`;
    for (const path of [
      '/api/v1/sales/9caab5f0-598d-4c5c-a39a-d3d518c1d84c/updates',
      '/api/v1/identity/get-session',
    ]) {
      const response = await fetch(origin + path, { headers: { 'x-real-ip': '203.0.113.1' } });
      assert.match((await response.json()).address, /127\.0\.0\.1$/, path);
    }
  } finally {
    for (const server of [gateway, upstream]) {
      if (!server?.listening) continue;
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }
});

test('gateway sends pages opened from another address to the official site address', async () => {
  const upstream = createServer((_request, response) => response.end('{}'));
  let gateway;
  try {
    await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
    const target = `http://127.0.0.1:${upstream.address().port}`;
    gateway = createGateway({
      storefront: target,
      canonicalOrigin: 'http://192.0.2.10:8080',
      otherOrigins: ['http://192.0.2.11:8080'],
    });
    await new Promise((done) => gateway.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${gateway.address().port}`;
    const moved = await fetch(origin + '/orders?x=1', { redirect: 'manual' });
    assert.equal(moved.status, 302);
    assert.equal(moved.headers.get('location'), 'http://192.0.2.10:8080/orders?x=1');
    // fetch non permette di cambiare l'header Host: qui serve node:http.
    const statusFrom = (host) =>
      new Promise((done, fail) =>
        get(origin + '/', { headers: { host } }, (response) => {
          response.resume();
          done(response.statusCode);
        }).once('error', fail),
      );
    assert.equal(await statusFrom('192.0.2.10:8080'), 200);
    // Un altro nome ufficiale del sito non viene rimandato; uno sconosciuto sì.
    assert.equal(await statusFrom('192.0.2.11:8080'), 200);
    assert.equal(await statusFrom('192.0.2.12:8080'), 302);
    assert.equal((await fetch(origin + '/health/ready')).status, 200);
  } finally {
    for (const server of [gateway, upstream])
      if (server) {
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
      }
  }
});

test('real gateway rate limits return retry metadata while health stays reachable', async () => {
  const upstream = createServer((_request, response) => response.end('{}'));
  let gateway;
  try {
    await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
    const target = `http://127.0.0.1:${upstream.address().port}`;
    gateway = createGateway({ bff: target, limits: { apiRequests: 1 } });
    await new Promise((done) => gateway.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${gateway.address().port}`;
    assert.equal((await fetch(origin + '/api/v1/events')).status, 200);
    const limited = await fetch(origin + '/api/v1/events', {
      headers: { 'x-forwarded-for': '203.0.113.1' },
    });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal(limited.headers.get('cache-control'), 'no-store');
    const body = await limited.json();
    assert.equal(body.code, 'RATE_LIMITED');
    assert.equal(body.retryable, true);
    assert.equal((await fetch(origin + '/health/ready')).status, 200);
  } finally {
    for (const server of [gateway, upstream])
      if (server) {
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
      }
  }
});

test('gateway lets bounded slow API operations finish and still times out regular requests', async () => {
  const upstream = createServer((_request, response) => {
    const timer = setTimeout(() => {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    }, 200);
    response.once('close', () => clearTimeout(timer));
  });
  let gateway;
  try {
    await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
    gateway = createGateway({
      bff: `http://127.0.0.1:${upstream.address().port}`,
      proxyTimeouts: { standardMs: 50, extendedApiMs: 3000 },
    });
    await new Promise((done) => gateway.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${gateway.address().port}`;
    const id = '9caab5f0-598d-4c5c-a39a-d3d518c1d84c';
    const event = `/api/v1/organizations/${id}/events/${id}`;
    const calls = [
      ['GET', `${event}/cover`, 200],
      ['POST', '/api/v1/reservations', 200],
      ['GET', '/api/v1/events', 503],
      ['GET', '/api/v1/orders', 503],
      ['GET', '/api/v1/reservations', 503],
    ];
    await Promise.all(
      calls.map(async ([method, path, status]) => {
        const response = await fetch(origin + path, { method, signal: AbortSignal.timeout(5000) });
        assert.equal(response.status, status, `${method} ${path}`);
        if (status === 503) assert.equal((await response.json()).code, 'UNAVAILABLE');
        else assert.deepEqual(await response.json(), {});
      }),
    );
  } finally {
    for (const server of [gateway, upstream]) {
      if (!server?.listening) continue;
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }
});

test('il gateway chiude un collegamento fermo prima del servizio, così non ne riusa uno già chiuso', async () => {
  // Il servizio annuncia 2 secondi e chiude dopo 3 (Node ne aggiunge uno): il gateway chiude dopo 1.
  const upstream = createServer((_request, response) => response.end('{}'));
  upstream.keepAliveTimeout = 2000;
  const closedBy = [];
  upstream.on('connection', (socket) => {
    const opened = performance.now();
    socket.once('close', () => closedBy.push(performance.now() - opened));
  });
  let gateway;
  try {
    await new Promise((done) => upstream.listen(0, '127.0.0.1', done));
    gateway = createGateway({ bff: `http://127.0.0.1:${upstream.address().port}` });
    await new Promise((done) => gateway.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${gateway.address().port}/api/v1/events`;
    assert.equal((await fetch(url)).status, 200);
    await new Promise((done) => setTimeout(done, 1800));
    assert.equal(closedBy.length, 1, 'il collegamento fermo è ancora aperto');
    assert.equal((await fetch(url)).status, 200);
  } finally {
    for (const server of [gateway, upstream]) {
      if (!server?.listening) continue;
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }
});
