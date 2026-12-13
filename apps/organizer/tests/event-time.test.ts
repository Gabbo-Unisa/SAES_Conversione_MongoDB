import { describe, expect, it } from 'vitest';
import { localTimeChoices, localTimeToUtc, parsePrice, utcToLocal } from '../src/event-time';

describe('event schedule conversion', () => {
  it('requires an explicit offset during the autumn DST overlap', () => {
    expect(localTimeChoices('2030-10-27T02:30', 'Europe/Rome').map((item) => item.offset)).toEqual([
      '+02:00',
      '+01:00',
    ]);
    expect(() => localTimeToUtc('2030-10-27T02:30', 'Europe/Rome', '')).toThrow('due volte');
    expect(localTimeToUtc('2030-10-27T02:30', 'Europe/Rome', '+01:00')).toBe(
      '2030-10-27T01:30:00.000Z',
    );
  });
  it('rejects a nonexistent spring time instead of silently moving it forward', () => {
    expect(localTimeChoices('2030-03-31T02:30', 'Europe/Rome')).toEqual([]);
    expect(() => localTimeToUtc('2030-03-31T02:30', 'Europe/Rome', '')).toThrow('non esiste');
  });
  it('round-trips an explicit instant independently of the browser system timezone', () => {
    const local = utcToLocal('2030-06-01T16:00:00Z', 'Europe/Rome');
    expect(local.value).toBe('2030-06-01T18:00');
    expect(localTimeToUtc(local.value, 'Europe/Rome', local.offset)).toBe(
      '2030-06-01T16:00:00.000Z',
    );
    expect(() => localTimeToUtc(local.value, 'Invalid/Zone', '')).toThrow();
  });
  it('converts decimal money to integer cents without accepting fractions of cents', () => {
    expect(parsePrice('19,90')).toBe(1990);
    expect(parsePrice('0.29')).toBe(29);
    // I biglietti gratuiti sono ammessi.
    expect(parsePrice('0')).toBe(0);
    for (const value of ['', '-1', '1.001', 'NaN', '1e4', '1 000', '1000001'])
      expect(() => parsePrice(value)).toThrow();
  });
});
