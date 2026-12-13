'use client';
import { useQuery } from '@tanstack/react-query';
import { unwrap, type Schemas } from '@eventflow/api-client';
import { formatEventDateTime, venueAddress } from '../format';
import type { BuyerApi } from './client';

export function useEvent(api: BuyerApi, id: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['order-event', id],
    queryFn: async ({ signal }) =>
      unwrap(await api.client.GET('/api/v1/events/{id}', { params: { path: { id } }, signal })),
  });
}

/** Data, ora e luogo dell'evento: il cliente li rivede prima di pagare e sui biglietti. */
export function EventFacts({ event }: { event: Schemas['EventFacts'] | undefined }) {
  if (!event) return null;
  return (
    <p>
      <time dateTime={event.startsAt}>{formatEventDateTime(event.startsAt, event.timeZone)}</time>
      {' · '}
      {venueAddress(event)}, {event.city}
    </p>
  );
}

/** L'ordine ricorda il titolo del giorno dell'acquisto: qui si mostra quello attuale (UC-EVT-02). */
export function EventTitle({
  api,
  item,
}: {
  api: BuyerApi;
  item: { eventId: string; title: string };
}) {
  return useEvent(api, item.eventId).data?.title ?? item.title;
}
