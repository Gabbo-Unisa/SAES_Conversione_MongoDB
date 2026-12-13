import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, EmptyState, Loading, Select } from '@eventflow/ui';
import { formatLocalDateTime, formatMoney } from '@eventflow/ui/format';
import { api, queryClient, unwrap, type Schemas } from './api';
import { eventListOptions } from './event-queries';
import { ErrorMessage } from './feedback';
import { useLiveUpdates } from './use-live-updates';
import { liveQueryPollInterval } from '@eventflow/api-client';
import { seatLabel } from '@eventflow/event-contracts';

/** L'aliquota è in centesimi di punto: 500 è il 5%. */
const formatPercent = (basisPoints: number) =>
  `${(basisPoints / 100).toLocaleString('it', { maximumFractionDigits: 2 })}%`;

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
  const events = useQuery(eventListOptions(id));
  const published =
    events.data?.events.filter((event) => event.publication?.state === 'PUBLISHED') ?? [];
  const selected = eventId || published[0]?.id;
  return (
    <section aria-label="Ordini">
      <h2>Ordini</h2>
      <p>Gli ordini completati di ogni evento pubblicato, con i posti e il cliente.</p>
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
          {selected && <OrderList key={selected} organizationId={id} eventId={selected} />}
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
  const list = useQuery({
    queryKey: ['organizer-orders', organizationId, eventId, page],
    refetchInterval: (query) => liveQueryPollInterval(live && !query.state.error),
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{organizationId}/events/{eventId}/orders', {
          params: { path: { organizationId, eventId }, query: { page } },
        }),
      ),
  });
  return (
    <div data-live={live ? 'true' : 'false'}>
      <Button variant="secondary" disabled={list.isFetching} onClick={() => void list.refetch()}>
        Aggiorna gli ordini
      </Button>
      <ErrorMessage error={list.error} />
      {list.isPending && <Loading />}
      {!list.isError && list.data && (
        <>
          <p>Ordini completati: {list.data.total}</p>
          {list.data.orders.length === 0 && (
            <EmptyState title="Ancora nessun ordine">
              Qui compariranno gli ordini completati di questo evento.
            </EmptyState>
          )}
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
                  Commissione della piattaforma ({formatPercent(order.commissionBasisPoints)}):{' '}
                  {formatMoney(order.commissionMinor, order.currency)} · ricavo netto:{' '}
                  {formatMoney(order.netMinor, order.currency)}
                </p>
                <p className="muted">Pagato il {formatLocalDateTime(order.paidAt)}</p>
                <Badge>Completato</Badge>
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
