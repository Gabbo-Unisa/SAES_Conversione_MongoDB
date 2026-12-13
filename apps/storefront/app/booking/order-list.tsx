'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { unwrap, type Schemas } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import {
  BookingProvider,
  BuyerOnly,
  orderLabels,
  reservationLabels,
  StaleNotice,
  useBuyer,
  type BuyerApi,
} from './client';
import { EventTitle } from './event-facts';
import { formatPrice } from '../format';

const OPEN_PURCHASES_POLL_INTERVAL_MS = 5_000;

function Summary({
  api,
  href,
  label,
  item,
}: {
  api: BuyerApi;
  href: string;
  label: string;
  item: Pick<Schemas['Order'], 'eventId' | 'title' | 'totalMinor' | 'items'> & { state: string };
}) {
  return (
    <a className="order-summary" href={href}>
      <span className="order-summary-main">
        <strong>
          <EventTitle api={api} item={item} />
        </strong>
        <span className="order-state" data-state={item.state}>
          {label}
        </span>
      </span>
      <span className="order-summary-total">
        <strong>{formatPrice(item.totalMinor)}</strong>
        <small>Posti: {item.items.length}</small>
      </span>
      <span aria-hidden="true" className="order-summary-arrow">
        ↗
      </span>
    </a>
  );
}

/** Le prenotazioni ancora da pagare; una volta avviato il pagamento, si segue l'ordine. */
function Reservations({ api, buyer }: { api: BuyerApi; buyer: string }) {
  const reservations = useQuery({
    queryKey: ['reservations', buyer],
    queryFn: async ({ signal }) => unwrap(await api.client.GET('/api/v1/reservations', { signal })),
    refetchInterval: (query) =>
      query.state.error || query.state.data?.items.length ? OPEN_PURCHASES_POLL_INTERVAL_MS : false,
  });
  if (reservations.isLoadingError)
    return (
      <Alert>
        Impossibile caricare le prenotazioni da pagare.{' '}
        <Button onClick={() => void reservations.refetch()}>Riprova</Button>
      </Alert>
    );
  const active = reservations.data?.items.filter(({ state }) => state === 'ATTIVA') ?? [];
  if (!active.length) return null;
  return (
    <section aria-label="Prenotazioni da pagare">
      <h2>Prenotazioni da pagare</h2>
      <div className="order-list">
        {active.map((item) => (
          <Summary
            key={item.id}
            api={api}
            href={`/reservations/${item.id}`}
            label={reservationLabels[item.state]}
            item={item}
          />
        ))}
      </div>
    </section>
  );
}

function Orders({ api, buyer }: { api: BuyerApi; buyer: string }) {
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ['orders', page, buyer],
    queryFn: async ({ signal }) =>
      unwrap(await api.client.GET('/api/v1/orders', { params: { query: { page } }, signal })),
    refetchInterval: (query) =>
      query.state.data?.items.some(({ state }) => state === 'IN_ATTESA' || state === 'PAGATO')
        ? OPEN_PURCHASES_POLL_INTERVAL_MS
        : false,
  });
  if (orders.isPending) return <p role="status">Carico gli ordini…</p>;
  if (orders.isLoadingError)
    return (
      <Alert>
        Impossibile caricare gli ordini.{' '}
        <Button onClick={() => void orders.refetch()}>Riprova</Button>
      </Alert>
    );
  return (
    <>
      <StaleNotice query={orders} />
      {!orders.data.items.length && (
        <p className="empty">
          Non hai ancora ordini. <a href="/">Trova un evento</a>
        </p>
      )}
      <div className="order-list">
        {orders.data.items.map((order) => (
          <Summary
            key={order.id}
            api={api}
            href={`/orders/${order.id}`}
            label={orderLabels[order.state]}
            item={order}
          />
        ))}
      </div>
      {(page > 1 || orders.data.total > orders.data.pageSize) && (
        <nav className="pagination" aria-label="Pagine degli ordini">
          <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Indietro
          </Button>
          <span>Pagina {page}</span>
          <Button
            variant="secondary"
            disabled={page * orders.data.pageSize >= orders.data.total}
            onClick={() => setPage(page + 1)}
          >
            Avanti
          </Button>
        </nav>
      )}
    </>
  );
}

function Page() {
  const { api, session } = useBuyer();
  return (
    <BuyerOnly session={session} returnTo="/orders" label="Accedi per vedere i tuoi ordini">
      {(buyer) => (
        <>
          <Reservations api={api} buyer={buyer} />
          <Orders api={api} buyer={buyer} />
        </>
      )}
    </BuyerOnly>
  );
}

export function OrderList() {
  return (
    <BookingProvider>
      <Page />
    </BookingProvider>
  );
}
