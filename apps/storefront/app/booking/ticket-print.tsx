'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiRequestError, unwrap } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { BookingProvider, BuyerOnly, useBuyer, type BuyerApi } from './client';
import { useEvent } from './event-facts';
import { ticketQrPath, useTicketCode } from './ticket-access';
import { TicketSheet } from './ticket-sheet';

type Ids = { orderId: string; ticketId: string };

/** Il dettaglio di un biglietto del cliente, pronto da stampare (UC-ACQ-05, passo 4 e 4a). */
function Printable({ api, buyer, orderId, ticketId }: Ids & { api: BuyerApi; buyer: string }) {
  const [qr, setQr] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const order = useQuery({
    queryKey: ['order', orderId, buyer],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/orders/{id}', { params: { path: { id: orderId } }, signal }),
      ),
  });
  const tickets = useQuery({
    queryKey: ['printable-tickets', orderId, buyer],
    queryFn: async ({ signal }) => {
      const response = await api.client.GET('/api/v1/orders/{id}/tickets', {
        params: { path: { id: orderId } },
        signal,
        cache: 'no-store',
      });
      if (response.response.status === 404) return [];
      return unwrap(response).tickets;
    },
  });
  const ticket = tickets.data?.find((item) => item.id === ticketId);
  const code = useTicketCode(api, buyer, orderId, ticketId, Boolean(ticket));
  const event = useEvent(api, order.data?.eventId ?? '', Boolean(order.data));
  const back = (
    <>
      <a className="back-link" href="/tickets">
        I miei biglietti
      </a>{' '}
      <a className="back-link" href={`/orders/${orderId}`}>
        Torna all’ordine
      </a>
    </>
  );

  const failed = [order, tickets, code, event].find((query) => query.isLoadingError);
  if (failed)
    return (
      <>
        <Alert>
          {failed.error instanceof ApiRequestError
            ? failed.error.message
            : 'Impossibile preparare il biglietto.'}{' '}
          <Button onClick={() => void failed.refetch()}>Riprova</Button>
        </Alert>
        <p>{back}</p>
      </>
    );
  if (order.data && tickets.data && !ticket)
    return (
      <>
        <Alert>
          {order.data.state === 'PAGATO'
            ? 'Il biglietto è in preparazione: torna tra poco.'
            : 'Biglietto non trovato.'}
        </Alert>
        <p>{back}</p>
      </>
    );
  if (!ticket || code.data === undefined || !event.data)
    return <p role="status">Preparo il biglietto…</p>;

  return (
    <>
      <div className="print-actions">
        <Button disabled={qr !== 'ready'} onClick={() => window.print()}>
          Stampa
        </Button>
        {back}
        <p className="muted" role="status">
          {qr === 'loading'
            ? 'Carico il QR…'
            : 'Puoi stampare su carta o salvare in PDF dalla finestra di stampa.'}
        </p>
      </div>
      {qr === 'failed' && (
        <Alert>
          Il QR non si è caricato.{' '}
          <Button
            onClick={() => {
              setQr('loading');
              setAttempt(attempt + 1);
            }}
          >
            Riprova
          </Button>
        </Alert>
      )}
      <TicketSheet
        key={attempt}
        event={event.data}
        ticket={ticket}
        code={code.data}
        qrSrc={ticketQrPath(orderId, ticketId)}
        onQrLoad={() => setQr('ready')}
        onQrError={() => setQr('failed')}
      />
    </>
  );
}

function Page({ orderId, ticketId }: Ids) {
  const { api, session } = useBuyer();
  return (
    <BuyerOnly
      session={session}
      returnTo={`/orders/${orderId}/tickets/${ticketId}`}
      label="Accedi per vedere il biglietto"
    >
      {(buyer) => (
        <Printable key={buyer} api={api} buyer={buyer} orderId={orderId} ticketId={ticketId} />
      )}
    </BuyerOnly>
  );
}

export function TicketPrint(ids: Ids) {
  return (
    <BookingProvider>
      <Page {...ids} />
    </BookingProvider>
  );
}
