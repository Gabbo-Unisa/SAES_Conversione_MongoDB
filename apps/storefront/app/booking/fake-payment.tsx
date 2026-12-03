'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { unwrap } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { formatPrice } from '../format';
import type { BuyerApi } from './payment-panel';

type Outcome = 'success' | 'decline' | 'processing';
export function FakePayment({
  id,
  api,
  amountMinor,
  refresh,
}: {
  id: string;
  api: BuyerApi;
  amountMinor: number;
  refresh: () => void;
}) {
  const [outcome, setOutcome] = useState<Outcome>('success');
  const confirm = useMutation({
    mutationFn: async (result: Outcome) => {
      unwrap(
        await api.client.POST('/api/v1/orders/{id}/payment-attempt/fake-confirm', {
          params: { path: { id } },
          body: { outcome: result },
        }),
      );
      return result;
    },
    onSettled: refresh,
  });
  const awaiting =
    confirm.isPending || (confirm.isSuccess && confirm.data !== 'decline') || confirm.isError;
  return (
    <div className="payment-form">
      <p className="payment-badge">Modalità demo · nessun addebito reale</p>
      <label>
        Esito del pagamento simulato
        <select
          value={outcome}
          disabled={awaiting}
          onChange={(event) => {
            setOutcome(event.target.value as Outcome);
            confirm.reset();
          }}
        >
          <option value="success">Pagamento riuscito</option>
          <option value="decline">Pagamento rifiutato</option>
          <option value="processing">Elaborazione lunga</option>
        </select>
      </label>
      <Button disabled={awaiting} onClick={() => confirm.mutate(outcome)}>
        {awaiting ? 'In attesa dell’esito…' : `Paga ${formatPrice(amountMinor)} (simulato)`}
      </Button>
      {confirm.isSuccess && confirm.data === 'decline' && (
        <Alert>Pagamento simulato rifiutato. Nessun addebito: puoi riprovare.</Alert>
      )}
      {confirm.isError && (
        <Alert>Esito sconosciuto. Ricarica la pagina per vedere lo stato del pagamento.</Alert>
      )}
    </div>
  );
}
