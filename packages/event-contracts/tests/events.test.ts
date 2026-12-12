import { expect, it } from 'vitest';
import { eventState } from '../src/events';

const schedule = {
  startsAt: new Date('2035-06-01T18:00:00Z'),
  endsAt: new Date('2035-06-01T20:00:00Z'),
};
const at = (iso: string) => new Date(iso);

it('Pubblicato, In corso e Concluso dipendono solo da inizio (incluso) e fine (inclusa)', () => {
  const event = { status: 'PUBBLICATO' as const, schedule };
  expect(eventState(event, at('2035-06-01T17:59:59.999Z'))).toBe('PUBBLICATO');
  expect(eventState(event, at('2035-06-01T18:00:00Z'))).toBe('IN_CORSO');
  expect(eventState(event, at('2035-06-01T19:59:59.999Z'))).toBe('IN_CORSO');
  expect(eventState(event, at('2035-06-01T20:00:00Z'))).toBe('CONCLUSO');
});

it('una bozza resta tale qualunque sia la sua data', () => {
  expect(eventState({ status: 'BOZZA', schedule }, at('2036-01-01T00:00:00Z'))).toBe('BOZZA');
  expect(eventState({ status: 'BOZZA', schedule: null }, at('2036-01-01T00:00:00Z'))).toBe('BOZZA');
});
