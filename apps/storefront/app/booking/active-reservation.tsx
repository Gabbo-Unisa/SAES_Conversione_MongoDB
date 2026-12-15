'use client';
import { useMutation } from '@tanstack/react-query';
import { ApiRequestError, unwrap, type Schemas } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import type { BuyerApi } from './client';
import { REPLACE_WARNING } from './warnings';

/**
 * UC-ACQ-01, flussi 1b e 1c. Con un pagamento in corso si mostra quello. Con una prenotazione
 * attiva il cliente sceglie: riutilizzarla, con la scadenza originaria, oppure sostituirla, dopo
 * l'avviso che la precedente sarà annullata e i suoi biglietti potrebbero non tornare disponibili.
 */
export function ActiveReservation({
  reservation,
  api,
  onChanged,
}: {
  reservation: Schemas['Reservation'];
  api: BuyerApi;
  /** La prenotazione è cambiata (annullata, o nel frattempo è partito il pagamento). */
  onChanged: () => void;
}) {
  const replace = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.POST('/api/v1/reservations/{id}/cancel', {
          params: { path: { id: reservation.id } },
        }),
      ),
    // Se nel frattempo è iniziato il pagamento, la lista aggiornata mostra quello (flusso 1c).
    onSettled: onChanged,
  });
  if (reservation.state === 'IN_PAGAMENTO' && reservation.payment)
    return (
      <Alert>
        Hai un pagamento in corso per questo evento.{' '}
        <a href={`/orders/${reservation.payment.orderId}`}>Apri l’ordine</a>
      </Alert>
    );
  return (
    <Alert>
      Hai già una prenotazione attiva per questo evento. Puoi riutilizzarla, con la sua scadenza,
      oppure sostituirla con una nuova scelta.{' '}
      <a href={`/reservations/${reservation.id}`}>Riutilizza la prenotazione</a>{' '}
      <Button
        variant="secondary"
        disabled={replace.isPending}
        onClick={() => {
          if (window.confirm(REPLACE_WARNING)) replace.mutate();
        }}
      >
        {replace.isPending ? 'Annullamento…' : 'Sostituisci la prenotazione'}
      </Button>
      {replace.error && (
        <span role="status">
          {' '}
          {replace.error instanceof ApiRequestError
            ? replace.error.message
            : 'Nessuna risposta. Riprova.'}
        </span>
      )}
    </Alert>
  );
}
