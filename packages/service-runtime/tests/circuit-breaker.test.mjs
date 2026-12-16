import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, CircuitBreaker, CircuitOpenError } from '../dist/index.js';

const down = () => Promise.reject(new Error('timeout'));
const up = () => Promise.resolve('ok');

function breaker(extra = {}) {
  const clock = { now: 0 };
  const changes = [];
  const circuit = new CircuitBreaker('reservations', {
    failureThreshold: 3,
    resetTimeoutMs: 1000,
    now: () => clock.now,
    onChange: (state) => changes.push(state),
    ...extra,
  });
  return { circuit, clock, changes };
}

test('closed: calls pass and failures that are not consecutive do not open the circuit', async () => {
  const { circuit } = breaker();
  for (let i = 0; i < 5; i++) {
    await assert.rejects(circuit.run(down));
    await assert.rejects(circuit.run(down));
    assert.equal(await circuit.run(up), 'ok');
  }
  assert.equal(circuit.state, 'CLOSED');
});

test('open: after the threshold calls are refused at once, without running the action', async () => {
  const { circuit, changes } = breaker();
  for (let i = 0; i < 3; i++) await assert.rejects(circuit.run(down));
  assert.equal(circuit.state, 'OPEN');
  let called = false;
  await assert.rejects(
    circuit.run(() => {
      called = true;
      return up();
    }),
    CircuitOpenError,
  );
  assert.equal(called, false);
  assert.deepEqual(changes, ['OPEN']);
});

test('half-open: after the wait only one probe passes; success closes the circuit', async () => {
  const { circuit, clock, changes } = breaker();
  for (let i = 0; i < 3; i++) await assert.rejects(circuit.run(down));
  clock.now = 1000;
  let release;
  const probe = circuit.run(() => new Promise((resolve) => (release = () => resolve('ok'))));
  assert.equal(circuit.state, 'HALF_OPEN');
  // Mentre la prova è in corso nessun'altra chiamata passa.
  await assert.rejects(circuit.run(up), CircuitOpenError);
  release();
  assert.equal(await probe, 'ok');
  assert.equal(circuit.state, 'CLOSED');
  assert.equal(await circuit.run(up), 'ok');
  assert.deepEqual(changes, ['OPEN', 'HALF_OPEN', 'CLOSED']);
});

test('half-open: a failed probe reopens the circuit for a new wait', async () => {
  const { circuit, clock } = breaker();
  for (let i = 0; i < 3; i++) await assert.rejects(circuit.run(down));
  clock.now = 1000;
  await assert.rejects(circuit.run(down), /timeout/);
  assert.equal(circuit.state, 'OPEN');
  clock.now = 1500;
  await assert.rejects(circuit.run(up), CircuitOpenError);
  clock.now = 2000;
  assert.equal(await circuit.run(up), 'ok');
  assert.equal(circuit.state, 'CLOSED');
});

test('a 4xx refusal is a valid answer: it never counts as a failure', async () => {
  const { circuit } = breaker();
  for (let i = 0; i < 10; i++)
    await assert.rejects(circuit.run(() => Promise.reject(new ApiError(409, 'CONFLICT', 'no'))));
  assert.equal(circuit.state, 'CLOSED');
  // Un 5xx sì.
  for (let i = 0; i < 3; i++)
    await assert.rejects(circuit.run(() => Promise.reject(new ApiError(503, 'DOWN', 'giù'))));
  assert.equal(circuit.state, 'OPEN');
});

test('a 5xx response counts as a failure through fetch-like results', async () => {
  const { circuit } = breaker();
  const response = (status) => Promise.resolve({ status });
  for (let i = 0; i < 3; i++)
    assert.equal(
      (await circuit.run(() => response(502), { isFailedResult: (r) => r.status >= 500 })).status,
      502,
    );
  assert.equal(circuit.state, 'OPEN');
});
