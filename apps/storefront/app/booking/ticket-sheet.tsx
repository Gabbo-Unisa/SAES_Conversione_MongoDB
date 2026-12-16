import type { ReactNode } from 'react';
import type { Schemas } from '@eventflow/api-client';
import { seatLabel } from '@eventflow/event-contracts';
import { formatEventDateTime, venueAddress } from '../format';

/**
 * Il biglietto come esce dalla stampante (UC-ACQ-05, 4a): dati dell'evento e del posto, il QR e
 * sotto il codice completo in chiaro. Il biglietto è al portatore: non porta il nome di nessuno.
 * `brand` è la fascia personalizzata dall'organizzatore (UC-EVT-06): sta in cima e non tocca il
 * resto, quindi QR, codice e dati restano sempre su fondo bianco e leggibili.
 */
export function TicketSheet({
  event,
  ticket,
  code,
  qrSrc,
  brand,
  onQrLoad,
  onQrError,
}: {
  event: Schemas['EventFacts'] & { title: string };
  ticket: Schemas['OrderTicket'];
  code: string;
  qrSrc: string;
  brand?: ReactNode;
  onQrLoad?: () => void;
  onQrError?: () => void;
}) {
  const seat = seatLabel(ticket);
  return (
    <section className="ticket-sheet" aria-label={`Biglietto: ${seat}`}>
      {brand ?? <p className="ticket-sheet-brand">SAES-OPS</p>}
      <h1>{event.title}</h1>
      <dl>
        <dt>Data e ora</dt>
        <dd>
          <time dateTime={event.startsAt}>
            {formatEventDateTime(event.startsAt, event.timeZone)}
          </time>
        </dd>
        <dt>Luogo</dt>
        <dd>
          {venueAddress(event)}, {event.city}
        </dd>
        <dt>Categoria</dt>
        <dd>{ticket.categoryName}</dd>
        <dt>Posto</dt>
        <dd>{seat}</dd>
        <dt>Stato</dt>
        <dd>
          {ticket.usedAt ? (
            <>
              Utilizzato:{' '}
              <time dateTime={ticket.usedAt}>
                {formatEventDateTime(ticket.usedAt, event.timeZone)}
              </time>
            </>
          ) : (
            'Emesso'
          )}
        </dd>
      </dl>
      <img
        className="ticket-sheet-qr"
        src={qrSrc}
        alt={`QR per l’ingresso. ${seat}`}
        width={240}
        height={240}
        onLoad={onQrLoad}
        onError={onQrError}
      />
      <code className="ticket-sheet-code">{code}</code>
      <p className="ticket-sheet-note">
        {ticket.usedAt
          ? 'Ingresso già registrato: questo biglietto non vale più.'
          : 'Mostra il QR all’ingresso. Se non si legge, l’addetto può inserire il codice. ' +
            'Entra chi lo presenta per primo: non diffonderne copie.'}
      </p>
    </section>
  );
}
