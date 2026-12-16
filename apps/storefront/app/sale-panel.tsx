'use client';
import { useCallback, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  liveQueryPollInterval,
  createApiClient,
  unwrap,
  type Schemas,
} from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { SeatPicker } from './booking/seat-picker';
import { StaleNotice } from './booking/client';
import { useLiveUpdates } from './booking/use-live-updates';
import { categoryNote, formatEventDateTime, formatPrice, salePeriod } from './format';

const MIN_SALE_BOUNDARY_POLL_INTERVAL_MS = 100;
const SALE_BOUNDARY_CLOCK_MARGIN_MS = 50;

const labels = {
  SCHEDULED: 'Vendita non ancora iniziata',
  OPEN: 'Vendita aperta',
  PAUSED: 'Vendita sospesa',
  CLOSED: 'Vendita chiusa',
};
type Props = {
  id: string;
  /** Data e luogo scritti nella pagina dell'evento. */
  seen: Schemas['EventFacts'];
};

function SaleDetails({ id, seen }: Props) {
  const [api] = useState(createApiClient);
  const cache = useQueryClient();
  const refresh = useCallback(async () => {
    await Promise.all([
      cache.cancelQueries({ queryKey: ['sale', id] }),
      cache.cancelQueries({ queryKey: ['reservations'] }),
    ]);
    await Promise.all([
      cache.invalidateQueries({ queryKey: ['sale', id] }),
      cache.invalidateQueries({ queryKey: ['reservations'] }),
    ]);
  }, [cache, id]);
  const live = useLiveUpdates(`/api/v1/sales/${id}/updates`, refresh);
  const sale = useQuery({
    queryKey: ['sale', id],
    queryFn: async ({ signal }) => {
      const observedAt = performance.now();
      const data = unwrap(
        await api.client.GET('/api/v1/sales/{id}', { params: { path: { id } }, signal }),
      );
      return { data, observedAt };
    },
    refetchInterval: (query) => {
      if (query.state.error) return liveQueryPollInterval(false);
      const snapshot = query.state.data;
      const normal = liveQueryPollInterval(live);
      if (!snapshot) return normal;
      // Il prossimo momento in cui apre o chiude la vendita, di tutto l'evento o di una categoria.
      const now = Date.parse(snapshot.data.serverNow) + performance.now() - snapshot.observedAt;
      const next = [snapshot.data, ...snapshot.data.categories]
        .flatMap(({ salesStartsAt, salesEndsAt }) => [salesStartsAt, salesEndsAt])
        .map((instant) => Date.parse(instant) - now + SALE_BOUNDARY_CLOCK_MARGIN_MS)
        .filter((delay) => delay > 0);
      return Math.max(MIN_SALE_BOUNDARY_POLL_INTERVAL_MS, Math.min(normal, ...next));
    },
  });
  if (sale.isPending)
    return (
      <p className="sale-loading" role="status">
        Verifico lo stato della vendita…
      </p>
    );
  if (sale.isLoadingError)
    return (
      <Alert>
        <p>Impossibile ottenere lo stato aggiornato della vendita.</p>
        <Button variant="secondary" onClick={() => void sale.refetch()}>
          Riprova
        </Button>
      </Alert>
    );
  const data = sale.data.data;
  const seats = new Map<string, { total: number; free: number }>();
  for (const seat of data.seats) {
    const count = seats.get(seat.categoryId) ?? { total: 0, free: 0 };
    count.total++;
    if (seat.state === 'LIBERO') count.free++;
    seats.set(seat.categoryId, count);
  }
  return (
    <div>
      <p className={`sale-status sale-${data.state.toLowerCase()}`} role="status">
        {labels[data.state]}
      </p>
      {data.state === 'SCHEDULED' && (
        <p>Inizio vendita: {formatEventDateTime(data.salesStartsAt, data.event.timeZone)}</p>
      )}
      <ul className="price-list">
        {data.categories.map((category) => {
          const { total, free } = seats.get(category.id) ?? { total: 0, free: 0 };
          // Senza posti numerati i biglietti non si contano dai posti: li dice la vendita.
          const count = typeof category.available === 'number' ? category.available : null;
          return (
            <li key={category.id}>
              <span>
                {category.name}
                {category.description && <small>{category.description}</small>}
                <small>
                  {count !== null
                    ? count
                      ? `Biglietti disponibili: ${count}`
                      : 'Biglietti esauriti'
                    : free
                      ? `Posti liberi: ${free} su ${total}`
                      : 'Posti esauriti'}
                  {data.state === 'OPEN' &&
                    category.state !== 'OPEN' &&
                    ` · ${categoryNote(category, data.event.timeZone)}`}
                </small>
                <small>{salePeriod(category, data.event.timeZone)}</small>
              </span>
              <strong>{formatPrice(category.priceMinor)}</strong>
            </li>
          );
        })}
      </ul>
      <SeatPicker sale={data} seen={seen} live={live} />
      <p className="muted" data-live={live ? 'true' : 'false'}>
        I posti liberi si aggiornano da soli.
      </p>
      <StaleNotice query={sale} />
    </div>
  );
}
export function SalePanel(props: Props) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <SaleDetails {...props} />
    </QueryClientProvider>
  );
}
