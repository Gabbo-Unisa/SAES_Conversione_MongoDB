'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiRequestError, unwrap } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { formatPrice } from '../format';
import type { BuyerApi } from './client';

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
    mutationFn: async (result: Outcome) =>
      unwrap(
        await api.client.POST('/api/v1/orders/{id}/payment-attempt/fake-confirm', {
          params: { path: { id } },
          body: { outcome: result },
        }),
      ),
    onSettled: refresh,
  });
  // Se la richiesta non è riuscita il pulsante si riattiva: ripeterla non fa pagare due volte.
  const awaiting = confirm.isPending || confirm.isSuccess;
  return (
    <div className="payment-form">
      <p className="payment-badge">Modalità demo · nessun addebito reale</p>
      <label>
        Esito del pagamento simulato
        <select
          value={outcome}
          disabled={awaiting}
          onChange={(event) => setOutcome(event.target.value as Outcome)}
        >
          <option value="success">Pagamento riuscito</option>
          <option value="decline">Pagamento rifiutato</option>
          <option value="processing">Elaborazione lunga</option>
        </select>
      </label>
      <Button disabled={awaiting} onClick={() => confirm.mutate(outcome)}>
        {awaiting ? 'In attesa dell’esito…' : `Paga ${formatPrice(amountMinor)} (simulato)`}
      </Button>
      {confirm.isError && (
        <Alert>
          {confirm.error instanceof ApiRequestError ? confirm.error.message : 'Nessuna risposta.'}{' '}
          Se il pulsante è ancora attivo puoi riprovare: non si paga due volte.
        </Alert>
      )}
    </div>
  );
}
