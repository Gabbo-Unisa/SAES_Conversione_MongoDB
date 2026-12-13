'use client';
import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { unwrap, type Schemas } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { StaleNotice, type BuyerApi } from './client';
import { FakePayment } from './fake-payment';
import { paymentPolling } from './payment-polling';

const StripePayment = dynamic(() => import('./stripe-payment'), {
  ssr: false,
  loading: () => <p role="status">Carico il modulo sicuro…</p>,
});

type Order = Schemas['Order'];
type Payment = Schemas['PaymentStatus'];

const REVIEW =
  'Conserva il numero d’ordine e contatta l’assistenza. Non pagare di nuovo questo ordine.';

function message(payment: Payment | null | undefined, order: Order) {
  if (order.totalMinor === 0 && order.state === 'IN_ATTESA')
    return 'I biglietti sono gratuiti: non devi pagare nulla. Registro l’acquisto…';
  if (payment?.state === 'DA_VERIFICARE') return `Il pagamento richiede una verifica. ${REVIEW}`;
  if (order.state === 'ANNULLATO') {
    if (payment?.state === 'ACCETTATO')
      return `La conferma del pagamento è arrivata dopo la chiusura dell’ordine, che resta annullato. ${REVIEW}`;
    return {
      PAGAMENTO_RIFIUTATO: 'Pagamento rifiutato. Nessun addebito.',
      PAGAMENTO_NON_AVVIATO: 'Il pagamento non è partito. Nessun addebito.',
      TEMPO_SCADUTO: 'L’esito del pagamento non è arrivato in tempo: l’ordine è annullato.',
    }[order.cancelReason ?? 'TEMPO_SCADUTO'];
  }
  switch (payment?.state) {
    case 'DA_PAGARE':
      return 'Controlla i dati e conferma il pagamento.';
    case 'IN_ELABORAZIONE':
      return 'Pagamento in elaborazione. Puoi chiudere la pagina: l’esito comparirà in questo ordine.';
    case 'ACCETTATO':
      return 'Pagamento ricevuto. Registro l’acquisto…';
    case 'RIFIUTATO':
      return 'Pagamento rifiutato. Nessun addebito.';
    case 'CHIUSO':
      return 'Il tempo per pagare è finito. Nessun addebito: tra poco i posti tornano in vendita.';
    default:
      return 'Preparo il pagamento…';
  }
}

/** Il pagamento di un ordine in attesa, oppure il motivo per cui l'ordine è stato annullato. */
export function PaymentPanel({
  order,
  buyer,
  api,
  live,
}: {
  order: Order;
  buyer: string;
  api: BuyerApi;
  live: boolean;
}) {
  const { id } = order;
  const waiting = order.state === 'IN_ATTESA';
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
      paymentPolling(query.state.data, order.state, live, Boolean(query.state.error)),
  });
  const data = payment.data;
  useEffect(() => {
    if (data?.state) void cache.invalidateQueries({ queryKey: ['order', id, buyer] });
  }, [data?.state, cache, id, buyer]);
  const refresh = () => {
    void payment.refetch();
    void cache.invalidateQueries({ queryKey: ['order', id, buyer] });
  };
  if (payment.isPending) return <p role="status">Verifico il pagamento…</p>;
  return (
    <section className="payment-panel" aria-label="Pagamento dell’ordine">
      <h2>Pagamento</h2>
      {payment.isLoadingError ? (
        <Alert>Impossibile verificare il pagamento. Non pagare di nuovo; aggiorna lo stato.</Alert>
      ) : (
        <p role="status">{message(data, order)}</p>
      )}
      <StaleNotice query={payment} />
      {data?.canPay &&
        waiting &&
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
      {(waiting || payment.isError) && (
        <Button variant="secondary" disabled={payment.isFetching} onClick={refresh}>
          {payment.isFetching ? 'Verifica…' : 'Aggiorna lo stato del pagamento'}
        </Button>
      )}
    </section>
  );
}
