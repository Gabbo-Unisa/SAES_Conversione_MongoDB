'use client';
import { useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiRequestError, unwrap, type Schemas } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import {
  BookingProvider,
  BuyerOnly,
  reservationLabels,
  StaleNotice,
  useBuyer,
  type BuyerApi,
} from './client';
import { Countdown } from './countdown';
import { ChangeList, confirmedEvent, factChanges } from './event-changes';
import { EventFacts, useEvent } from './event-facts';
import { PurchaseItems } from './purchase-items';

const RESERVATION_POLL_INTERVAL_MS = 5_000;

const closedMessages = {
  CONVERTITA: 'L’acquisto è completato.',
  SCADUTA: 'Il tempo per pagare è finito: i posti sono di nuovo in vendita.',
  ANNULLATA: 'I posti sono di nuovo in vendita.',
};

const orderKey = (buyer: string, reservationId: string) =>
  `eventflow:order:${buyer}:${reservationId}`;

/**
 * Invia la richiesta con la stessa chiave finché non arriva una risposta: ricaricare la pagina o
 * premere due volte non crea un secondo ordine. Con la risposta la chiave si butta, così dopo un
 * pagamento rifiutato si può riprovare con un ordine nuovo. `event` è quello che il cliente ha
 * davanti: se nel frattempo è cambiato, l'ordine non parte (UC-ACQ-03, 4b).
 */
async function startOrder(
  api: BuyerApi,
  buyer: string,
  reservationId: string,
  event: Schemas['EventFacts'],
) {
  const storageKey = orderKey(buyer, reservationId);
  const saved = sessionStorage.getItem(storageKey);
  const key = saved && /^[a-f0-9-]{36}$/.test(saved) ? saved : crypto.randomUUID();
  sessionStorage.setItem(storageKey, key);
  try {
    const order = unwrap(
      await api.client.POST('/api/v1/orders', {
        params: { header: { 'Idempotency-Key': key } },
        body: { reservationId, event: confirmedEvent(event) },
      }),
    );
    sessionStorage.removeItem(storageKey);
    return order;
  } catch (error) {
    if (error instanceof ApiRequestError && !error.problem.retryable)
      sessionStorage.removeItem(storageKey);
    throw error;
  }
}

/** Data e luogo attuali; per gli eventi pubblicati prima che Reservation avesse il luogo, da Event. */
function Facts({ api, reservation }: { api: BuyerApi; reservation: Schemas['Reservation'] }) {
  const known = reservation.event.venueName !== '';
  const event = useEvent(api, reservation.eventId, !known).data;
  return <EventFacts event={known ? reservation.event : event} />;
}

function Details({ id, api, buyer }: { id: string; api: BuyerApi; buyer: string }) {
  const reservation = useQuery({
    queryKey: ['reservation', id, buyer],
    queryFn: async ({ signal }) => {
      const startedAt = performance.now();
      const data = unwrap(
        await api.client.GET('/api/v1/reservations/{id}', { params: { path: { id } }, signal }),
      );
      return { data, startedAt };
    },
    refetchInterval: (query) => {
      const state = query.state.data?.data.state;
      return state === 'ATTIVA' || state === 'IN_PAGAMENTO' ? RESERVATION_POLL_INTERVAL_MS : false;
    },
  });
  const refresh = () => void reservation.refetch();
  const orderId = reservation.data?.data.payment?.orderId;
  useEffect(() => {
    // L'ordine c'è già, anche se la risposta si era persa: la chiave salvata ha finito il suo lavoro.
    // Altrimenti, dopo un rifiuto, riaprirebbe l'ordine vecchio invece di crearne uno nuovo.
    if (orderId) sessionStorage.removeItem(orderKey(buyer, id));
  }, [orderId, buyer, id]);
  const pay = useMutation({
    mutationFn: (event: Schemas['EventFacts']) => startOrder(api, buyer, id, event),
    onSuccess: (order) => location.assign(`/orders/${order.id}`),
    onError: refresh,
  });
  const cancel = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.POST('/api/v1/reservations/{id}/cancel', { params: { path: { id } } }),
      ),
    onSettled: refresh,
  });
  if (reservation.isPending) return <p role="status">Carico la prenotazione…</p>;
  if (reservation.isLoadingError)
    return (
      <Alert>
        {reservation.error instanceof ApiRequestError
          ? reservation.error.message
          : 'Impossibile caricare la prenotazione.'}{' '}
        <Button onClick={refresh}>Riprova</Button>
      </Alert>
    );
  const { data, startedAt } = reservation.data;
  const error = pay.error ?? cancel.error;
  const changes = data.confirmed ? factChanges(data.confirmed, data.event) : [];
  const busy = pay.isPending || pay.isSuccess || cancel.isPending;
  return (
    <article className="order-card order-details">
      <header className="order-heading">
        <h1>{data.title}</h1>
        <p className="order-state" data-state={data.state} role="status">
          {reservationLabels[data.state]}
        </p>
        <Facts api={api} reservation={data} />
      </header>
      <StaleNotice query={reservation} />
      {data.state === 'ATTIVA' && (
        <div className="order-hold">
          <Countdown
            until={data.expiresAt}
            serverNow={data.serverNow}
            startedAt={startedAt}
            label="Tempo rimasto alla scadenza della prenotazione"
          />
          <p>I posti restano riservati fino alla scadenza della prenotazione.</p>
        </div>
      )}
      <PurchaseItems items={data.items} totalMinor={data.totalMinor} />
      {data.state === 'ATTIVA' && changes.length > 0 && (
        <div className="change-notice" role="alert">
          <p>
            <strong>L’organizzatore ha cambiato l’evento dopo la tua prenotazione.</strong> Se i
            nuovi dati vanno bene confermali, altrimenti annulla la prenotazione.
          </p>
          <ChangeList changes={changes} />
        </div>
      )}
      {data.state === 'ATTIVA' ? (
        <div className="reservation-actions">
          <Button disabled={busy} onClick={() => pay.mutate(data.event)}>
            {pay.isPending || pay.isSuccess
              ? 'Preparazione…'
              : changes.length
                ? 'Confermo i nuovi dati e continuo'
                : data.totalMinor === 0
                  ? 'Conferma i biglietti gratuiti'
                  : pay.isError
                    ? 'Riprova ad andare al pagamento'
                    : 'Vai al pagamento'}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => cancel.mutate()}>
            {cancel.isPending ? 'Annullamento…' : 'Annulla la prenotazione'}
          </Button>
        </div>
      ) : (
        <p>
          {data.state === 'IN_PAGAMENTO'
            ? 'C’è un pagamento in corso per questi posti.'
            : closedMessages[data.state]}{' '}
          {data.payment && (data.state === 'IN_PAGAMENTO' || data.state === 'CONVERTITA') && (
            <a href={`/orders/${data.payment.orderId}`}>Apri l’ordine</a>
          )}
        </p>
      )}
      {error && (
        <Alert>
          {error instanceof ApiRequestError
            ? error.message
            : 'Nessuna risposta. Ripeti la stessa richiesta: non si crea un doppione.'}
        </Alert>
      )}
      <p className="order-links">
        <a className="back-link" href={`/events/${data.eventId}`}>
          Torna all’evento
        </a>
        <a className="back-link" href="/orders">
          Tutti gli ordini
        </a>
      </p>
      <small className="muted">Numero della prenotazione: {data.id}</small>
    </article>
  );
}

function Page({ id }: { id: string }) {
  const { api, session } = useBuyer();
  return (
    <BuyerOnly
      session={session}
      returnTo={`/reservations/${id}`}
      label="Accedi per aprire la prenotazione"
    >
      {(buyer) => <Details key={buyer} id={id} api={api} buyer={buyer} />}
    </BuyerOnly>
  );
}

export function ReservationDetails({ id }: { id: string }) {
  return (
    <BookingProvider>
      <Page id={id} />
    </BookingProvider>
  );
}
