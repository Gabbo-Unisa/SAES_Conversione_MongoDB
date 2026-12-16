import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, Loading } from '@eventflow/ui';
import { api, unwrap, type Schemas } from './api';
import { ErrorMessage } from './feedback';
import { formatInZone, formatTimeInZone } from './zone-time';

const CheckIn = lazy(() => import('./check-in').then(({ CheckIn }) => ({ default: CheckIn })));
const ASSIGNED_EVENTS_REFRESH_MS = 60_000;

export const eventStates = {
  BOZZA: 'Bozza',
  PUBBLICATO: 'Pubblicato',
  IN_CORSO: 'In corso',
  CONCLUSO: 'Concluso',
} satisfies Record<Schemas['AssignedEvent']['state'], string>;

/** UC-ACS-01: gli eventi assegnati all'addetto, in ordine di data. */
export function StaffArea() {
  const events = useQuery({
    queryKey: ['assigned-events'],
    queryFn: async () => unwrap(await api.client.GET('/api/v1/check-in/events')),
    refetchInterval: ASSIGNED_EVENTS_REFRESH_MS,
  });
  const [selected, setSelected] = useState<string | null>(null);
  if (selected)
    return (
      <Suspense fallback={<Loading />}>
        <CheckIn
          eventId={selected}
          onLeave={() => {
            setSelected(null);
            void events.refetch();
          }}
        />
      </Suspense>
    );
  return (
    <>
      <div className="section-heading">
        <div>
          <h3>I tuoi eventi</h3>
          <p className="muted">
            Gli eventi pubblicati o in corso a cui il gestore ti ha assegnato. Gli orari sono nel
            fuso orario dell’evento.
          </p>
        </div>
      </div>
      <ErrorMessage error={events.error} />
      {events.isPending && <Loading />}
      {events.data?.events.length === 0 && (
        <EmptyState title="Nessun evento assegnato">
          Quando il gestore ti assegna un evento pubblicato, lo trovi qui.
        </EmptyState>
      )}
      <div className="event-grid">
        {events.data?.events.map((event) => (
          <article className="event-card assigned-event" key={event.eventId}>
            <Badge>{eventStates[event.state]}</Badge>
            <h3>{event.title}</h3>
            <p>
              <time dateTime={event.startsAt}>{formatInZone(event.startsAt, event.timeZone)}</time>
            </p>
            <p>
              {event.venueName ? `${event.venueName} · ` : ''}
              {event.address}, {event.city}
            </p>
            <p className="muted">
              {event.window.open
                ? `Varchi aperti fino alle ${formatTimeInZone(event.window.closesAt, event.timeZone)}`
                : `Varchi chiusi: aprono ${formatInZone(event.window.opensAt, event.timeZone)}`}
            </p>
            <Button onClick={() => setSelected(event.eventId)}>Controllo ingressi</Button>
          </article>
        ))}
      </div>
    </>
  );
}
