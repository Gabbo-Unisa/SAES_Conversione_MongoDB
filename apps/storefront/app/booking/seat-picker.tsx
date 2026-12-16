'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  liveQueryPollInterval,
  ApiRequestError,
  newId,
  unwrap,
  type Schemas,
} from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { SignIn, useBuyer, type BuyerApi } from './client';
import {
  ChangeList,
  confirmedEvent,
  factChanges,
  priceChanges,
  seatChanges,
} from './event-changes';
import { formatPrice } from '../format';
import { ActiveReservation } from './active-reservation';
import { splitLostSeats } from './seat-conflict';
import { SaleSeats } from './sale-seats';
import { TicketQuantities } from './ticket-quantities';

type Sale = Schemas['PublicSale'];
/** I posti scelti sulla mappa (UC-ACQ-02), oppure quanti biglietti per categoria (UC-ACQ-01). */
type Choice = { seatIds: string[] } | { tickets: { categoryId: string; quantity: number }[] };
type Pending = { key: string; choice: Choice };

/** Quanti biglietti e quanto costano adesso, con i prezzi della vendita. */
function summary(sale: Sale, choice: Choice) {
  const prices = new Map(sale.categories.map(({ id, priceMinor }) => [id, priceMinor]));
  const tickets =
    'seatIds' in choice
      ? sale.seats
          .filter((seat) => choice.seatIds.includes(seat.seatId))
          .map(({ categoryId }) => ({ categoryId, quantity: 1 }))
      : choice.tickets;
  return {
    count: tickets.reduce((sum, { quantity }) => sum + quantity, 0),
    totalMinor: tickets.reduce(
      (sum, { categoryId, quantity }) => sum + quantity * (prices.get(categoryId) ?? 0),
      0,
    ),
  };
}

function isChoice(value: unknown): value is Choice {
  if (!value || typeof value !== 'object') return false;
  if ('seatIds' in value)
    return (
      Array.isArray(value.seatIds) &&
      value.seatIds.length > 0 &&
      value.seatIds.every((id: unknown) => typeof id === 'string')
    );
  return 'tickets' in value && Array.isArray(value.tickets) && value.tickets.length > 0;
}

function restore(storageKey: string): Pending | null {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    if (
      data &&
      typeof data === 'object' &&
      'key' in data &&
      'choice' in data &&
      typeof data.key === 'string' &&
      /^[a-f0-9-]{36}$/.test(data.key) &&
      isChoice(data.choice)
    )
      return { key: data.key, choice: data.choice };
  } catch {
    // Dati rovinati nel browser: non dicono nulla di quello che sa il server.
  }
  return null;
}

/** `seen`: data e luogo scritti nella pagina, cioè quelli che il cliente sta leggendo. */
type Props = { sale: Sale; seen: Schemas['EventFacts']; live: boolean };

export function SeatPicker({ sale, seen, live }: Props) {
  const { api, session } = useBuyer();
  if (session.isPending) return <p role="status">Verifico l’account…</p>;
  if (session.isLoadingError)
    return (
      <Alert>
        Impossibile verificare l’account.{' '}
        <Button onClick={() => void session.refetch()}>Riprova</Button>
      </Alert>
    );
  if (!session.data.user)
    return (
      <>
        <SignIn returnTo={`/events/${sale.id}`} />
        {sale.seatMap && <SaleSeats sale={sale} selectedIds={[]} disabled onSelect={() => {}} />}
      </>
    );
  return (
    <Selection
      key={session.data.user.sub}
      sale={sale}
      seen={seen}
      live={live}
      api={api}
      buyer={session.data.user.sub}
    />
  );
}

function Selection({ sale, seen, api, buyer, live }: Props & { api: BuyerApi; buyer: string }) {
  const cache = useQueryClient();
  const router = useRouter();
  // La vendita si aggiorna da sola: se cambiano data, luogo o prezzi il cliente deve accorgersene e
  // confermarli, non trovarseli cambiati sotto gli occhi (UC-ACQ-01, flusso 5d).
  const [accepted, setAccepted] = useState({ event: seen, categories: sale.categories });
  // Senza mappa dei posti i biglietti si scelgono solo per quantità.
  const [mode, setMode] = useState<'seats' | 'quantities'>(sale.seatMap ? 'seats' : 'quantities');
  // I posti scelti, com'erano al momento della scelta.
  const [selected, setSelected] = useState<Sale['seats']>([]);
  // I posti che altri hanno preso mentre si sceglieva (UC-ACQ-02, 5a).
  const [lost, setLost] = useState<string[]>([]);
  const changes = [
    ...factChanges(accepted.event, sale.event),
    ...priceChanges(accepted.categories, sale.categories),
    ...(mode === 'seats' ? seatChanges(selected, sale.seats) : []),
  ];
  function accept() {
    setAccepted({ event: sale.event, categories: sale.categories });
    const ids = new Set(selected.map(({ seatId }) => seatId));
    setSelected(sale.seats.filter(({ seatId }) => ids.has(seatId)));
    reserve.reset();
    router.refresh();
  }
  const storageKey = `eventflow:reservation:${buyer}:${sale.id}`;
  const [pending, setPending] = useState(() => restore(storageKey));
  const [quantities, setQuantities] = useState<ReadonlyMap<string, number>>(new Map());
  const reservations = useQuery({
    queryKey: ['reservations', sale.id, buyer],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/reservations', {
          params: { query: { eventId: sale.id } },
          signal,
        }),
      ),
    refetchInterval: (query) => liveQueryPollInterval(live && !query.state.error),
  });
  const active = reservations.data?.items[0];
  const activeId = active?.id;
  useEffect(() => {
    // La prenotazione c'è già, anche se la risposta si era persa: la richiesta salvata non serve più.
    if (!activeId) return;
    sessionStorage.removeItem(storageKey);
    setPending(null);
  }, [activeId, storageKey]);
  const onSale = new Set(
    sale.categories.filter(({ state }) => state === 'OPEN').map(({ id }) => id),
  );
  const selectable = (seat: Sale['seats'][number]) =>
    seat.state === 'LIBERO' && onSale.has(seat.categoryId);
  const selectedIds = new Set(selected.map(({ seatId }) => seatId));
  const chosen = sale.seats.filter((seat) => selectedIds.has(seat.seatId) && selectable(seat));
  const tickets = [...quantities]
    .filter(([categoryId, quantity]) => quantity > 0 && onSale.has(categoryId))
    .map(([categoryId, quantity]) => ({ categoryId, quantity }));
  const choice: Choice =
    mode === 'seats' ? { seatIds: chosen.map((seat) => seat.seatId) } : { tickets };
  const { count, totalMinor } = summary(sale, pending?.choice ?? choice);
  const reserve = useMutation({
    mutationFn: async () => {
      const request = pending ?? { key: newId(), choice };
      // La chiave si salva prima di inviare: una risposta persa non crea una seconda prenotazione.
      sessionStorage.setItem(storageKey, JSON.stringify(request));
      setPending(request);
      return unwrap(
        await api.client.POST('/api/v1/reservations', {
          params: { header: { 'Idempotency-Key': request.key } },
          body: {
            eventId: sale.id,
            ...request.choice,
            event: confirmedEvent(sale.event),
            totalMinor,
          },
        }),
      );
    },
    onSuccess: (reservation) => {
      sessionStorage.removeItem(storageKey);
      location.assign(`/reservations/${reservation.id}`);
    },
    onError: (error) => {
      if (
        error instanceof ApiRequestError &&
        !error.problem.retryable &&
        error.problem.code !== 'INTERNAL_ERROR'
      ) {
        sessionStorage.removeItem(storageKey);
        setPending(null);
        // Se sono cambiati data, luogo o prezzi la scelta resta: basta confermare di nuovo.
        if (error.problem.code === 'SEATS_UNAVAILABLE') {
          // Si tolgono solo i posti persi: gli altri restano scelti.
          const split = splitLostSeats(error.problem.fieldErrors?.['seatIds'], selected);
          setSelected(split.kept);
          setLost(split.lost);
        } else if (!['EVENT_CHANGED', 'PRICE_CHANGED'].includes(error.problem.code))
          setSelected([]);
      }
      void cache.invalidateQueries({ queryKey: ['sale', sale.id] });
      void reservations.refetch();
    },
  });
  const disabled =
    sale.state !== 'OPEN' ||
    Boolean(active) ||
    Boolean(pending) ||
    reserve.isPending ||
    !reservations.data;
  const chosenIds = chosen.map((seat) => seat.seatId);
  function select(id: string) {
    const seat = sale.seats.find(({ seatId }) => seatId === id);
    if (disabled || !seat || !selectable(seat)) return;
    setLost([]);
    // Un posto che nel frattempo è stato preso da altri esce dalla scelta.
    const kept = selected.filter(({ seatId }) => chosenIds.includes(seatId));
    if (chosenIds.includes(id)) setSelected(kept.filter(({ seatId }) => seatId !== id));
    else if (kept.length < sale.maxTickets) setSelected([...kept, seat]);
  }
  return (
    <section className="seat-selection" aria-label="Scelta dei posti">
      {active && (
        <ActiveReservation
          reservation={active}
          api={api}
          onChanged={() => {
            void reservations.refetch();
            void cache.invalidateQueries({ queryKey: ['sale', sale.id] });
          }}
        />
      )}
      {reservations.isLoadingError && (
        <Alert>
          Impossibile verificare le tue prenotazioni.{' '}
          <Button onClick={() => void reservations.refetch()}>Riprova</Button>
        </Alert>
      )}
      <p className="muted">
        Puoi prenotare al massimo {sale.maxTickets} biglietti, contando tutte le categorie. La
        prenotazione dura {sale.reservationMinutes} minuti.
      </p>
      {sale.seatMap && (
        <div className="choice-mode" role="group" aria-label="Come scegliere i biglietti">
          <button type="button" aria-pressed={mode === 'seats'} onClick={() => setMode('seats')}>
            Scelgo i posti
          </button>
          <button
            type="button"
            aria-pressed={mode === 'quantities'}
            onClick={() => setMode('quantities')}
          >
            Scelgo solo quanti biglietti
          </button>
        </div>
      )}
      {mode === 'seats' ? (
        <SaleSeats sale={sale} selectedIds={chosenIds} disabled={disabled} onSelect={select} />
      ) : (
        <TicketQuantities
          sale={sale}
          quantities={quantities}
          disabled={disabled}
          onChange={setQuantities}
        />
      )}
      {pending && (
        <Alert>
          Richiesta salvata. Ripetila per conoscere l’esito: non verrà creata una seconda
          prenotazione.
        </Alert>
      )}
      {reserve.error && (
        <Alert>
          {reserve.error instanceof ApiRequestError
            ? reserve.error.message
            : pending
              ? 'Nessuna risposta. Ripeti la richiesta salvata.'
              : 'Impossibile salvare la richiesta nel browser. Consenti a questo sito di salvare dati.'}
        </Alert>
      )}
      {lost.length > 0 && (
        <Alert>
          {lost.length === 1
            ? 'Questo posto non è più disponibile'
            : 'Questi posti non sono più disponibili'}
          : {lost.join('; ')}. {lost.length === 1 ? 'L’ho tolto' : 'Li ho tolti'} dalla scelta: gli
          altri posti restano selezionati. Controlla la mappa aggiornata e prenota di nuovo.
        </Alert>
      )}
      {changes.length > 0 && !active && (
        <div className="change-notice" role="alert">
          <p>
            <strong>L’organizzatore ha cambiato questo evento.</strong> Controlla i nuovi dati prima
            di prenotare.
          </p>
          <ChangeList changes={changes} />
          <Button variant="secondary" onClick={accept}>
            Ho letto, va bene
          </Button>
        </div>
      )}
      <div className="seat-checkout">
        <p aria-live="polite">
          Selezionati: {count} · <strong>{formatPrice(totalMinor)}</strong>
        </p>
        <Button
          disabled={
            reserve.isPending ||
            reserve.isSuccess ||
            changes.length > 0 ||
            (!pending && (disabled || !count))
          }
          onClick={() => reserve.mutate()}
        >
          {reserve.isPending ? 'Prenotazione…' : pending ? 'Ripeti la richiesta' : 'Prenota'}
        </Button>
      </div>
    </section>
  );
}
