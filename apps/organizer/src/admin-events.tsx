import { useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Badge, Button, Dialog, EmptyState, Field, Loading, Select } from '@eventflow/ui';
import type { paths } from '@eventflow/api-client';
import { EventSales } from './admin-reports';
import { api, unwrap } from './api';
import { EventFacts, placeText } from './event-summary';
import { ErrorMessage } from './feedback';
import { eventStates } from './staff-area';
import { formatInZone } from './zone-time';

type Query = NonNullable<paths['/api/v1/admin/events']['get']['parameters']['query']>;
export type EventFilters = Omit<Query, 'page' | 'pageSize'>;
const PUBLISHED_STATES = ['PUBBLICATO', 'IN_CORSO', 'CONCLUSO'] as const;

/** UC-ADM-04: gli eventi pubblicati da tutti gli organizzatori, in sola consultazione. */
export function AdminEvents({ onOpenOrganizer }: { onOpenOrganizer?: (id: string) => void }) {
  const [filters, setFilters] = useState<EventFilters>({});
  const organizers = useQuery({
    queryKey: ['admin-organizers', ''],
    queryFn: async () => unwrap(await api.client.GET('/api/v1/admin/organizers', {})),
  });
  const categories = useQuery({
    queryKey: ['admin-categories'],
    queryFn: async () => unwrap(await api.client.GET('/api/v1/admin/categories')),
  });
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const chosen = Object.entries(Object.fromEntries(data)).filter(([, value]) => value !== '');
    setFilters(Object.fromEntries(chosen) as EventFilters);
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Eventi della piattaforma</h2>
          <p className="muted">Le bozze non compaiono: le vede solo il loro organizzatore.</p>
        </div>
      </div>
      <form
        className="admin-filters"
        role="search"
        aria-label="Filtri degli eventi"
        onSubmit={search}
        onReset={() => setFilters({})}
      >
        <Field label="Titolo" name="q" maxLength={160} />
        <Select label="Organizzatore" name="organizerId" defaultValue="">
          <option value="">Tutti</option>
          {organizers.data?.organizers.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select label="Categoria" name="categoryId" defaultValue="">
          <option value="">Tutte</option>
          {categories.data?.categories.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select label="Stato" name="state" defaultValue="">
          <option value="">Tutti</option>
          {PUBLISHED_STATES.map((state) => (
            <option key={state} value={state}>
              {eventStates[state]}
            </option>
          ))}
        </Select>
        <Field label="Dal" name="from" type="date" />
        <Field label="Al" name="to" type="date" />
        <div className="row-actions">
          <Button type="submit">Cerca</Button>
          <Button type="reset" variant="secondary">
            Azzera
          </Button>
        </div>
      </form>
      <ErrorMessage error={organizers.error ?? categories.error} />
      <PlatformEventList
        key={JSON.stringify(filters)}
        filters={filters}
        {...(onOpenOrganizer ? { onOpenOrganizer } : {})}
      />
    </>
  );
}

/** L'elenco paginato, usato anche nella scheda di un organizzatore (UC-ADM-01, flusso 5a). */
export function PlatformEventList({
  filters,
  onOpenOrganizer,
}: {
  filters: EventFilters;
  /** Se c'è, il nome dell'organizzatore apre la sua pagina (UC-ADM-04, flusso 5a). */
  onOpenOrganizer?: (id: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const events = useQuery({
    queryKey: ['admin-events', filters, page],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/admin/events', {
          params: { query: { ...filters, page } },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });
  if (events.isPending) return <Loading />;
  if (!events.data) return <ErrorMessage error={events.error} />;
  const { total, pages } = events.data;
  const filtered = Object.keys(filters).length > 0;
  if (total === 0)
    return (
      <EmptyState title={filtered ? 'Nessun risultato' : 'Nessun evento pubblicato'}>
        {filtered
          ? 'Nessun evento corrisponde ai criteri: cambia o azzera i filtri.'
          : 'Gli eventi compaiono qui quando un organizzatore li pubblica.'}
      </EmptyState>
    );
  return (
    <>
      <p className="muted" role="status">
        {total === 1 ? '1 evento' : `${total} eventi`}
      </p>
      <div className="admin-scroll">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">Titolo</th>
              <th scope="col">Organizzatore</th>
              <th scope="col">Categoria</th>
              <th scope="col">Data</th>
              <th scope="col">Luogo</th>
              <th scope="col">Stato</th>
            </tr>
          </thead>
          <tbody>
            {events.data.events.map((event) => (
              <tr key={event.id}>
                <td>
                  <button className="link-button" onClick={() => setSelected(event.id)}>
                    {event.title}
                  </button>
                </td>
                <td>
                  {onOpenOrganizer ? (
                    <button
                      className="link-button"
                      onClick={() => onOpenOrganizer(event.organizer.id)}
                    >
                      {event.organizer.name}
                    </button>
                  ) : (
                    event.organizer.name
                  )}
                </td>
                <td>{event.category.name}</td>
                <td>{formatInZone(event.startsAt, event.timeZone)}</td>
                <td>{placeText(event)}</td>
                <td>
                  <Badge>{eventStates[event.state]}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="row-actions" aria-label="Pagine degli eventi">
          <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Precedente
          </Button>
          <span>
            Pagina {page} di {pages}
          </span>
          <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Successiva
          </Button>
        </nav>
      )}
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title="Dettaglio dell’evento"
        description="Sola consultazione."
      >
        {selected && <PlatformEvent id={selected} />}
      </Dialog>
    </>
  );
}

function PlatformEvent({ id }: { id: string }) {
  const event = useQuery({
    queryKey: ['admin-event', id],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/admin/events/{eventId}', {
          params: { path: { eventId: id } },
        }),
      ),
  });
  if (event.isPending) return <Loading />;
  if (!event.data) return <ErrorMessage error={event.error} />;
  const { data } = event;
  return (
    <>
      {data.coverId && (
        <img
          className="cover-preview"
          src={`/api/v1/covers/${data.coverId}`}
          alt={`Locandina: ${data.title}`}
        />
      )}
      <h3>{data.title}</h3>
      <Badge>{eventStates[data.state]}</Badge>
      <p>{data.description}</p>
      <EventFacts
        event={{ ...data, organizerName: data.organizer.name, categoryName: data.category.name }}
      />
      <EventSales key={id} id={id} />
    </>
  );
}
