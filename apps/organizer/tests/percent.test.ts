import { expect, it } from 'vitest';
import { formatBasisPoints, parseBasisPoints } from '../src/percent';

it('legge e scrive l’aliquota della commissione con al massimo due decimali', () => {
  for (const [text, value] of [
    ['0', 0],
    ['5', 500],
    ['7,5', 750],
    ['7.25 %', 725],
    ['99,00', 9900],
  ] as const)
    expect(parseBasisPoints(text)).toBe(value);
  for (const text of ['', '-1', '99,01', '100', '1,234', 'cinque', '5,'])
    expect(() => parseBasisPoints(text)).toThrow('percentuale');
  expect(formatBasisPoints(725)).toBe('7,25%');
});
