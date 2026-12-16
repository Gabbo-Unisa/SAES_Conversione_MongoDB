import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, EmptyState, Loading } from '@eventflow/ui';
import { DISPLAY_LOCALE, formatMoney } from '@eventflow/ui/format';
import { api, unwrap, type Schemas } from './api';
import { eventListOptions } from './event-queries';
import { ErrorMessage } from './feedback';
import { formatShare } from './report-format';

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
      <figcaption>Vendite per giorno, UTC</figcaption>
      {maximum === 0 ? (
        <p>Nessuna vendita in questo periodo.</p>
      ) : (
        <svg viewBox="0 0 600 150" role="img" aria-label="Importo delle vendite per giorno">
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
                  {day.date} · {formatMoney(day.revenueMinor, currency)} · ordini: {day.orders}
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
            <caption>Vendite per giorno</caption>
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
                  <td>{day.orders}</td>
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

export function SalesStatistics({ id, eventId = '' }: { id: string; eventId?: string }) {
  // UC-REP-02, flusso 1a: aperto dalla scheda di un evento, il filtro parte da quell’evento.
  const [draft, setDraft] = useState({ from: '', to: '', eventId });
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
        ['Ordini completati', data.totals.orders],
        ['Biglietti venduti nel periodo', data.totals.tickets],
        ['Vendite lorde', formatMoney(data.totals.revenueMinor, data.currency)],
        ['Commissioni della piattaforma', formatMoney(data.totals.commissionMinor, data.currency)],
        ['Ricavo netto', formatMoney(data.totals.netMinor, data.currency)],
        ['Posti venduti finora', data.totals.soldSeats],
        ['Posti non ancora venduti', data.totals.availableSeats],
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
              Contano solo gli ordini completati, nel giorno del pagamento. I biglietti venduti
              nella tabella seguono il periodo scelto. I posti venduti finora e quelli non ancora
              venduti sono invece la situazione di adesso e non dipendono dal periodo.
            </p>
            <p className="muted">
              Ultimo ordine registrato:{' '}
              {data.lastUpdatedAt
                ? utcReportTimestamp.format(new Date(data.lastUpdatedAt)) + ' UTC'
                : 'ancora nessuno'}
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
            {data.totals.orders === 0 && (
              <p className="notice">Non risultano ordini completati per i filtri impostati.</p>
            )}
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
                      <th scope="col">Biglietti venduti nel periodo</th>
                      <th scope="col">Posti non venduti ora</th>
                      <th scope="col">Ordini nel periodo</th>
                      <th scope="col">Vendite lorde</th>
                      <th scope="col">Commissioni</th>
                      <th scope="col">Ricavo netto</th>
                      <th scope="col">Quota delle vendite</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.events.map((event) => (
                      <tr key={event.id}>
                        <th scope="row">{event.title}</th>
                        <td>{event.tickets}</td>
                        <td>{event.availableSeats}</td>
                        <td>{event.orders}</td>
                        <td>{formatMoney(event.revenueMinor, data.currency)}</td>
                        <td>{formatMoney(event.commissionMinor, data.currency)}</td>
                        <td>{formatMoney(event.netMinor, data.currency)}</td>
                        <td>{formatShare(event.share)}</td>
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
