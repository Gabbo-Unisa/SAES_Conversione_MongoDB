'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  liveQueryPollInterval,
  ApiRequestError,
  unwrap,
  type Schemas,
} from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { SignIn, useBuyer, type BuyerApi } from './client';
import { formatPrice } from '../format';
import { SaleSeats } from './sale-seats';
import { TicketQuantities } from './ticket-quantities';

type Sale = Schemas['PublicSale'];
/** I posti scelti sulla mappa (UC-ACQ-02), oppure quanti biglietti per categoria (UC-ACQ-01). */
type Choice = { seatIds: string[] } | { tickets: { categoryId: string; quantity: number }[] };
type Pending = { key: string; choice: Choice };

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

export function SeatPicker({ sale, live }: { sale: Sale; live: boolean }) {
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
      live={live}
      api={api}
      buyer={session.data.user.sub}
    />
  );
}

function ActiveReservation({ reservation }: { reservation: Schemas['Reservation'] }) {
  return (
    <Alert>
      {reservation.state === 'IN_PAGAMENTO' && reservation.payment ? (
        <>
          Hai un pagamento in corso per questo evento.{' '}
          <a href={`/orders/${reservation.payment.orderId}`}>Apri l’ordine</a>
        </>
      ) : (
        <>
          Hai già una prenotazione attiva per questo evento.{' '}
          <a href={`/reservations/${reservation.id}`}>Apri la prenotazione</a> per pagarla, oppure
          annullala per scegliere altri posti.
        </>
      )}
    </Alert>
  );
}

function Selection({
  sale,
  api,
  buyer,
  live,
}: {
  sale: Sale;
  api: BuyerApi;
  buyer: string;
  live: boolean;
}) {
  const cache = useQueryClient();
  const storageKey = `eventflow:reservation:${buyer}:${sale.id}`;
  const [pending, setPending] = useState(() => restore(storageKey));
  const [mode, setMode] = useState<'seats' | 'quantities'>('seats');
  const [selected, setSelected] = useState<string[]>([]);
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
  const chosen = sale.seats.filter(
    (seat) => selected.includes(seat.seatId) && seat.state === 'LIBERO',
  );
  const prices = new Map(sale.seats.map((seat) => [seat.categoryId, seat.priceMinor]));
  const tickets = [...quantities]
    .filter(([, quantity]) => quantity > 0)
    .map(([categoryId, quantity]) => ({ categoryId, quantity }));
  const choice: Choice =
    mode === 'seats' ? { seatIds: chosen.map((seat) => seat.seatId) } : { tickets };
  const count =
    mode === 'seats' ? chosen.length : tickets.reduce((sum, { quantity }) => sum + quantity, 0);
  const totalMinor =
    mode === 'seats'
      ? chosen.reduce((sum, seat) => sum + seat.priceMinor, 0)
      : tickets.reduce((sum, t) => sum + t.quantity * (prices.get(t.categoryId) ?? 0), 0);
  const reserve = useMutation({
    mutationFn: async () => {
      const request = pending ?? { key: crypto.randomUUID(), choice };
      // La chiave si salva prima di inviare: una risposta persa non crea una seconda prenotazione.
      sessionStorage.setItem(storageKey, JSON.stringify(request));
      setPending(request);
      return unwrap(
        await api.client.POST('/api/v1/reservations', {
          params: { header: { 'Idempotency-Key': request.key } },
          body: { eventId: sale.id, ...request.choice },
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
    if (disabled || !sale.seats.some((seat) => seat.seatId === id && seat.state === 'LIBERO'))
      return;
    if (chosenIds.includes(id)) setSelected(chosenIds.filter((value) => value !== id));
    else if (chosenIds.length < sale.maxTickets) setSelected([...chosenIds, id]);
  }
  return (
    <section className="seat-selection" aria-label="Scelta dei posti">
      {active && <ActiveReservation reservation={active} />}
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
      <div className="seat-checkout">
        <p aria-live="polite">
          Selezionati: {count} · <strong>{formatPrice(totalMinor)}</strong>
        </p>
        <Button
          disabled={reserve.isPending || reserve.isSuccess || (!pending && (disabled || !count))}
          onClick={() => reserve.mutate()}
        >
          {reserve.isPending ? 'Prenotazione…' : pending ? 'Ripeti la richiesta' : 'Prenota'}
        </Button>
      </div>
    </section>
  );
}
