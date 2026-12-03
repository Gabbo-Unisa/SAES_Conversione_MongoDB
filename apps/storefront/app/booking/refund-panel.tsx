'use client';
import type { Schemas } from '@eventflow/api-client';
import { Button } from '@eventflow/ui';
import { formatPrice } from '../format';

const labels = {
  FENCING: 'Verifica dei biglietti prima del rimborso',
  PENDING: 'Rimborso dell’intero importo in corso',
  REQUIRES_REVIEW: 'Verifica dell’esito del rimborso',
  REJECTED: 'Rimborso rifiutato',
  SUCCEEDED: 'Rimborso eseguito',
} satisfies Record<Schemas['OrderRefund']['state'], string>;

export function RefundPanel({
  refund,
  totalMinor,
  refresh,
  busy,
}: {
  refund: Schemas['OrderRefund'];
  totalMinor: number;
  refresh: () => void;
  busy: boolean;
}) {
  const active = ['FENCING', 'PENDING', 'REQUIRES_REVIEW'].includes(refund.state);
  return (
    <section className="payment-panel" aria-label="Rimborso">
      <h2>Rimborso</h2>
      <p role="status">{labels[refund.state]}</p>
      <p>Importo {formatPrice(totalMinor)} · rimborso totale</p>
      <p>Motivo: {refund.reason}</p>
      {active && (
        <p>
          I biglietti non sono disponibili durante la verifica del rimborso. Non serve pagare di
          nuovo.
        </p>
      )}
      {refund.state === 'REQUIRES_REVIEW' && (
        <p>
          Contatta l’assistenza con il numero dell’operazione. I biglietti restano bloccati fino
          alla fine della verifica.
        </p>
      )}
      {refund.state === 'SUCCEEDED' && (
        <p>Biglietti annullati. I tempi di accredito dipendono dalla banca.</p>
      )}
      {refund.state === 'REJECTED' && (
        <p>
          {refund.code === 'TICKETS_USED'
            ? 'Uno dei biglietti è già stato usato.'
            : refund.code === 'REFUND_WINDOW_CLOSED'
              ? 'Il termine per il rimborso è scaduto.'
              : 'I biglietti richiedono una verifica dell’assistenza.'}{' '}
          L’ordine resta confermato.
        </p>
      )}
      {active && (
        <Button variant="secondary" disabled={busy} onClick={refresh}>
          Aggiorna lo stato del rimborso
        </Button>
      )}
      <p>
        <small className="muted">Numero dell’operazione: {refund.id}</small>
      </p>
    </section>
  );
}
