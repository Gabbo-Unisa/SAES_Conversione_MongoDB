'use client';
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { unwrap, type Schemas } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { BookingProvider, BuyerOnly, StaleNotice, useBuyer, type BuyerApi } from './client';
import { EventTitle, useEvent } from './event-facts';
import { MyTicket } from './my-ticket';

const PREPARING_POLL_INTERVAL_MS = 3_000;

function Row({ api, ticket }: { api: BuyerApi; ticket: Schemas['MyTicket'] }) {
  const event = useEvent(api, ticket.eventId);
  return (
    <MyTicket
      ticket={ticket}
      event={event.data}
      eventFailed={event.isLoadingError}
      concluded={event.data?.state === 'CONCLUSO'}
    />
  );
}

/** «I miei biglietti» (UC-ACQ-05): i biglietti emessi e gli ordini che li stanno preparando. */
function Tickets({ api, buyer }: { api: BuyerApi; buyer: string }) {
  const [page, setPage] = useState(1);
  // Flusso 2a: un ordine Pagato non ha ancora i biglietti. Si guarda la prima pagina degli ordini,
  // dal più recente: l'emissione dura pochi secondi.
  const orders = useQuery({
    queryKey: ['orders', 1, buyer],
    queryFn: async ({ signal }) =>
      unwrap(await api.client.GET('/api/v1/orders', { params: { query: { page: 1 } }, signal })),
    refetchInterval: (query) =>
      query.state.data?.items.some(({ state }) => state === 'PAGATO')
        ? PREPARING_POLL_INTERVAL_MS
        : false,
  });
  const preparing = orders.data?.items.filter(({ state }) => state === 'PAGATO') ?? [];
  const tickets = useQuery({
    // Quando un ordine smette di essere in preparazione, la chiave cambia e l'elenco si rilegge.
    queryKey: ['my-tickets', buyer, page, preparing.map(({ id }) => id).join()],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/tickets', {
          params: { query: { page } },
          signal,
          cache: 'no-store',
        }),
      ),
    // Senza memoria delle letture vecchie: un elenco di prima dell'emissione non ricompare. Mentre
    // si rilegge resta a video quello attuale, segnato come provvisorio.
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
  // I biglietti non dipendono dal servizio Order: se è giù, l'elenco si vede lo stesso.
  if (tickets.isLoadingError)
    return (
      <Alert>
        Impossibile caricare i biglietti.{' '}
        <Button onClick={() => void tickets.refetch()}>Riprova</Button>
      </Alert>
    );
  if (!tickets.data) return <p role="status">Carico i biglietti…</p>;
  const { data, isPlaceholderData } = tickets;
  return (
    <>
      <StaleNotice query={tickets} />
      {orders.isLoadingError && (
        <Alert>
          Impossibile controllare se ci sono biglietti in preparazione.{' '}
          <Button onClick={() => void orders.refetch()}>Riprova</Button>
        </Alert>
      )}
      {preparing.length > 0 && (
        <section className="tickets-panel" aria-label="Biglietti in preparazione">
          <h2>Biglietti in preparazione</h2>
          <StaleNotice query={orders} />
          <ul>
            {preparing.map((order) => (
              <li key={order.id}>
                <a href={`/orders/${order.id}`}>
                  <EventTitle api={api} item={order} />
                </a>
              </li>
            ))}
          </ul>
          <p role="status">Il pagamento è confermato: i biglietti compariranno qui tra poco.</p>
        </section>
      )}
      {/* Flusso 2b: si dice solo quando è certo, cioè con entrambe le risposte aggiornate. */}
      {!data.total && !isPlaceholderData && orders.isSuccess && !preparing.length && (
        <p className="empty">
          Non hai ancora biglietti. <a href="/">Trova un evento</a>
        </p>
      )}
      <ul className="buyer-tickets" aria-busy={isPlaceholderData}>
        {data.tickets.map((ticket) => (
          <Row key={ticket.id} api={api} ticket={ticket} />
        ))}
      </ul>
      {(page > 1 || data.total > data.pageSize) && (
        <nav className="pagination" aria-label="Pagine dei biglietti">
          <Button
            variant="secondary"
            disabled={page === 1 || isPlaceholderData}
            onClick={() => setPage(page - 1)}
          >
            Indietro
          </Button>
          <span>Pagina {page}</span>
          <Button
            variant="secondary"
            disabled={page * data.pageSize >= data.total || isPlaceholderData}
            onClick={() => setPage(page + 1)}
          >
            Avanti
          </Button>
        </nav>
      )}
    </>
  );
}

function Page() {
  const { api, session } = useBuyer();
  return (
    <BuyerOnly session={session} returnTo="/tickets" label="Accedi per vedere i tuoi biglietti">
      {(buyer) => <Tickets key={buyer} api={api} buyer={buyer} />}
    </BuyerOnly>
  );
}

export function TicketList() {
  return (
    <BookingProvider>
      <Page />
    </BookingProvider>
  );
}
