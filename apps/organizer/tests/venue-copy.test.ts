import { expect, test } from 'vitest';
import { fitLayoutToCategories } from '../src/venue-copy';

const layout = {
  rows: 2,
  columns: 2,
  defaultCategoryId: 'standard',
  overrides: [
    { row: 1, number: 1, categoryId: 'premium', disabled: false },
    { row: 1, number: 2, categoryId: 'standard', disabled: true },
  ],
};

test('a seat whose category does not exist here is left without category (disabled)', () => {
  const copied = fitLayoutToCategories(layout, new Set(['standard']), 'standard');
  // Solo il posto «premium» perde la categoria; quello già disattivato resta disattivato.
  expect(copied.withoutCategory).toBe(1);
  const disabled = copied.layout.overrides.filter((seat) => seat.disabled);
  expect(disabled.map(({ row, number }) => [row, number])).toEqual([
    [1, 1],
    [1, 2],
  ]);
  expect(copied.layout.defaultCategoryId).toBe('standard');
});

test('when the default category is unknown every seat without its own category is disabled', () => {
  const copied = fitLayoutToCategories(layout, new Set(['premium']), 'premium');
  expect(copied.layout.defaultCategoryId).toBe('premium');
  // 4 posti: (1,1) premium resta attivo, gli altri 3 non hanno una categoria valida.
  expect(copied.withoutCategory).toBe(2);
  expect(copied.layout.overrides.filter((seat) => !seat.disabled)).toHaveLength(1);
});

test('with all categories known the layout is unchanged', () => {
  const copied = fitLayoutToCategories(layout, new Set(['standard', 'premium']), 'standard');
  expect(copied.withoutCategory).toBe(0);
  expect(copied.layout.overrides).toEqual(layout.overrides);
});
