import { useCallback, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, Dialog, EmptyState, Field, Loading, Select } from '@eventflow/ui';
import { formatLocalDateTime, formatMoney } from '@eventflow/ui/format';
import { api, queryClient, unwrap, type Schemas } from './api';
import { eventListOptions } from './event-queries';
import { ErrorMessage } from './feedback';
import { useLiveUpdates } from './use-live-updates';
import { liveQueryPollInterval } from '@eventflow/api-client';

const states = {
  FENCING: 'Verifica dei biglietti',
  PENDING: 'Rimborso in corso',
  REQUIRES_REVIEW: 'Serve una verifica dell’assistenza',
  REJECTED: 'Rimborso rifiutato',
  SUCCEEDED: 'Pagamento rimborsato',
} satisfies Record<Schemas['OrderRefund']['state'], string>;
const rejection = (code: string | null) =>
  code === 'TICKETS_USED'
    ? 'Uno dei biglietti è già stato usato.'
    : code === 'REFUND_WINDOW_CLOSED'
      ? 'Il termine per il rimborso è scaduto.'
      : 'I biglietti richiedono una verifica dell’assistenza.';
/** UC-REP-01: del cliente si mostrano solo nome, cognome ed email. */
function customerLabel(customer: Schemas['OrganizerOrder']['customer']) {
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(' ');
  if (name && customer.email) return `${name} · ${customer.email}`;
  return name || customer.email || 'dati non disponibili';
}

function RefundDialog({
  organizationId,
  order,
  close,
}: {
  organizationId: string;
  order: Schemas['OrganizerOrder'];
  close: () => void;
}) {
  const [reason, setReason] = useState('');
  const refund = useMutation({
    mutationFn: async () => {
      const storageKey = `eventflow:refund:${organizationId}:${order.id}`;
      let key = sessionStorage.getItem(storageKey);
      if (!key || !/^[a-f0-9-]{36}$/.test(key)) key = crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      return unwrap(
        await api.client.POST(
          '/api/v1/organizations/{organizationId}/events/{eventId}/orders/{id}/refund',
          {
            params: {
              path: { organizationId, eventId: order.saleId, id: order.id },
              header: { 'Idempotency-Key': key },
            },
            body: { reason: reason.trim() },
          },
        ),
      );
    },
    onSuccess: close,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['organizer-orders', organizationId] }),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !refund.isPending) close();
      }}
      title="Rimborsa l’ordine"
      description="Il rimborso totale è possibile fino all’inizio dell’evento, se nessun biglietto è stato usato."
    >
      <p>
        Da rimborsare: <strong>{formatMoney(order.totalMinor, order.currency)}</strong>. Tutti i
        biglietti dell’ordine verranno annullati.
      </p>
      <p className="muted">Ordine {order.id}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          refund.mutate();
        }}
      >
        <Field
          label="Motivo del rimborso"
          value={reason}
          required
          minLength={2}
          maxLength={240}
          disabled={refund.isPending}
          onChange={(event) => setReason(event.target.value)}
        />
        <ErrorMessage error={refund.error} />
        {refund.error && (
          <p>
            La risposta potrebbe essersi persa. Aggiorna l’elenco o ripeti la richiesta con lo
            stesso motivo.
          </p>
        )}
        <Button
          type="submit"
          variant="danger"
          disabled={refund.isPending || reason.trim().length < 2}
        >
          {refund.isPending
            ? 'Invio…'
            : `Rimborsa ${formatMoney(order.totalMinor, order.currency)}`}
        </Button>
      </form>
    </Dialog>
  );
}

export function OrderRefunds({ id }: { id: string }) {
  const [eventId, setEventId] = useState('');
  const events = useQuery(eventListOptions(id));
  const published =
    events.data?.events.filter((event) => event.publication?.state === 'PUBLISHED') ?? [];
  const selected = eventId || published[0]?.id;
  return (
    <section aria-label="Ordini e rimborsi">
      <h2>Ordini e rimborsi</h2>
      <p>
        Rimborso totale fino all’inizio dell’evento. Con il rimborso i biglietti vengono bloccati e
        poi annullati.
      </p>
      <ErrorMessage error={events.error} />
      {events.isPending && <Loading />}
      {published.length > 0 ? (
        <>
          <Select
            label="Evento"
            value={selected}
            onChange={(event) => setEventId(event.target.value)}
          >
            {published.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title}
              </option>
            ))}
          </Select>
          {selected && <OrderList key={selected} organizationId={id} eventId={selected} />}
        </>
      ) : (
        !events.isPending &&
        !events.isError && (
          <EmptyState title="Nessun evento pubblicato">
            Gli ordini compariranno dopo la pubblicazione dell’evento e il pagamento dei biglietti.
          </EmptyState>
        )
      )}
    </section>
  );
}

function OrderList({ organizationId, eventId }: { organizationId: string; eventId: string }) {
  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.cancelQueries({ queryKey: ['organizer-orders', organizationId, eventId] }),
      queryClient.cancelQueries({ queryKey: ['sales-statistics', organizationId] }),
    ]);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['organizer-orders', organizationId, eventId] }),
      queryClient.invalidateQueries({ queryKey: ['sales-statistics', organizationId] }),
    ]);
  }, [organizationId, eventId]);
  const live = useLiveUpdates(
    `/api/v1/organizations/${organizationId}/events/${eventId}/orders/updates`,
    refresh,
  );
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Schemas['OrganizerOrder'] | null>(null);
  const list = useQuery({
    queryKey: ['organizer-orders', organizationId, eventId, page],
    refetchInterval: (query) => liveQueryPollInterval(live && !query.state.error),
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{organizationId}/events/{eventId}/orders', {
          params: { path: { organizationId, eventId }, query: { page } },
        }),
      ),
  });
  return (
    <div data-live={live ? 'true' : 'false'}>
      <Button variant="secondary" disabled={list.isFetching} onClick={() => void list.refetch()}>
        Aggiorna gli ordini
      </Button>
      <ErrorMessage error={list.error} />
      {list.isPending && <Loading />}
      {!list.isError && list.data && (
        <>
          <p>Ordini pagati: {list.data.total}</p>
          {list.data.orders.length === 0 && (
            <EmptyState title="Ancora nessun ordine">
              Qui compariranno gli ordini pagati di questo evento.
            </EmptyState>
          )}
          <div className="refund-orders">
            {list.data.orders.map((order) => (
              <article className="refund-order" key={order.id} aria-label={`Ordine ${order.id}`}>
                <h3>Ordine {order.id}</h3>
                <p>Cliente: {customerLabel(order.customer)}</p>
                <p>
                  {formatMoney(order.totalMinor, order.currency)} · posti: {order.items.length}
                </p>
                <p className="muted">
                  Creato il {formatLocalDateTime(order.createdAt)} · rimborsabile fino al{' '}
                  {formatLocalDateTime(order.refundDeadline)}
                </p>
                <Badge>{order.refund ? states[order.refund.state] : 'Ordine confermato'}</Badge>
                {order.refund && (
                  <>
                    <p>Motivo: {order.refund.reason}</p>
                    {order.refund.state === 'REJECTED' && <p>{rejection(order.refund.code)}</p>}
                    {order.refund.state === 'REQUIRES_REVIEW' && (
                      <p>
                        I biglietti restano bloccati. Comunica il numero dell’operazione
                        all’assistenza.
                      </p>
                    )}
                    <small className="muted">Operazione {order.refund.id}</small>
                  </>
                )}
                {order.canRequestRefund && (
                  <p>
                    <Button variant="danger" onClick={() => setSelected(order)}>
                      Rimborsa
                    </Button>
                  </p>
                )}
                {!order.refund && !order.canRequestRefund && (
                  <p>Il termine per il rimborso è scaduto.</p>
                )}
              </article>
            ))}
          </div>
          <div className="pagination">
            <Button
              variant="secondary"
              disabled={page <= 1 || list.isFetching}
              onClick={() => setPage(page - 1)}
            >
              Ordini precedenti
            </Button>
            <span>
              Pagina {page} di {Math.max(1, list.data.pages)}
            </span>
            <Button
              variant="secondary"
              disabled={page >= list.data.pages || list.isFetching}
              onClick={() => setPage(page + 1)}
            >
              Ordini successivi
            </Button>
          </div>
        </>
      )}
      {selected && (
        <RefundDialog
          organizationId={organizationId}
          order={selected}
          close={() => setSelected(null)}
        />
      )}
    </div>
  );
}
