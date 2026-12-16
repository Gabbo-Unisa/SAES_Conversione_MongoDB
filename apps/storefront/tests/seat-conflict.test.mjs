import assert from 'node:assert/strict';
import test from 'node:test';
import { splitLostSeats } from '../app/booking/seat-conflict.ts';

const seat = (seatId, row, number) => ({ seatId, sectorName: 'A', row, number });
const chosen = [seat('a', 1, 1), seat('b', 1, 2), seat('c', 2, 7)];

// UC-ACQ-02, 5a: si dice quali posti sono stati persi e si tengono gli altri.
test('lost seats are named and removed, the others stay selected', () => {
  const { kept, lost } = splitLostSeats(['b', 'c'], chosen);
  assert.deepEqual(
    kept.map(({ seatId }) => seatId),
    ['a'],
  );
  assert.equal(lost.length, 2);
  assert.ok(lost[0].includes('Fila 1, posto 2'));
  assert.ok(lost[1].includes('Fila 2, posto 7'));
});

test('without a list from the server nothing is removed, and unknown ids are ignored', () => {
  assert.equal(splitLostSeats(undefined, chosen).kept.length, 3);
  assert.deepEqual(splitLostSeats(['x'], chosen).lost, []);
  assert.equal(splitLostSeats(['x'], chosen).kept.length, 3);
});
