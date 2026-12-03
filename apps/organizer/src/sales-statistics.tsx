import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState, Loading } from '@eventflow/ui';
import { DISPLAY_LOCALE, formatMoney } from '@eventflow/ui/format';
import { api, unwrap, type Schemas } from './api';
import { eventListOptions } from './event-queries';
import { ErrorMessage } from './feedback';

const SALES_REPORT_POLL_INTERVAL_MS = 30_000;

const utcReportTimestamp = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'UTC',
});
type Report = Schemas['SalesStatistics'];

function SalesChart({ series, currency }: Pick<Report, 'series' | 'currency'>) {
  const maximum = Math.max(...series.map((day) => day.revenueMinor));
  return (
    <figure className="sales-chart">
      <figcaption>Vendite confermate per giorno, UTC</figcaption>
      {maximum === 0 ? (
        <p>Nessuna vendita confermata in questo periodo.</p>
      ) : (
        <svg
          viewBox="0 0 600 150"
          role="img"
          aria-label="Importo delle vendite confermate per giorno"
        >
          {series.map((day, index) => {
            const height = (130 * day.revenueMinor) / maximum;
            return (
              <rect
                key={day.date}
                x={(index * 600) / series.length}
                y={140 - height}
                width={Math.max(1, 600 / series.length - 1)}
                height={height}
                fill="currentColor"
              >
                <title>
                  {day.date} · {formatMoney(day.revenueMinor, currency)} · ordini:{' '}
                  {day.confirmedOrders}
                </title>
              </rect>
            );
          })}
        </svg>
      )}
      <details>
        <summary>Dati del grafico</summary>
        <div className="sales-table-scroll">
          <table>
            <caption>Vendite confermate per giorno</caption>
            <thead>
              <tr>
                <th scope="col">Data UTC</th>
                <th scope="col">Ordini</th>
                <th scope="col">Importo</th>
              </tr>
            </thead>
            <tbody>
              {series.map((day) => (
                <tr key={day.date}>
                  <th scope="row">{day.date}</th>
                  <td>{day.confirmedOrders}</td>
                  <td>{formatMoney(day.revenueMinor, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export function SalesStatistics({ id }: { id: string }) {
  const [draft, setDraft] = useState({ from: '', to: '', eventId: '' });
  const [filters, setFilters] = useState({ ...draft, page: 1 });
  const events = useQuery(eventListOptions(id));
  const report = useQuery({
    queryKey: ['sales-statistics', id, filters],
    refetchInterval: SALES_REPORT_POLL_INTERVAL_MS,
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/statistics', {
          params: {
            path: { id },
            query: {
              ...(filters.from ? { from: filters.from } : {}),
              ...(filters.to ? { to: filters.to } : {}),
              ...(filters.eventId ? { eventId: filters.eventId } : {}),
              page: filters.page,
            },
          },
        }),
      ),
  });
  const data = report.data;
  const cards = data
    ? [
        ['Ordini confermati', data.totals.confirmedOrders],
        ['Posti venduti validi', data.totals.soldSeats],
        ['Posti in prenotazioni attive', data.totals.heldSeats],
        ['Posti disponibili', data.totals.availableSeats],
        ['Vendite confermate', formatMoney(data.totals.revenueMinor, data.currency)],
        ['Pagamenti ricevuti', formatMoney(data.totals.paidMinor, data.currency)],
        ['Rimborsi completati', formatMoney(data.totals.refundedMinor, data.currency)],
        ['Pagamenti al netto dei rimborsi', formatMoney(data.totals.netMinor, data.currency)],
      ]
    : [];
  return (
    <section aria-labelledby="sales-heading" aria-busy={report.isFetching}>
      <div className="section-heading sales-heading">
        <h2 id="sales-heading">Statistiche di vendita</h2>
        <Button
          variant="secondary"
          disabled={report.isFetching}
          onClick={() => void report.refetch()}
        >
          Aggiorna le statistiche
        </Button>
      </div>
      <form
        className="sales-filters"
        aria-label="Filtri delle statistiche"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ ...draft, page: 1 });
        }}
      >
        <label>
          Evento
          <select
            aria-label="Evento"
            value={draft.eventId}
            onChange={(event) => setDraft({ ...draft, eventId: event.target.value })}
          >
            <option value="">Tutti gli eventi</option>
            {events.data?.events
              .filter((event) => event.publication?.state === 'PUBLISHED')
              .map((event) => (
                <option key={event.id} value={event.id}>
                  {event.title}
                </option>
              ))}
          </select>
        </label>
        <label>
          Dal giorno, UTC
          <input
            type="date"
            value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })}
          />
        </label>
        <label>
          Al giorno, UTC
          <input
            type="date"
            value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
          />
        </label>
        <Button type="submit" disabled={report.isFetching}>
          Applica i filtri
        </Button>
      </form>
      <p className="muted">
        Periodo massimo di 366 giorni. Senza date vengono mostrati gli ultimi 30 giorni (UTC).
      </p>
      <ErrorMessage error={report.error ?? events.error} />
      {report.isPending ? (
        <Loading />
      ) : (
        data &&
        !report.error && (
          <>
            <p>
              Periodo {data.from} — {data.to}, UTC.
            </p>
            <p className="muted">
              Gli importi contano dalla data di conferma, di pagamento e di fine rimborso. La
              situazione dei posti copre tutto il periodo e si aggiorna man mano che arrivano gli
              eventi.
            </p>
            <p className="muted">
              Eventi elaborati fino a{' '}
              {data.lastUpdatedAt
                ? utcReportTimestamp.format(new Date(data.lastUpdatedAt)) + ' UTC'
                : '— in attesa dei dati'}
              . Report generato il {utcReportTimestamp.format(new Date(data.asOf))} UTC.
            </p>
            <dl className="sales-metrics">
              {cards.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <SalesChart series={data.series} currency={data.currency} />
            {data.total === 0 ? (
              <EmptyState title="Ancora nessun evento pubblicato">
                Le statistiche compariranno dopo la pubblicazione di un evento.
              </EmptyState>
            ) : (
              <div
                className="sales-table-scroll"
                tabIndex={0}
                role="region"
                aria-label="Tabella delle statistiche degli eventi"
              >
                <table>
                  <caption>Statistiche degli eventi</caption>
                  <thead>
                    <tr>
                      <th scope="col">Evento</th>
                      <th scope="col">Posti venduti</th>
                      <th scope="col">In prenotazione</th>
                      <th scope="col">Disponibili</th>
                      <th scope="col">Ordini nel periodo</th>
                      <th scope="col">Vendite</th>
                      <th scope="col">Pagamenti</th>
                      <th scope="col">Rimborsi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.events.map((event) => (
                      <tr key={event.id}>
                        <th scope="row">{event.title}</th>
                        <td>{event.soldSeats}</td>
                        <td>{event.heldSeats}</td>
                        <td>{event.availableSeats}</td>
                        <td>{event.confirmedOrders}</td>
                        <td>{formatMoney(event.revenueMinor, data.currency)}</td>
                        <td>{formatMoney(event.paidMinor, data.currency)}</td>
                        <td>{formatMoney(event.refundedMinor, data.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data.pages > 1 && (
              <nav className="section-heading" aria-label="Pagine delle statistiche">
                <Button
                  variant="secondary"
                  disabled={data.page === 1 || report.isFetching}
                  onClick={() => setFilters({ ...filters, page: data.page - 1 })}
                >
                  Precedente
                </Button>
                <span>
                  Pagina {data.page} di {data.pages}
                </span>
                <Button
                  variant="secondary"
                  disabled={data.page >= data.pages || report.isFetching}
                  onClick={() => setFilters({ ...filters, page: data.page + 1 })}
                >
                  Successiva
                </Button>
              </nav>
            )}
          </>
        )
      )}
    </section>
  );
}
