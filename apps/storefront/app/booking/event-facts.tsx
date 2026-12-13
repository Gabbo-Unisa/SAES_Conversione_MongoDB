'use client';
import { useQuery } from '@tanstack/react-query';
import { unwrap } from '@eventflow/api-client';
import { formatEventDateTime, venueAddress } from '../format';
import type { BuyerApi } from './client';

export function useEvent(api: BuyerApi, id: string) {
  return useQuery({
    queryKey: ['order-event', id],
    queryFn: async ({ signal }) =>
      unwrap(await api.client.GET('/api/v1/events/{id}', { params: { path: { id } }, signal })),
  });
}

/** Data, ora e luogo dell'evento: il cliente li rivede prima di pagare e sui biglietti. */
export function EventFacts({ event }: { event: ReturnType<typeof useEvent>['data'] }) {
  if (!event) return null;
  return (
    <p>
      <time dateTime={event.startsAt}>{formatEventDateTime(event.startsAt, event.timeZone)}</time>
      {' · '}
      {venueAddress(event)}, {event.city}
    </p>
  );
}
