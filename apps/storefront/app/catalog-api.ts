import { cache } from 'react';
import { notFound } from 'next/navigation';
import { createApiClient, unwrap } from '@eventflow/api-client';
import { filterKeys, type Search } from './search-api';

const CATALOG_REQUEST_TIMEOUT_MS = 5_000;

function client() {
  return createApiClient(process.env.BFF_URL ?? 'http://127.0.0.1:4000').client;
}
export const getEvent = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await client().GET('/api/v1/events/{id}', {
    params: { path: { id } },
    cache: 'no-store',
    signal: AbortSignal.timeout(CATALOG_REQUEST_TIMEOUT_MS),
  });
  if (result.response.status === 404 || result.response.status === 422) notFound();
  return unwrap(result);
});
export function pageLink(search: Search, page: number) {
  const params = new URLSearchParams();
  for (const key of filterKeys)
    if (key !== 'page' && typeof search[key] === 'string' && search[key])
      params.set(key, search[key]);
  if (page > 1) params.set('page', String(page));
  return `/?${params}`;
}

/** La pagina pubblica di un organizzatore (UC-CAT-01, flusso 6d; UC-EVT-06). */
export const getOrganizerPage = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await client().GET('/api/v1/organizers/{id}/page', {
    params: { path: { id } },
    cache: 'no-store',
    signal: AbortSignal.timeout(CATALOG_REQUEST_TIMEOUT_MS),
  });
  if (result.response.status === 404 || result.response.status === 422) notFound();
  return unwrap(result);
});
/** Il modello dei biglietti dell'organizzatore: se non risponde si stampa il biglietto semplice. */
export async function getTicketTemplate(id: string) {
  const result = await client().GET('/api/v1/organizers/{id}/ticket-template', {
    params: { path: { id } },
    cache: 'no-store',
    signal: AbortSignal.timeout(CATALOG_REQUEST_TIMEOUT_MS),
  });
  return result.response.ok ? (result.data ?? null) : null;
}
