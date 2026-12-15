import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';
import { ReviewsController } from '../dist/reviews.controller.js';

async function server(handle) {
  const app = createServer((request, response) => {
    request.resume();
    handle(request, response);
  });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${app.address().port}`,
    async close() {
      app.closeAllConnections();
      await new Promise((resolve) => app.close(resolve));
    },
  };
}
const response = () => ({
  locals: {
    requestId: randomUUID(),
    traceparent: '00-0123456789abcdef0123456789abcdef-0123456789abcdef-01',
  },
  setHeader() {},
  status(value) {
    this.statusCode = value;
    return this;
  },
  json(value) {
    this.body = value;
  },
});
const request = (method, id, suffix = '', body) => ({
  method,
  path: `/api/v1/events/${id}/reviews${suffix}`,
  originalUrl: `/api/v1/events/${id}/reviews${suffix}`,
  body,
});

// UC-CAT-01 (6c) e UC-CAT-02: la lettura è pubblica, il modulo e lo stato del cliente no.
test('media e recensioni si leggono senza accesso; modulo e stato del cliente chiedono la sessione', async () => {
  const seen = [];
  const reviews = await server((req, res) => {
    seen.push([req.method, req.url, req.headers.authorization ?? null]);
    res.writeHead(req.method === 'POST' ? 201 : 200, { 'content-type': 'application/json' });
    res.end('{}');
  });
  let sessions = 0;
  const auth = {
    config: { REVIEWS_URL: reviews.origin },
    store: { rateLimit: async () => {} },
    assertCsrf: () => {},
    requireSession: async () => {
      sessions++;
      return { session: { user: { sub: 'cliente' }, csrf: 'c', accessToken: 'token-di-prova' } };
    },
  };
  const controller = new ReviewsController(auth);
  const id = randomUUID();
  try {
    const list = response();
    await controller.list(id, request('GET', id), list);
    assert.equal(sessions, 0);
    await controller.mine(id, request('GET', id, '/mine'), response());
    const created = response();
    await controller.create(id, request('POST', id, '', { rating: 5 }), created);
    assert.equal(sessions, 2);
    assert.equal(created.statusCode, 201);
    assert.deepEqual(seen, [
      ['GET', `/api/v1/events/${id}/reviews`, null],
      ['GET', `/api/v1/events/${id}/reviews/mine`, 'Bearer token-di-prova'],
      ['POST', `/api/v1/events/${id}/reviews`, 'Bearer token-di-prova'],
    ]);
    // Un id che non è un UUID non arriva al servizio.
    await assert.rejects(controller.list('non-un-id', request('GET', 'non-un-id'), response()));
    assert.equal(seen.length, 3);
  } finally {
    await reviews.close();
  }
});

test('se Review è fermo il cliente lo sa, senza perdere il resto della pagina', async () => {
  const stopped = await server((_req, res) => res.writeHead(503).end('{}'));
  const controller = new ReviewsController({ config: { REVIEWS_URL: stopped.origin } });
  const id = randomUUID();
  try {
    await assert.rejects(controller.list(id, request('GET', id), response()), (error) => {
      assert.deepEqual([error.getStatus(), error.getResponse().code], [503, 'REVIEWS_UNAVAILABLE']);
      return /recensioni/.test(error.getResponse().message);
    });
  } finally {
    await stopped.close();
  }
});
