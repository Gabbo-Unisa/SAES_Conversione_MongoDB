import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIVE_WINDOW_MS, IDLE_HEADER, isBackgroundRequest } from '../dist/auth/activity.js';

// UC-ACC-02: un aggiornamento automatico non tiene viva la sessione.
test('una richiesta fatta subito dopo un gesto conta come attività, una molto dopo no', () => {
  assert.equal(IDLE_HEADER, 'x-saes-idle-ms');
  assert.equal(isBackgroundRequest('0'), false);
  assert.equal(isBackgroundRequest(String(ACTIVE_WINDOW_MS)), false);
  assert.equal(isBackgroundRequest(String(ACTIVE_WINDOW_MS + 1)), true);
  assert.equal(isBackgroundRequest('1800000'), true);
});

// Le scritture le fa sempre una persona: per esempio lo staff che registra un ingresso dopo una
// scansione con la fotocamera, senza toccare lo schermo.
test('le scritture contano sempre come attività, le letture no', () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'post'])
    assert.equal(isBackgroundRequest('1800000', method), false, method);
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'get'])
    assert.equal(isBackgroundRequest('1800000', method), true, method);
});

test('senza l’intestazione, o con valori strani, la richiesta conta come attività', () => {
  for (const value of [undefined, '', 'abc', '-5', '1.5', '1e9', '9'.repeat(40)])
    assert.equal(isBackgroundRequest(value), false, String(value));
});
