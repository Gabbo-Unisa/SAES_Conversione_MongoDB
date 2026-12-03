'use client';
import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrap, type createApiClient, type Schemas } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { FakePayment } from './fake-payment';
import { paymentPolling } from './payment-polling';

const StripePayment = dynamic(() => import('./stripe-payment'), {
  ssr: false,
  loading: () => <p role="status">Carico il modulo sicuro…</p>,
});

type Payment = Schemas['PaymentStatus'];
export type BuyerApi = ReturnType<typeof createApiClient>;

function message(payment: Payment) {
  if (payment.refundState === 'SUCCEEDED') return 'Rimborso eseguito. L’ordine non è confermato.';
  if (
    payment.refundState === 'REQUIRES_REVIEW' ||
    payment.bookingState === 'REQUIRES_REVIEW' ||
    payment.state === 'REQUIRES_REVIEW'
  )
    return 'Il pagamento richiede una verifica. Conserva il numero d’ordine e contatta l’assistenza. Non pagare di nuovo.';
  if (payment.refundState === 'UNKNOWN')
    return 'Verifico l’esito del rimborso. Non c’è ancora una conferma; non serve pagare di nuovo.';
  if (payment.bookingState === 'REFUND_PENDING')
    return 'Il pagamento è arrivato dopo la chiusura della prenotazione. L’importo viene restituito; i posti non sono più riservati.';
  if (payment.bookingState === 'CONFIRMED') return 'Pagamento accettato, ordine confermato.';
  if (payment.state === 'SUCCEEDED')
    return 'Pagamento ricevuto. Verifico la prenotazione; la conferma dell’ordine non è ancora arrivata.';
  if (payment.state === 'CANCELLED') return 'Pagamento annullato.';
  if (payment.state === 'NEEDS_RECONCILIATION')
    return 'Verifico l’esito del pagamento. Non pagare di nuovo.';
  if (payment.state === 'PROCESSING')
    return 'Pagamento in elaborazione. Puoi chiudere la pagina: l’esito comparirà in questo ordine.';
  return payment.canPay
    ? 'Controlla i dati e conferma il pagamento.'
    : 'Preparo il pagamento e verifico la prenotazione…';
}

export function PaymentPanel({
  id,
  buyer,
  orderState,
  api,
  live,
}: {
  id: string;
  buyer: string;
  orderState: Schemas['Order']['state'];
  api: BuyerApi;
  live: boolean;
}) {
  const cache = useQueryClient();
  const payment = useQuery({
    queryKey: ['payment', id, buyer],
    queryFn: async ({ signal }) => {
      const response = await api.client.GET('/api/v1/orders/{id}/payment-status', {
        params: { path: { id } },
        signal,
      });
      if (response.response.status === 404) return null;
      return unwrap(response);
    },
    refetchInterval: (query) =>
      paymentPolling(query.state.data, orderState, live, Boolean(query.state.error)),
  });
  const start = useMutation({
    mutationFn: async () => {
      const storageKey = `eventflow:payment:${buyer}:${id}`;
      let key = sessionStorage.getItem(storageKey);
      if (!key || !/^[a-f0-9-]{36}$/.test(key)) key = crypto.randomUUID();
      // Persist before sending so a lost response or reload reuses the same request.
      sessionStorage.setItem(storageKey, key);
      return unwrap(
        await api.client.POST('/api/v1/orders/{id}/payment-attempt', {
          params: { path: { id }, header: { 'Idempotency-Key': key } },
          body: {},
        }),
      );
    },
    onSettled: () => void payment.refetch(),
  });
  const data = payment.data;
  useEffect(() => {
    if (data?.bookingState) void cache.invalidateQueries({ queryKey: ['order', id, buyer] });
  }, [data?.bookingState, cache, id, buyer]);
  const refresh = () => {
    void payment.refetch();
    void cache.invalidateQueries({ queryKey: ['order', id, buyer] });
  };
  if (payment.isPending) return <p role="status">Verifico il pagamento…</p>;
  if (!data && orderState !== 'HELD' && !payment.isError) return null;
  return (
    <section className="payment-panel" aria-label="Pagamento dell’ordine">
      <h2>Pagamento</h2>
      {payment.isError ? (
        <Alert>Impossibile verificare il pagamento. Non pagare di nuovo; aggiorna lo stato.</Alert>
      ) : data ? (
        <p role="status">{message(data)}</p>
      ) : (
        <p>Importo e posti sono fissati nell’ordine. Apri il modulo per completare l’acquisto.</p>
      )}
      {!data && !payment.isError && orderState === 'HELD' && (
        <>
          <Button disabled={start.isPending} onClick={() => start.mutate()}>
            {start.isPending
              ? 'Preparazione…'
              : start.isError
                ? 'Ripeti la richiesta di pagamento'
                : 'Vai al pagamento'}
          </Button>
          {start.error && (
            <Alert>
              {start.error instanceof ApiRequestError
                ? start.error.message
                : 'Nessuna risposta. Aggiorna lo stato o ripeti la stessa richiesta di pagamento.'}
            </Alert>
          )}
        </>
      )}
      {data?.canPay &&
        orderState === 'HELD' &&
        !payment.isError &&
        (data.provider === 'fake' ? (
          <FakePayment id={id} api={api} amountMinor={data.amountMinor} refresh={refresh} />
        ) : (
          data.clientSecret &&
          data.publishableKey && (
            <StripePayment
              key={data.attemptId}
              id={id}
              clientSecret={data.clientSecret}
              publishableKey={data.publishableKey}
              amountMinor={data.amountMinor}
              refresh={refresh}
            />
          )
        ))}
      {(data || payment.isError) && (
        <Button variant="secondary" disabled={payment.isFetching} onClick={refresh}>
          {payment.isFetching ? 'Verifica…' : 'Aggiorna lo stato del pagamento'}
        </Button>
      )}
      {orderState === 'HELD' && (
        <p className="payment-note">
          Il pagamento va confermato prima della scadenza della prenotazione. Se la conferma arriva
          dopo, l’importo viene restituito.
        </p>
      )}
    </section>
  );
}
