'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { unwrap } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { BookingProvider, orderLabels, SignIn, useBuyer } from './client';
import { formatPrice } from '../format';

const HELD_ORDERS_POLL_INTERVAL_MS = 5_000;

function List() {
  const { api, session } = useBuyer();
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ['orders', page, session.data?.user?.sub],
    enabled: Boolean(session.data?.user),
    queryFn: async ({ signal }) =>
      unwrap(await api.client.GET('/api/v1/orders', { params: { query: { page } }, signal })),
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => item.state === 'HELD')
        ? HELD_ORDERS_POLL_INTERVAL_MS
        : false,
  });
  if (session.isPending) return <p role="status">Verifico l’account…</p>;
  if (session.isError)
    return (
      <Alert>
        Impossibile verificare l’account.{' '}
        <Button onClick={() => void session.refetch()}>Riprova</Button>
      </Alert>
    );
  if (!session.data.user)
    return <SignIn returnTo="/orders" label="Accedi per vedere i tuoi ordini" />;
  if (orders.isPending) return <p role="status">Carico gli ordini…</p>;
  if (orders.isError)
    return (
      <Alert>
        Impossibile caricare gli ordini.{' '}
        <Button onClick={() => void orders.refetch()}>Riprova</Button>
      </Alert>
    );
  return (
    <>
      {!orders.data.items.length && (
        <p className="empty">
          Non hai ancora ordini. <a href="/">Trova un evento</a>
        </p>
      )}
      <div className="order-list">
        {orders.data.items.map((order) => (
          <a className="order-summary" href={`/orders/${order.id}`} key={order.id}>
            <span className="order-summary-main">
              <strong>{order.title}</strong>
              <span className="order-state" data-state={order.state}>
                {orderLabels[order.state]}
              </span>
            </span>
            <span className="order-summary-total">
              <strong>{formatPrice(order.totalMinor)}</strong>
              <small>Posti: {order.items.length}</small>
            </span>
            <span aria-hidden="true" className="order-summary-arrow">
              ↗
            </span>
          </a>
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
export function OrderList() {
  return (
    <BookingProvider>
      <List />
    </BookingProvider>
  );
}
