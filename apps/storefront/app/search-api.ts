import { createApiClient, unwrap } from '@eventflow/api-client';

const SEARCH_REQUEST_TIMEOUT_MS = 6_000;

export type Search = Record<string, string | string[] | undefined>;
export const filterKeys = [
  'q',
  'city',
  'categoryId',
  'organizerId',
  'from',
  'to',
  'page',
  'pageSize',
  'sort',
  'minPrice',
  'maxPrice',
] as const;

export class SearchInputError extends Error {}
export function priceMinor(value: string | string[] | undefined) {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !/^\d{1,7}(?:[.,]\d{1,2})?$/.test(value))
    throw new SearchInputError('Inserisci un prezzo in euro, al massimo con i centesimi.');
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (minor > 100_000_000) throw new SearchInputError('Il prezzo non può superare 1.000.000 €.');
  return minor;
}
export async function searchEvents(search: Search) {
  for (const key of filterKeys)
    if (Array.isArray(search[key]))
      throw new SearchInputError('Indica ogni filtro una sola volta.');
  const text = (key: string) => (typeof search[key] === 'string' ? search[key] : '');
  const { client } = createApiClient(process.env.BFF_URL ?? 'http://127.0.0.1:4000');
  const sort = text('sort') || (text('q') ? 'relevance' : 'date');
  const minPriceMinor = priceMinor(search.minPrice),
    maxPriceMinor = priceMinor(search.maxPrice);
  if (!['relevance', 'date', 'price_asc', 'price_desc'].includes(sort))
    throw new SearchInputError('Scegli un ordinamento dall’elenco.');
  return unwrap(
    await client.GET('/api/v1/search/events', {
      cache: 'no-store',
      signal: AbortSignal.timeout(SEARCH_REQUEST_TIMEOUT_MS),
      params: {
        query: {
          q: text('q'),
          city: text('city'),
          ...(text('categoryId') && { categoryId: text('categoryId') }),
          ...(text('organizerId') && { organizerId: text('organizerId') }),
          ...(text('from') && { from: text('from') }),
          ...(text('to') && { to: text('to') }),
          ...(minPriceMinor !== undefined && { minPriceMinor }),
          ...(maxPriceMinor !== undefined && { maxPriceMinor }),
          page: Number(text('page') || 1),
          pageSize: Number(text('pageSize') || 12),
          sort: sort as 'relevance' | 'date' | 'price_asc' | 'price_desc',
        },
      },
    }),
  );
}
