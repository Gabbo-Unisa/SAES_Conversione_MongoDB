import assert from 'node:assert/strict';
import test from 'node:test';
import { createIdleTracker, IDLE_HEADER } from '../dist/index.js';

// UC-ACC-02: solo i gesti dell'utente azzerano il tempo di inattività.
test('il tempo di inattività riparte solo da un gesto vero dell’utente', () => {
  const target = new EventTarget();
  let clock = 1_000;
  const tracker = createIdleTracker(target, () => clock);
  clock += 90_000;
  assert.equal(tracker.idleMilliseconds(), 90_000);
  // Un aggiornamento automatico non è un gesto: nessun evento, il tempo continua a correre.
  clock += 30_000;
  assert.equal(tracker.idleMilliseconds(), 120_000);
  for (const name of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll']) {
    clock += 5_000;
    target.dispatchEvent(new Event(name));
    assert.equal(tracker.idleMilliseconds(), 0, name);
  }
  // Un movimento del mouse da solo non basta a dire che c'è qualcuno.
  clock += 10_000;
  target.dispatchEvent(new Event('mousemove'));
  assert.equal(tracker.idleMilliseconds(), 10_000);
});

test('l’intestazione ha il nome che il BFF si aspetta', () => {
  assert.equal(IDLE_HEADER, 'x-saes-idle-ms');
});
