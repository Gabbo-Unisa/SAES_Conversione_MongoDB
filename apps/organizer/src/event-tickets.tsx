import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { seatLabel } from '@eventflow/event-contracts';
import { Button, EmptyState, Loading, Select } from '@eventflow/ui';
import { formatLocalDateTime } from '@eventflow/ui/format';
import { api, unwrap } from './api';
import { ErrorMessage } from './feedback';

const statuses = { EMESSO: 'Emesso', UTILIZZATO: 'Utilizzato' } as const;
type Status = keyof typeof statuses;

/**
 * UC-REP-01: i biglietti emessi di un evento (flusso 1a), filtrati per stato e categoria, oppure
 * quelli di un solo ordine. Il codice completo non arriva mai qui: solo gli ultimi caratteri.
 */
export function EventTickets({
  organizerId,
  eventId,
  orderId,
}: {
  organizerId: string;
  eventId: string;
  orderId?: string;
}) {
  const [status, setStatus] = useState<Status | ''>('');
  const [categoryName, setCategoryName] = useState('');
  const [page, setPage] = useState(1);
  const query = {
    page,
    ...(orderId ? { orderId } : {}),
    ...(status ? { status } : {}),
    ...(categoryName ? { categoryName } : {}),
  };
  const list = useQuery({
    queryKey: ['event-tickets', organizerId, eventId, query],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{organizerId}/events/{eventId}/tickets', {
          params: { path: { organizerId, eventId }, query },
        }),
      ),
    // Cambiando filtro o pagina i filtri restano al loro posto.
    placeholderData: (previous) => previous,
  });
  const filtered = !!(status || categoryName);
  return (
    <div>
      {!orderId && (
        <div className="order-search">
          <Select
            label="Stato"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as Status | '');
              setPage(1);
            }}
          >
            <option value="">Tutti</option>
            {Object.entries(statuses).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            label="Categoria di biglietto"
            value={categoryName}
            onChange={(event) => {
              setCategoryName(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Tutte</option>
            {list.data?.categories.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            disabled={list.isFetching}
            onClick={() => void list.refetch()}
          >
            Aggiorna i biglietti
          </Button>
        </div>
      )}
      <ErrorMessage error={list.error} />
      {list.isPending && <Loading />}
      {!list.isError && list.data && (
        <>
          {!orderId && (
            <p>
              {filtered ? 'Biglietti trovati' : 'Biglietti emessi'}: {list.data.total}
            </p>
          )}
          {list.data.tickets.length === 0 ? (
            <EmptyState title={filtered ? 'Nessun risultato' : 'Nessun biglietto emesso'}>
              {filtered
                ? 'Nessun biglietto corrisponde ai filtri scelti.'
                : 'I biglietti compariranno dopo i primi acquisti.'}
            </EmptyState>
          ) : (
            <div className="admin-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">Codice</th>
                    <th scope="col">Posto</th>
                    <th scope="col">Categoria</th>
                    <th scope="col">Stato</th>
                    {!orderId && <th scope="col">Ordine</th>}
                  </tr>
                </thead>
                <tbody>
                  {list.data.tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>…{ticket.codeEnding}</td>
                      <td>{seatLabel(ticket)}</td>
                      <td>{ticket.categoryName}</td>
                      <td>
                        {statuses[ticket.status]}
                        {ticket.usedAt && (
                          <div className="muted">
                            Ingresso: {formatLocalDateTime(ticket.usedAt)}
                          </div>
                        )}
                      </td>
                      {!orderId && <td>{ticket.orderId}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list.data.pages > 1 && (
            <div className="pagination">
              <Button
                variant="secondary"
                disabled={page <= 1 || list.isFetching}
                onClick={() => setPage(page - 1)}
              >
                Biglietti precedenti
              </Button>
              <span>
                Pagina {page} di {list.data.pages}
              </span>
              <Button
                variant="secondary"
                disabled={page >= list.data.pages || list.isFetching}
                onClick={() => setPage(page + 1)}
              >
                Biglietti successivi
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
