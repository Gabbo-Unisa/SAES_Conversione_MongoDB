import assert from 'node:assert/strict';
import test from 'node:test';
import { newId } from '../dist/index.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Sito aperto in HTTP da un altro dispositivo: il browser non offre crypto.randomUUID().
test('senza crypto.randomUUID si ottiene comunque un UUID versione 4 valido', () => {
  const insecure = { getRandomValues: (array) => globalThis.crypto.getRandomValues(array) };
  const ids = new Set(Array.from({ length: 200 }, () => newId(insecure)));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, uuid);
  // Con tutti i byte a zero o a uno la versione e la variante restano giuste.
  for (const fill of [0x00, 0xff])
    assert.match(newId({ getRandomValues: (array) => array.fill(fill) }), uuid);
});

test('quando crypto.randomUUID c’è, si usa quello', () => {
  const id = '3f2b7c0e-0d8a-4b8e-9f0a-1c2d3e4f5a6b';
  assert.equal(newId({ getRandomValues: () => assert.fail(), randomUUID: () => id }), id);
  assert.match(newId(), uuid);
});
