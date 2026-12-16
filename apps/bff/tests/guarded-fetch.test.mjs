import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { circuitFor, guardedFetch } from '../dist/guarded-fetch.js';

// Il gateway non aspetta un servizio che non risponde: dopo qualche 5xx il circuito si apre.
test('after repeated 502 answers the gateway refuses at once, with no request to the service', async () => {
  let requests = 0;
  const app = createServer((request, response) => {
    request.resume();
    requests++;
    response.writeHead(502).end('{}');
  });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${app.address().port}/api/v1/x`;
    for (let i = 0; i < 5; i++) assert.equal((await guardedFetch(url)).status, 502);
    assert.equal(circuitFor(new URL(url)).state, 'OPEN');
    await assert.rejects(guardedFetch(url), { name: 'CircuitOpenError' });
    assert.equal(requests, 5);
  } finally {
    app.close();
  }
});

test('answers below 500 keep the circuit closed', async () => {
  const app = createServer((request, response) => {
    request.resume();
    response.writeHead(404).end('{}');
  });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${app.address().port}/api/v1/x`;
    for (let i = 0; i < 8; i++) assert.equal((await guardedFetch(url)).status, 404);
    assert.equal(circuitFor(new URL(url)).state, 'CLOSED');
  } finally {
    app.close();
  }
});

// Un 503 voluto (per esempio Order quando Reservation è fermo) non è il servizio che non risponde.
test('a deliberate 503 does not open the circuit', async () => {
  const app = createServer((request, response) => {
    request.resume();
    response.writeHead(503).end('{}');
  });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${app.address().port}/api/v1/x`;
    for (let i = 0; i < 8; i++) assert.equal((await guardedFetch(url)).status, 503);
    assert.equal(circuitFor(new URL(url)).state, 'CLOSED');
  } finally {
    app.close();
  }
});
