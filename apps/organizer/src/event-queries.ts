import { queryOptions } from '@tanstack/react-query';
import { api, queryClient, unwrap } from './api';

const PUBLICATION_POLL_INTERVAL_MS = 1_000;

const eventListKey = (organizationId: string) => ['events', organizationId] as const;

export function eventListOptions(organizationId: string) {
  return queryOptions({
    queryKey: eventListKey(organizationId),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/events', {
          params: { path: { id: organizationId } },
          signal,
        }),
      ),
    refetchInterval: ({ state }) =>
      state.data?.events.some(({ publication }) =>
        publication
          ? publication.state === 'PROVISIONING' ||
            publication.commandVersion > publication.acknowledgedVersion
          : false,
      )
        ? PUBLICATION_POLL_INTERVAL_MS
        : false,
  });
}

/** Il dettaglio aggiunge all'elenco la disposizione dei posti. Si rilegge a ogni apertura. */
export function eventDetailOptions(organizationId: string, eventId: string) {
  return queryOptions({
    queryKey: ['event', organizationId, eventId] as const,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/events/{eventId}', {
          params: { path: { id: organizationId, eventId } },
          signal,
        }),
      ),
    gcTime: 0,
    // Mentre si compila il modulo i dati non devono cambiare sotto le mani: se qualcun altro ha
    // modificato la bozza, il salvataggio risponde DRAFT_CHANGED.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Gli addetti assegnati a un evento li conosce Ticket (UC-STF-02). */
export function eventStaffOptions(organizerId: string, eventId: string) {
  return queryOptions({
    queryKey: ['event-staff', organizerId, eventId] as const,
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{organizerId}/events/{eventId}/staff', {
          params: { path: { organizerId, eventId } },
        }),
      ),
  });
}

/** Le categorie di evento attive, tra cui scegliere (UC-EVT-01, passo 2). */
export const activeCategoriesOptions = queryOptions({
  queryKey: ['event-categories'],
  queryFn: async () => unwrap(await api.client.GET('/api/v1/event-categories')),
});

export function invalidateEventList(organizationId: string) {
  return queryClient.invalidateQueries({ queryKey: eventListKey(organizationId), exact: true });
}
