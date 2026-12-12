'use client';

import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LIVE_QUERY_RECHECK_INTERVAL_MS,
  unwrap,
  type createApiClient,
  type Schemas,
} from '@eventflow/api-client';
import { seatLabel } from '@eventflow/event-contracts';
import { Alert, Button } from '@eventflow/ui';
import { formatEventDateTime, venueAddress } from '../format';

const TICKET_ISSUANCE_POLL_INTERVAL_MS = 3_000;

type BuyerApi = ReturnType<typeof createApiClient>;

function ManualCode({
  api,
  buyer,
  orderId,
  ticketId,
}: {
  api: BuyerApi;
  buyer: string;
  orderId: string;
  ticketId: string;
}) {
  const code = useQuery({
    queryKey: ['ticket-code', buyer, orderId, ticketId],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/orders/{id}/tickets/{ticketId}/code', {
          params: { path: { id: orderId, ticketId } },
          cache: 'no-store',
          signal,
        }),
      ).code,
    gcTime: 0,
    staleTime: Infinity,
  });
  const [feedback, setFeedback] = useState('');
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Codice copiato.');
    } catch {
      setFeedback('Seleziona e copia il codice a mano.');
    }
  }
  if (code.isPending) return <p role="status">Carico il codice…</p>;
  if (code.isError)
    return (
      <Alert>
        Il codice non si è caricato. <Button onClick={() => void code.refetch()}>Riprova</Button>
      </Alert>
    );
  return (
    <div className="buyer-ticket-code">
      <p>Mostra il codice all’addetto se il QR non si legge.</p>
      <code>{code.data}</code>
      <Button variant="secondary" onClick={() => void copy(code.data)}>
        Copia il codice
      </Button>
      <p role="status">{feedback}</p>
    </div>
  );
}

function Ticket({
  orderId,
  ticket,
  api,
  buyer,
  timeZone,
}: {
  orderId: string;
  ticket: Schemas['OrderTicket'];
  api: BuyerApi;
  buyer: string;
  timeZone: string | undefined;
}) {
  const [showQr, setShowQr] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const seat = seatLabel(ticket);

  return (
    <li className="buyer-ticket">
      <h3>{seat}</h3>
      <p>{ticket.categoryName}</p>
      {/* UC-ACQ-05: stato del biglietto; se è stato usato, data e ora dell'ingresso. */}
      <p className={`buyer-ticket-status${ticket.usedAt ? ' used' : ''}`}>
        {ticket.usedAt ? (
          <>
            Utilizzato:{' '}
            <time dateTime={ticket.usedAt}>
              {timeZone
                ? formatEventDateTime(ticket.usedAt, timeZone)
                : new Date(ticket.usedAt).toLocaleString('it')}
            </time>
          </>
        ) : (
          'Emesso'
        )}
      </p>
      <Button
        variant="secondary"
        aria-expanded={showQr}
        aria-label={`${showQr ? 'Nascondi il QR' : 'Mostra il QR'}: ${seat}`}
        onClick={() => setShowQr(!showQr)}
      >
        {showQr ? 'Nascondi il QR' : 'Mostra il QR'}
      </Button>
      {showQr &&
        (imageFailed ? (
          <Alert>
            Il QR non si è caricato. <Button onClick={() => setImageFailed(false)}>Riprova</Button>
          </Alert>
        ) : (
          <img
            className="buyer-ticket-qr"
            src={`/api/v1/orders/${orderId}/tickets/${ticket.id}/qr`}
            alt={`QR per l’ingresso. ${seat}`}
            width={240}
            height={240}
            onError={() => setImageFailed(true)}
          />
        ))}
      <Button
        variant="secondary"
        aria-expanded={showCode}
        aria-label={`${showCode ? 'Nascondi il codice' : 'Mostra il codice da inserire a mano'}: ${seat}`}
        onClick={() => setShowCode(!showCode)}
      >
        {showCode ? 'Nascondi il codice' : 'Mostra il codice da inserire a mano'}
      </Button>
      {showCode && <ManualCode api={api} buyer={buyer} orderId={orderId} ticketId={ticket.id} />}
    </li>
  );
}

export function TicketsPanel({
  order,
  buyer,
  api,
  live,
}: {
  order: Schemas['Order'];
  buyer: string;
  api: BuyerApi;
  live: boolean;
}) {
  const headingId = useId();
  const tickets = useQuery({
    queryKey: ['tickets', order.id, buyer],
    queryFn: async ({ signal }) => {
      const response = await api.client.GET('/api/v1/orders/{id}/tickets', {
        params: { path: { id: order.id } },
        signal,
        cache: 'no-store',
      });
      if (response.response.status === 404) return null;
      if (!response.data) throw new Error('Impossibile caricare i biglietti.');
      return response.data.tickets;
    },
    refetchInterval: (query) =>
      query.state.data === null && !query.state.error
        ? live
          ? LIVE_QUERY_RECHECK_INTERVAL_MS
          : TICKET_ISSUANCE_POLL_INTERVAL_MS
        : false,
  });
  const event = useQuery({
    queryKey: ['ticket-event', order.saleId],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/events/{id}', {
          params: { path: { id: order.saleId } },
          signal,
        }),
      ),
  });
  return (
    <section className="tickets-panel" aria-labelledby={headingId}>
      <h2 id={headingId}>Biglietti</h2>
      {event.data && (
        <p>
          <time dateTime={event.data.startsAt}>
            {formatEventDateTime(event.data.startsAt, event.data.timeZone)}
          </time>
          {' · '}
          {venueAddress(event.data)}, {event.data.city}
        </p>
      )}
      {tickets.isError ? (
        <Alert>
          Impossibile caricare i biglietti.{' '}
          <Button onClick={() => void tickets.refetch()}>Riprova</Button>
        </Alert>
      ) : tickets.data ? (
        <>
          <p>Mostra all’ingresso il QR del tuo posto.</p>
          <ul className="buyer-tickets">
            {tickets.data.map((ticket) => (
              <Ticket
                key={ticket.id}
                ticket={ticket}
                orderId={order.id}
                api={api}
                buyer={buyer}
                timeZone={event.data?.timeZone}
              />
            ))}
          </ul>
        </>
      ) : (
        <p role="status">Preparo i biglietti…</p>
      )}
    </section>
  );
}
