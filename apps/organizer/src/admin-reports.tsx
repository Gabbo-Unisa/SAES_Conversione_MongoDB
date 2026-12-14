import { useState, type FormEvent, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, EmptyState, Field, Loading, Select } from '@eventflow/ui';
import { formatMoney } from '@eventflow/ui/format';
import type { paths } from '@eventflow/api-client';
import { api, unwrap } from './api';
import { ErrorMessage } from './feedback';
import { formatAsOf, formatShare } from './report-format';
import { eventStates } from './staff-area';

type PlatformFilters = NonNullable<
  paths['/api/v1/admin/reports/platform']['get']['parameters']['query']
>;
type SalesFilters = NonNullable<paths['/api/v1/admin/reports/sales']['get']['parameters']['query']>;

const POLL_INTERVAL_MS = 30_000;
const STATES = ['PUBBLICATO', 'IN_CORSO', 'CONCLUSO'] as const;

/** Solo i campi compilati: uno lasciato vuoto non è un filtro. */
function filled(data: FormData, names: string[]) {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = data.get(name);
      return typeof value === 'string' && value ? [[name, value]] : [];
    }),
  );
}

function useOrganizers() {
  return useQuery({
    queryKey: ['admin-organizers', ''],
    queryFn: async () => unwrap(await api.client.GET('/api/v1/admin/organizers', {})),
  });
}

/** Il modulo dei filtri comune ai due cruscotti: organizzatore, periodo e campi propri. */
function ReportFilters({
  label,
  period,
  onApply,
  children,
}: {
  label: string;
  period: string;
  onApply: (data: FormData) => void;
  children?: ReactNode;
}) {
  const organizers = useOrganizers();
  return (
    <>
      <form
        className="admin-filters"
        aria-label={label}
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onApply(new FormData(event.currentTarget));
        }}
        onReset={() => onApply(new FormData())}
      >
        <Select label="Organizzatore" name="organizerId" defaultValue="">
          <option value="">Tutti</option>
          {organizers.data?.organizers.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        {children}
        <Field label={`${period} dal`} name="from" type="date" />
        <Field label={`${period} al`} name="to" type="date" />
        <div className="row-actions">
          <Button type="submit">Applica i filtri</Button>
          <Button type="reset" variant="secondary">
            Azzera
          </Button>
        </div>
      </form>
      <ErrorMessage error={organizers.error} />
    </>
  );
}

function Metrics({ values }: { values: [string, string | number][] }) {
  return (
    <dl className="sales-metrics">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Table({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: string[];
  rows: { id: string; cells: (string | number)[] }[];
}) {
  return (
    <div className="sales-table-scroll" tabIndex={0} role="region" aria-label={caption}>
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, cells }) => (
            <tr key={id}>
              {cells.map((cell, index) =>
                index === 0 ? (
                  <th key={head[index]} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={head[index]}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** UC-REP-03: eventi per stato, biglietti venduti e ingressi, totali e per organizzatore. */
export function AdminPlatformReport() {
  const [filters, setFilters] = useState<PlatformFilters>({});
  const report = useQuery({
    queryKey: ['admin-report-platform', filters],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/admin/reports/platform', {
          params: { query: filters },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: POLL_INTERVAL_MS,
  });
  const data = report.data;
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Cruscotto della piattaforma</h2>
          <p className="muted">
            Il periodo riguarda la data di inizio dell’evento. Le bozze non si contano.
          </p>
        </div>
      </div>
      <ReportFilters
        label="Filtri del cruscotto"
        period="Eventi"
        onApply={(form) => {
          const states = STATES.filter((state) => form.getAll('state').includes(state));
          setFilters({
            ...filled(form, ['organizerId', 'from', 'to']),
            ...(states.length ? { state: states } : {}),
          });
        }}
      >
        <fieldset className="state-filter">
          <legend>Stato (nessuno = tutti)</legend>
          {STATES.map((state) => (
            <label key={state}>
              <input type="checkbox" name="state" value={state} />
              {eventStates[state]}
            </label>
          ))}
        </fieldset>
      </ReportFilters>
      <ErrorMessage error={report.error} />
      {report.isPending && <Loading />}
      {data && !report.error && (
        <>
          <p className="muted">Dati aggiornati al {formatAsOf(data.asOf)}.</p>
          <Metrics
            values={[
              ['Eventi', data.totals.events],
              ['Pubblicati', data.totals.eventsByState.PUBBLICATO],
              ['In corso', data.totals.eventsByState.IN_CORSO],
              ['Conclusi', data.totals.eventsByState.CONCLUSO],
              ['Biglietti venduti', data.totals.tickets],
              ['Ingressi registrati', data.totals.entries],
            ]}
          />
          {data.totals.events === 0 ? (
            <EmptyState title="Nessun evento">
              Nessun evento soddisfa i filtri impostati: cambiali o azzerali.
            </EmptyState>
          ) : (
            <Table
              caption="Suddivisione per organizzatore"
              head={[
                'Organizzatore',
                'Eventi',
                'Pubblicati',
                'In corso',
                'Conclusi',
                'Biglietti venduti',
                'Ingressi',
              ]}
              rows={data.organizers.map((row) => ({
                id: row.id,
                cells: [
                  row.name,
                  row.events,
                  row.eventsByState.PUBBLICATO,
                  row.eventsByState.IN_CORSO,
                  row.eventsByState.CONCLUSO,
                  row.tickets,
                  row.entries,
                ],
              }))}
            />
          )}
          {data.events && data.events.length > 0 && (
            <Table
              caption="Dettaglio per evento"
              head={['Evento', 'Stato', 'Biglietti venduti', 'Ingressi']}
              rows={data.events.map((row) => ({
                id: row.id,
                cells: [row.title, eventStates[row.state], row.tickets, row.entries],
              }))}
            />
          )}
        </>
      )}
    </>
  );
}

/** UC-REP-04: vendite lorde e ricavi da commissione, complessivi e per organizzatore. */
export function AdminSales() {
  const [filters, setFilters] = useState<SalesFilters>({});
  const report = useQuery({
    queryKey: ['admin-report-sales', filters],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/admin/reports/sales', {
          params: { query: filters },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: POLL_INTERVAL_MS,
  });
  const data = report.data;
  const money = (minor: number) => formatMoney(minor, data?.currency ?? 'EUR');
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>Vendite e commissioni</h2>
          <p className="muted">
            Contano solo gli ordini completati. Il periodo riguarda il giorno del pagamento (UTC).
          </p>
        </div>
      </div>
      <ReportFilters
        label="Filtri delle vendite"
        period="Acquisti"
        onApply={(form) => setFilters(filled(form, ['organizerId', 'from', 'to']))}
      />
      <ErrorMessage error={report.error} />
      {report.isPending && <Loading />}
      {data && !report.error && (
        <>
          <p className="muted">Dati aggiornati al {formatAsOf(data.asOf)}.</p>
          <Metrics
            values={[
              ['Ordini completati', data.totals.orders],
              ['Biglietti venduti', data.totals.tickets],
              ['Vendite lorde', money(data.totals.revenueMinor)],
              ['Commissioni della piattaforma', money(data.totals.commissionMinor)],
            ]}
          />
          {data.totals.orders === 0 && (
            <p className="notice">Non risultano ordini completati per i filtri impostati.</p>
          )}
          {data.organizers.length > 0 && (
            <Table
              caption="Suddivisione per organizzatore"
              head={['Organizzatore', 'Ordini', 'Vendite lorde', 'Commissioni']}
              rows={data.organizers.map((row) => ({
                id: row.id,
                cells: [row.name, row.orders, money(row.revenueMinor), money(row.commissionMinor)],
              }))}
            />
          )}
          {data.events && data.events.length > 0 && (
            <Table
              caption="Dettaglio per evento"
              head={['Evento', 'Vendite lorde', 'Commissioni', 'Quota']}
              rows={data.events.map((row) => ({
                id: row.id,
                cells: [
                  row.title,
                  money(row.revenueMinor),
                  money(row.commissionMinor),
                  formatShare(row.share),
                ],
              }))}
            />
          )}
        </>
      )}
    </>
  );
}

/** UC-ADM-04, flusso 6a: i dati di vendita dell'evento aperto, chiesti dall'amministratore. */
export function EventSales({ id }: { id: string }) {
  const [asked, setAsked] = useState(false);
  const report = useQuery({
    queryKey: ['admin-report-event', id],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/admin/reports/events/{id}', { params: { path: { id } } }),
      ),
    enabled: asked,
  });
  if (!asked)
    return (
      <div className="dialog-actions">
        <Button variant="secondary" onClick={() => setAsked(true)}>
          Dati di vendita
        </Button>
      </div>
    );
  if (report.isPending) return <Loading />;
  if (!report.data) return <ErrorMessage error={report.error} />;
  const { data } = report;
  return (
    <>
      <h4>Dati di vendita</h4>
      <dl className="event-facts">
        <dt>Biglietti venduti</dt>
        <dd>{data.tickets}</dd>
        <dt>Ingressi registrati</dt>
        <dd>{data.entries}</dd>
        <dt>Vendite lorde</dt>
        <dd>{formatMoney(data.revenueMinor, data.currency)}</dd>
        <dt>Commissioni</dt>
        <dd>{formatMoney(data.commissionMinor, data.currency)}</dd>
      </dl>
    </>
  );
}
