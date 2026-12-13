import { useCallback, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, Field, Loading, Select } from '@eventflow/ui';
import { formatLocalDateTime, formatMoney } from '@eventflow/ui/format';
import { api, queryClient, unwrap, type Schemas } from './api';
import { eventListOptions } from './event-queries';
import { EventTickets } from './event-tickets';
import { ErrorMessage } from './feedback';
import { formatBasisPoints } from './percent';
import { useLiveUpdates } from './use-live-updates';
import { liveQueryPollInterval } from '@eventflow/api-client';
import { seatLabel } from '@eventflow/event-contracts';

/** UC-REP-01: del cliente si mostrano solo nome, cognome ed email. */
function customerLabel(customer: Schemas['OrganizerOrder']['customer']) {
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(' ');
  if (name && customer.email) return `${name} · ${customer.email}`;
  return name || customer.email || 'dati non disponibili';
}

/**
 * UC-REP-01: gli ordini completati degli eventi dell'organizzatore, con la commissione della
 * piattaforma e il ricavo netto.
 */
export function OrganizerOrders({ id }: { id: string }) {
  const [eventId, setEventId] = useState('');
  const [view, setView] = useState<'orders' | 'tickets'>('orders');
  const events = useQuery(eventListOptions(id));
  const published =
    events.data?.events.filter((event) => event.publication?.state === 'PUBLISHED') ?? [];
  const selected = eventId || published[0]?.id;
  return (
    <section aria-label="Ordini e biglietti">
      <h2>Ordini e biglietti</h2>
      <p>Gli ordini completati di ogni evento pubblicato e i biglietti emessi.</p>
      <ErrorMessage error={events.error} />
      {events.isPending && <Loading />}
      {published.length > 0 ? (
        <>
          <Select
            label="Evento"
            value={selected}
            onChange={(event) => setEventId(event.target.value)}
          >
            {published.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title}
              </option>
            ))}
          </Select>
          <div className="row-actions">
            {(
              [
                ['orders', 'Ordini'],
                ['tickets', 'Biglietti emessi'],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                variant={view === key ? 'primary' : 'secondary'}
                aria-pressed={view === key}
                onClick={() => setView(key)}
              >
                {label}
              </Button>
            ))}
          </div>
          {selected &&
            (view === 'orders' ? (
              <OrderList key={selected} organizationId={id} eventId={selected} />
            ) : (
              <EventTickets key={selected} organizerId={id} eventId={selected} />
            ))}
        </>
      ) : (
        !events.isPending &&
        !events.isError && (
          <EmptyState title="Nessun evento pubblicato">
            Gli ordini compariranno dopo la pubblicazione dell’evento e il pagamento dei biglietti.
          </EmptyState>
        )
      )}
    </section>
  );
}

function OrderList({ organizationId, eventId }: { organizationId: string; eventId: string }) {
  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.cancelQueries({ queryKey: ['organizer-orders', organizationId, eventId] }),
      queryClient.cancelQueries({ queryKey: ['sales-statistics', organizationId] }),
    ]);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['organizer-orders', organizationId, eventId] }),
      queryClient.invalidateQueries({ queryKey: ['sales-statistics', organizationId] }),
    ]);
  }, [organizationId, eventId]);
  const live = useLiveUpdates(
    `/api/v1/organizations/${organizationId}/events/${eventId}/orders/updates`,
    refresh,
  );
  const [page, setPage] = useState(1);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    setSearch(text.trim());
    setPage(1);
  }
  const list = useQuery({
    queryKey: ['organizer-orders', organizationId, eventId, search, page],
    refetchInterval: (query) => liveQueryPollInterval(live && !query.state.error),
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{organizationId}/events/{eventId}/orders', {
          params: {
            path: { organizationId, eventId },
            query: { page, ...(search ? { q: search } : {}) },
          },
        }),
      ),
  });
  return (
    <div data-live={live ? 'true' : 'false'}>
      <form className="order-search" role="search" onSubmit={submit}>
        <Field
          label="Cerca per codice dell’ordine, nome o email"
          type="search"
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit">Cerca</Button>
        {search && (
          <Button
            variant="secondary"
            onClick={() => {
              setText('');
              setSearch('');
              setPage(1);
            }}
          >
            Mostra tutti
          </Button>
        )}
      </form>
      <Button variant="secondary" disabled={list.isFetching} onClick={() => void list.refetch()}>
        Aggiorna gli ordini
      </Button>
      <ErrorMessage error={list.error} />
      {list.isPending && <Loading />}
      {!list.isError && list.data && (
        <>
          <p>
            {search ? `Ordini trovati per «${search}»` : 'Ordini completati'}: {list.data.total}
          </p>
          {list.data.orders.length === 0 &&
            (search ? (
              <EmptyState title="Nessun risultato">
                Controlla il testo cercato, oppure mostra tutti gli ordini.
              </EmptyState>
            ) : (
              <EmptyState title="Ancora nessun ordine">
                Qui compariranno gli ordini completati di questo evento.
              </EmptyState>
            ))}
          <div className="organizer-orders">
            {list.data.orders.map((order) => (
              <article className="organizer-order" key={order.id} aria-label={`Ordine ${order.id}`}>
                <h3>Ordine {order.id}</h3>
                <p>Cliente: {customerLabel(order.customer)}</p>
                <p>
                  {formatMoney(order.totalMinor, order.currency)} · biglietti: {order.ticketCount}
                </p>
                <ul>
                  {order.items.map((item) => (
                    <li key={item.seatId}>
                      {seatLabel(item)} · {item.categoryName} ·{' '}
                      {formatMoney(item.priceMinor, order.currency)}
                    </li>
                  ))}
                </ul>
                <p>
                  Commissione della piattaforma ({formatBasisPoints(order.commissionBasisPoints)}):{' '}
                  {formatMoney(order.commissionMinor, order.currency)} · ricavo netto:{' '}
                  {formatMoney(order.netMinor, order.currency)}
                </p>
                <p className="muted">Pagato il {formatLocalDateTime(order.paidAt)}</p>
                <Badge>Completato</Badge>
                <OrderTickets organizerId={organizationId} eventId={eventId} orderId={order.id} />
              </article>
            ))}
          </div>
          <div className="pagination">
            <Button
              variant="secondary"
              disabled={page <= 1 || list.isFetching}
              onClick={() => setPage(page - 1)}
            >
              Ordini precedenti
            </Button>
            <span>
              Pagina {page} di {Math.max(1, list.data.pages)}
            </span>
            <Button
              variant="secondary"
              disabled={page >= list.data.pages || list.isFetching}
              onClick={() => setPage(page + 1)}
            >
              Ordini successivi
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** Passo 4 di UC-REP-01: i biglietti di un ordine, caricati quando il gestore li apre. */
function OrderTickets(props: { organizerId: string; eventId: string; orderId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Biglietti dell’ordine</summary>
      {open && <EventTickets {...props} />}
    </details>
  );
}
