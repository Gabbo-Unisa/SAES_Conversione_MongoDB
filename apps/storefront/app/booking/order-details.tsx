'use client';
import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LIVE_QUERY_RECHECK_INTERVAL_MS, ApiRequestError, unwrap } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import {
  BookingProvider,
  BuyerOnly,
  orderLabels,
  StaleNotice,
  useBuyer,
  type BuyerApi,
} from './client';
import { Countdown } from './countdown';
import { EventTitle } from './event-facts';
import { PaymentPanel } from './payment-panel';
import { PurchaseItems } from './purchase-items';
import { TicketsPanel } from './tickets-panel';
import { useLiveUpdates } from './use-live-updates';

const OPEN_ORDER_POLL_INTERVAL_MS = 3_000;

function Details({ id, api, buyer }: { id: string; api: BuyerApi; buyer: string }) {
  const cache = useQueryClient();
  const refresh = useCallback(async () => {
    const keys = ['order', 'payment', 'tickets'].map((key) => ({ queryKey: [key, id, buyer] }));
    await Promise.all(keys.map((key) => cache.cancelQueries(key)));
    await Promise.all(keys.map((key) => cache.invalidateQueries(key)));
  }, [cache, id, buyer]);
  // Anche dopo un annullamento: un pagamento può riuscire un attimo dopo, e il cliente deve saperlo.
  const live = useLiveUpdates(`/api/v1/orders/${id}/updates`, refresh);
  useEffect(() => {
    // I parametri del ritorno da Stripe non provano il pagamento: si tolgono dalla cronologia.
    const url = new URL(location.href);
    for (const key of ['payment_intent', 'payment_intent_client_secret', 'redirect_status'])
      url.searchParams.delete(key);
    if (url.href !== location.href)
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }, []);
  const order = useQuery({
    queryKey: ['order', id, buyer],
    queryFn: async ({ signal }) => {
      const startedAt = performance.now();
      const data = unwrap(
        await api.client.GET('/api/v1/orders/{id}', { params: { path: { id } }, signal }),
      );
      return { data, startedAt };
    },
    refetchInterval: (query) => {
      const state = query.state.data?.data.state;
      if (!state) return false;
      if (query.state.error) return OPEN_ORDER_POLL_INTERVAL_MS;
      // Un ordine chiuso non cambia più: dei biglietti si occupa il loro riquadro.
      if (state === 'ANNULLATO' || state === 'COMPLETATO') return false;
      return live ? LIVE_QUERY_RECHECK_INTERVAL_MS : OPEN_ORDER_POLL_INTERVAL_MS;
    },
  });
  if (order.isPending) return <p role="status">Carico l’ordine…</p>;
  if (order.isLoadingError)
    return (
      <Alert>
        {order.error instanceof ApiRequestError
          ? order.error.message
          : 'Impossibile caricare l’ordine.'}{' '}
        <Button onClick={() => void order.refetch()}>Riprova</Button>
      </Alert>
    );
  const { data, startedAt } = order.data;
  // Dopo un rifiuto la prenotazione resta valida fino alla sua scadenza originaria (UC-ACQ-03, 6b).
  const canRetry = data.state === 'ANNULLATO' && data.cancelReason !== 'TEMPO_SCADUTO';
  return (
    <article className="order-card order-details" data-live={live ? 'true' : 'false'}>
      <header className="order-heading">
        <h1>
          <EventTitle api={api} item={data} />
        </h1>
        <p className="order-state" data-state={data.state} role="status">
          {orderLabels[data.state]}
        </p>
      </header>
      <StaleNotice query={order} />
      {data.state === 'IN_ATTESA' && data.totalMinor > 0 && (
        <div className="order-hold">
          <Countdown
            until={data.paymentDeadline}
            serverNow={data.serverNow}
            startedAt={startedAt}
            label="Tempo rimasto per completare il pagamento"
          />
          <p>Completa il pagamento entro questo tempo: i posti restano riservati.</p>
        </div>
      )}
      <PurchaseItems items={data.items} totalMinor={data.totalMinor} />
      {(data.state === 'IN_ATTESA' || data.state === 'ANNULLATO') && (
        <PaymentPanel order={data} buyer={buyer} api={api} live={live} />
      )}
      {canRetry && (
        <p>
          <a className="site-action" href={`/reservations/${data.reservationId}`}>
            Torna alla prenotazione
          </a>{' '}
          Se il tempo non è scaduto, puoi riprovare a pagare.
        </p>
      )}
      {data.state === 'PAGATO' && (
        <section className="tickets-panel" aria-label="Biglietti">
          <h2>Biglietti in preparazione</h2>
          <p role="status">
            Il pagamento è confermato. I biglietti compariranno qui tra poco: non serve pagare di
            nuovo.
          </p>
        </section>
      )}
      {data.state === 'COMPLETATO' && (
        <TicketsPanel order={data} buyer={buyer} api={api} live={live} />
      )}
      <p className="order-links">
        <a className="back-link" href={`/events/${data.eventId}`}>
          Torna all’evento
        </a>
        <a className="back-link" href="/orders">
          Tutti gli ordini
        </a>
      </p>
      <small className="muted">Numero d’ordine: {data.id}</small>
    </article>
  );
}

function Page({ id }: { id: string }) {
  const { api, session } = useBuyer();
  return (
    <BuyerOnly session={session} returnTo={`/orders/${id}`} label="Accedi per aprire l’ordine">
      {(buyer) => <Details key={buyer} id={id} api={api} buyer={buyer} />}
    </BuyerOnly>
  );
}

export function OrderDetails({ id }: { id: string }) {
  return (
    <BookingProvider>
      <Page id={id} />
    </BookingProvider>
  );
}
