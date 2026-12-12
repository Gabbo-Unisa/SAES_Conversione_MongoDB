import { expect, it } from 'vitest';
import { searchQuerySchema } from '../src/search';

it('bounds query work, rejects private fields and enforces coherent date and price ranges', () => {
  expect(searchQuerySchema.parse({ q: ' caffè ' }).q).toBe('caffè');
  expect(searchQuerySchema.parse({ page: '200', pageSize: '48' })).toMatchObject({
    page: 200,
    pageSize: 48,
  });
  for (const query of [
    { page: 201 },
    { pageSize: 49 },
    { q: 'x'.repeat(161) },
    { from: '2035-06-02', to: '2035-06-01' },
    { minPriceMinor: 200, maxPriceMinor: 100 },
    { organizationId: 'private' },
    { categoryId: 'concerti' },
    { sort: '_script' },
  ])
    expect(searchQuerySchema.safeParse(query).success).toBe(false);
});
