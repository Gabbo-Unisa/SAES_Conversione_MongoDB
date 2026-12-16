import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Field, Loading, Select } from '@eventflow/ui';
import { api, newId, queryClient, unwrap, type Schemas } from './api';
import { categoryCountsOptions, eventDetailOptions, invalidateEventList } from './event-queries';
import { ErrorMessage } from './feedback';
import {
  EventSchedule,
  LocalDateField,
  dateLabels,
  type DateField,
  type LocalDate,
  type Schedule,
} from './event-schedule';
import { placeText } from './event-summary';
import { localTimeToUtc, parsePrice, utcToLocal } from './event-time';
import { SaleChangeNote, settleSaleChange } from './sale-change';
import { SeatGrid } from './seat-grid';
import { theaterCategories, theaterLayout } from './venue/theater';
import { formatInZone } from './zone-time';

const dateFields = Object.keys(dateLabels) as DateField[];
type Configuration = Schemas['EventConfiguration'];
/** I dati già scritti: la configurazione completa oppure la bozza incompleta (UC-EVT-01, 3a). */
type Source = Schemas['PartialEventConfiguration'];
const DEFAULT_ZONE = 'Europe/Rome';
/** Una categoria nel modulo. Senza un periodo proprio si vende per tutto quello dell'evento. */
type Category = {
  id: string;
  name: string;
  price: string;
  /** Biglietti senza posto numerato; vuoto se la categoria ha i suoi posti sulla mappa. */
  quantity: string;
  description: string;
  opens: LocalDate;
  closes: LocalDate;
};
/** La quantità scritta nel modulo: un numero intero da 1 a 50.000. */
function parseQuantity(name: string, text: string) {
  const value = Number(text.trim());
  if (!Number.isInteger(value) || value < 1 || value > 50_000)
    throw new Error(`«${name}»: la quantità è un numero intero da 1 a 50.000.`);
  return value;
}

const NO_DATE: LocalDate = { value: '', offset: '' };
const noPeriod = { description: '', quantity: '', opens: NO_DATE, closes: NO_DATE };

function initialCategories(config: Source | null): Category[] {
  if (!config?.categories?.length)
    return theaterCategories.map((category) => ({ ...category, ...noPeriod }));
  const zone = config.timeZone ?? DEFAULT_ZONE;
  const local = (instant?: string) => (instant ? utcToLocal(instant, zone) : NO_DATE);
  return config.categories.map((category) => ({
    id: category.id,
    name: category.name,
    price: (category.priceMinor / 100).toFixed(2),
    quantity: category.quantity ? String(category.quantity) : '',
    description: category.description ?? '',
    opens: local(category.salesStartsAt),
    closes: local(category.salesEndsAt),
  }));
}

/** UC-EVT-02, passo 3a: data, ora e luogo prima e dopo, da confermare se l'evento è in vendita. */
function importantChanges(before: Configuration, after: Configuration) {
  const rows = [
    ['Luogo', placeText(before), placeText(after)],
    ...(['startsAt', 'endsAt'] as const).map((field) => [
      dateLabels[field],
      formatInZone(before[field], before.timeZone),
      formatInZone(after[field], after.timeZone),
    ]),
    ['Fuso orario', before.timeZone, after.timeZone],
  ] as [label: string, before: string, after: string][];
  return rows.filter(([, old, next]) => old !== next);
}

/** La categoria si sta vendendo in questo momento? (Solo allora ha senso chiuderne le vendite.) */
function isSelling(config: Configuration | null, id: string) {
  const category = config?.categories.find((item) => item.id === id);
  if (!config || !category) return false;
  const now = Date.now();
  return (
    Date.parse(category.salesStartsAt ?? config.salesStartsAt) <= now &&
    now < Date.parse(category.salesEndsAt ?? config.salesEndsAt)
  );
}
function initialSchedule(config: Source | null): Schedule {
  return Object.fromEntries(
    dateFields.map((field) => {
      const value = config?.[field];
      return [field, value ? utcToLocal(value, config.timeZone ?? DEFAULT_ZONE) : NO_DATE];
    }),
  ) as Schedule;
}

/** Il modulo è lungo: quello che compare in fondo si porta in vista da solo. */
const scrollHere = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'nearest' });

type Props = { id: string; onSaved: () => void };

/** Luogo, date, categorie di biglietto e posti di un evento (UC-EVT-01, UC-EVT-02, UC-EVT-03). */
export function EventConfiguration({ id, eventId, onSaved }: Props & { eventId: string }) {
  const event = useQuery(eventDetailOptions(id, eventId));
  if (event.isPending) return <Loading />;
  if (!event.data)
    return (
      <>
        <ErrorMessage error={event.error} />
        <Button onClick={() => void event.refetch()}>Riprova</Button>
      </>
    );
  return <ConfigurationForm id={id} event={event.data} onSaved={onSaved} />;
}

function ConfigurationForm({
  id,
  event,
  onSaved,
}: Props & { event: Schemas['OrganizerEventDetail'] }) {
  const initial = event.configuration;
  // Senza la configurazione completa il modulo riparte dalla bozza incompleta, se c'è.
  const source: Source | null = initial ?? event.draftConfiguration;
  const live = event.publication?.state === 'PUBLISHED';
  const started = event.state === 'IN_CORSO';
  // Dopo un rifiuto l'evento sul server ha una revisione nuova: i campi compilati restano qui.
  const [saved, setSaved] = useState(event);
  const [confirming, setConfirming] = useState<Configuration | null>(null);
  /** Categoria che non si può eliminare perché ha biglietti riservati o venduti. */
  const [inUse, setInUse] = useState('');
  /** Categorie di cui si è appena chiesto di chiudere le vendite. */
  const [closed, setClosed] = useState<string[]>([]);
  const counts = useQuery({ ...categoryCountsOptions(id, event.id), enabled: live });
  const countsOf = (categoryId: string) =>
    counts.data?.categories.find((category) => category.id === categoryId);
  const venues = useQuery({
    queryKey: ['venues', id],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/venues', { params: { path: { id } } }),
      ),
  });
  const [venueName, setVenueName] = useState(source?.venueName ?? '');
  const [city, setCity] = useState(source?.city ?? '');
  const [address, setAddress] = useState(source?.address ?? '');
  const [timeZone, setTimeZone] = useState(source?.timeZone ?? DEFAULT_ZONE);
  const [schedule, setSchedule] = useState(() => initialSchedule(source));
  const [categories, setCategories] = useState(() => initialCategories(source));
  const changeCategory = (categoryId: string, fields: Partial<Category>) =>
    setCategories((current) =>
      current.map((item) => (item.id === categoryId ? { ...item, ...fields } : item)),
    );
  // Un evento nuovo parte dalla sala ad anfiteatro (palco curvo e tre settori curvi), con le
  // categorie Premium, Standard, Economica e Accessibile. L'organizzatore può cambiare tutto.
  // Senza mappa i biglietti si contano: ogni categoria ha la sua quantità (UC-EVT-03, passo 3).
  const [layout, setLayout] = useState<Configuration['layout']>(() => {
    if (initial) return initial.layout;
    // Una bozza con le sue categorie: i posti della sala partono dalla prima con i posti sulla mappa.
    const own = initialCategories(source).filter((category) => !category.quantity.trim());
    return event.draftConfiguration?.categories?.length
      ? own.length
        ? theaterLayout(own[0]?.id, new Set(own.map(({ id }) => id)))
        : undefined
      : theaterLayout();
  });
  /** Le categorie con i posti sulla mappa: quelle senza quantità. */
  const numbered = categories.filter((category) => !category.quantity.trim());
  function toggleMap(on: boolean) {
    setLayout(
      on ? theaterLayout(numbered[0]?.id, new Set(numbered.map(({ id }) => id))) : undefined,
    );
  }
  const [validation, setValidation] = useState('');
  const [venueNote, setVenueNote] = useState('');
  const save = useMutation({
    mutationFn: async (configuration: Configuration) =>
      settleSaleChange(
        id,
        saved.saleChange?.version ?? 0,
        unwrap(
          await api.client.PUT('/api/v1/organizations/{id}/events/{eventId}/configuration', {
            params: { path: { id, eventId: event.id } },
            body: { revision: saved.revision, configuration },
          }),
        ),
      ),
    onSuccess: async (result) => {
      setSaved(result.event);
      await invalidateEventList(id);
      if (!result.change || result.change.state === 'APPLIED') onSaved();
      else void queryClient.invalidateQueries({ queryKey: ['ticket-categories', id, event.id] });
    },
    onSettled: () => setConfirming(null),
  });
  const instant = (label: string, date: LocalDate) => {
    try {
      return localTimeToUtc(date.value, timeZone, date.offset);
    } catch (error) {
      throw new Error(
        `${label}: ${error instanceof Error ? error.message : 'Controlla la data.'}`,
        { cause: error },
      );
    }
  };
  // UC-EVT-01, flusso 3a: si salva quello che c'è, senza pretendere i campi vuoti.
  const saveDraft = useMutation({
    mutationFn: async (draft: Source) =>
      unwrap(
        await api.client.PUT('/api/v1/organizations/{id}/events/{eventId}/draft-configuration', {
          params: { path: { id, eventId: event.id } },
          body: { revision: saved.revision, configuration: draft },
        }),
      ),
    onSuccess: async (result) => {
      setSaved(result);
      await invalidateEventList(id);
    },
  });
  function submitDraft() {
    setValidation('');
    save.reset();
    saveDraft.reset();
    try {
      const dates = Object.fromEntries(
        dateFields.flatMap((field) =>
          schedule[field].value ? [[field, instant(dateLabels[field], schedule[field])]] : [],
        ),
      ) as Partial<Record<DateField, string>>;
      const named = categories.filter((category) => category.name.trim());
      saveDraft.mutate({
        ...(venueName.trim() ? { venueName } : {}),
        ...(city.trim() ? { city } : {}),
        ...(address.trim() ? { address } : {}),
        timeZone,
        ...dates,
        currency: 'EUR',
        ...(named.length
          ? {
              categories: named.map((category) => ({
                id: category.id,
                name: category.name,
                priceMinor: parsePrice(category.price),
                ...(category.quantity.trim()
                  ? { quantity: parseQuantity(category.name, category.quantity) }
                  : {}),
                ...(category.description.trim()
                  ? { description: category.description.trim() }
                  : {}),
                ...(category.opens.value
                  ? { salesStartsAt: instant(`Apertura di «${category.name}»`, category.opens) }
                  : {}),
                ...(category.closes.value
                  ? { salesEndsAt: instant(`Chiusura di «${category.name}»`, category.closes) }
                  : {}),
              })),
            }
          : {}),
      });
    } catch (error) {
      setValidation(error instanceof Error ? error.message : 'Controlla i campi compilati.');
    }
  }
  function submit(formEvent: FormEvent) {
    formEvent.preventDefault();
    setValidation('');
    save.reset();
    saveDraft.reset();
    try {
      const dates = Object.fromEntries(
        dateFields.map((field) => [field, instant(dateLabels[field], schedule[field])]),
      ) as Record<DateField, string>;
      const configuration: Configuration = {
        venueName,
        city,
        address,
        timeZone,
        ...dates,
        currency: 'EUR',
        ...(layout ? { layout } : {}),
        categories: categories.map((category) => ({
          id: category.id,
          name: category.name,
          priceMinor: parsePrice(category.price),
          ...(category.quantity.trim()
            ? { quantity: parseQuantity(category.name, category.quantity) }
            : {}),
          ...(category.description.trim() ? { description: category.description.trim() } : {}),
          ...(category.opens.value
            ? { salesStartsAt: instant(`Apertura di «${category.name}»`, category.opens) }
            : {}),
          ...(category.closes.value
            ? { salesEndsAt: instant(`Chiusura di «${category.name}»`, category.closes) }
            : {}),
        })),
      };
      if (live && initial && importantChanges(initial, configuration).length)
        setConfirming(configuration);
      else save.mutate(configuration);
    } catch (error) {
      setValidation(error instanceof Error ? error.message : 'Controlla i campi compilati.');
    }
  }
  function changeTimeZone(zone: string) {
    setTimeZone(zone);
    setSchedule(
      Object.fromEntries(
        dateFields.map((field) => [field, { ...schedule[field], offset: '' }]),
      ) as Schedule,
    );
    setCategories((current) =>
      current.map((item) => ({
        ...item,
        opens: { ...item.opens, offset: '' },
        closes: { ...item.closes, offset: '' },
      })),
    );
  }
  /** UC-EVT-01, flusso 3b: un luogo già usato precompila i campi, che restano modificabili. */
  async function applyVenue(index: string) {
    const venue = venues.data?.venues[Number(index)];
    setVenueNote('');
    if (!index || !venue) return;
    setVenueName(venue.name);
    setCity(venue.city);
    setAddress(venue.address);
    if (venue.timeZone !== timeZone) changeTimeZone(venue.timeZone);
    // La mappa dei posti del luogo si copia dall'ultimo evento fatto lì (UC-EVT-01 3b, UC-EVT-05 3a).
    // Con l'evento in vendita i posti non si cambiano da qui.
    const target = numbered[0];
    if (live || !target) return;
    try {
      const copied = unwrap(
        await api.client.GET('/api/v1/organizations/{id}/events/{eventId}', {
          params: { path: { id, eventId: venue.sourceEventId } },
        }),
      ).configuration?.layout;
      if (!copied) return;
      const known = new Set(numbered.map((category) => category.id));
      const fit = (categoryId: string) => (known.has(categoryId) ? categoryId : target.id);
      const moved = [copied.defaultCategoryId, ...copied.overrides.map((seat) => seat.categoryId)];
      setLayout({
        ...copied,
        defaultCategoryId: fit(copied.defaultCategoryId),
        overrides: copied.overrides.map((seat) => ({ ...seat, categoryId: fit(seat.categoryId) })),
      });
      setVenueNote(
        `Ho copiato la mappa dei posti di «${venue.name}».` +
          (moved.some((categoryId) => !known.has(categoryId))
            ? ` I posti con una categoria che qui non c’è sono passati a «${target.name}»: controllali.`
            : ''),
      );
    } catch {
      setVenueNote('Non sono riuscito a copiare la mappa del luogo: puoi disegnarla qui sotto.');
    }
  }
  function removeCategory(id: string) {
    const count = countsOf(id);
    // UC-EVT-03, flusso 3b.
    if (count && count.sold + count.reserved > 0) return setInUse(id);
    const remaining = categories.filter((category) => category.id !== id);
    // I posti della categoria eliminata passano alla prima categoria rimasta con i posti sulla mappa.
    const replacement = (remaining.find((category) => !category.quantity.trim()) ?? remaining[0])
      ?.id;
    if (!replacement) return;
    setCategories(remaining);
    if (layout)
      setLayout({
        ...layout,
        defaultCategoryId: layout.defaultCategoryId === id ? replacement : layout.defaultCategoryId,
        overrides: layout.overrides.map((seat) =>
          seat.categoryId === id ? { ...seat, categoryId: replacement } : seat,
        ),
      });
  }
  /** Dopo un rifiuto: una categoria ricreata a mano sarebbe un'altra, i suoi posti no. */
  function restoreSale() {
    if (!initial) return;
    setCategories(initialCategories(initial));
    setLayout(initial.layout);
    setClosed([]);
    setInUse('');
    save.reset();
  }
  const busy = save.isPending || confirming !== null;
  const closeNow = (categoryId: string) => {
    changeCategory(categoryId, { closes: utcToLocal(new Date().toISOString(), timeZone) });
    setClosed([...closed, categoryId]);
    setInUse('');
  };
  return (
    <form className="configuration-form" onSubmit={submit}>
      {started && (
        <p className="notice">L’evento è in corso: luogo, inizio e fine non si possono cambiare.</p>
      )}
      <fieldset disabled={busy} className="configuration-fields">
        <fieldset className="configuration-section" disabled={started}>
          <legend>Luogo</legend>
          {!!venues.data?.venues.length && (
            <Select
              label="Usa un luogo già inserito"
              defaultValue=""
              onChange={(e) => void applyVenue(e.target.value)}
            >
              <option value="">Scegli per compilare i campi</option>
              {venues.data.venues.map((venue, index) => (
                <option key={index} value={index}>
                  {venue.name} · {venue.address}, {venue.city}
                </option>
              ))}
            </Select>
          )}
          {venueNote && (
            <p className="notice" role="status">
              {venueNote}
            </p>
          )}
          <div className="schedule-fields">
            <Field
              label="Nome del luogo"
              required
              minLength={2}
              maxLength={100}
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
            />
            <Field
              label="Città"
              required
              minLength={2}
              maxLength={100}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <Field
              label="Indirizzo"
              required
              minLength={5}
              maxLength={250}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
          <Field
            label="Fuso orario IANA"
            required
            value={timeZone}
            list="event-timezones"
            onChange={(e) => changeTimeZone(e.target.value)}
          />
          <datalist id="event-timezones">
            <option value="Europe/Rome" />
            <option value="Europe/London" />
            <option value="Europe/Berlin" />
            <option value="UTC" />
          </datalist>
        </fieldset>
        <fieldset className="configuration-section">
          <legend>Date e orari</legend>
          <p className="muted">
            Tutte le date sono nel fuso orario del luogo. La vendita termina al più tardi all’inizio
            dell’evento.
          </p>
          <EventSchedule
            zone={timeZone}
            schedule={schedule}
            locked={started}
            onChange={(field, date) => setSchedule({ ...schedule, [field]: date })}
          />
        </fieldset>
        <fieldset className="configuration-section">
          <legend>Categorie di biglietto · EUR</legend>
          {live && (
            <p className="muted">
              Un prezzo nuovo vale solo per le prenotazioni successive. Chi ha già prenotato paga
              quello che ha visto.
            </p>
          )}
          <ErrorMessage error={counts.error} />
          {categories.map((category, index) => (
            <div className="category-row" key={category.id}>
              <Field
                label={`Categoria ${index + 1}`}
                required
                maxLength={60}
                value={category.name}
                onChange={(e) => changeCategory(category.id, { name: e.target.value })}
              />
              <Field
                label={`Prezzo della categoria ${index + 1}, EUR`}
                required
                inputMode="decimal"
                value={category.price}
                onChange={(e) => changeCategory(category.id, { price: e.target.value })}
              />
              <Field
                label={`Quantità della categoria ${index + 1}`}
                inputMode="numeric"
                required={!layout}
                placeholder={layout ? 'vuota: posti sulla mappa' : 'biglietti'}
                value={category.quantity}
                onChange={(e) => changeCategory(category.id, { quantity: e.target.value })}
              />
              <Button
                variant="secondary"
                disabled={categories.length === 1}
                aria-label={`Elimina la categoria ${index + 1}`}
                onClick={() => removeCategory(category.id)}
              >
                Elimina
              </Button>
              <CategoryCounts counts={countsOf(category.id)} />
              {inUse === category.id && (
                <p className="notice category-more">
                  «{category.name}» ha biglietti riservati o venduti e non si può eliminare. Puoi
                  chiuderne le vendite: chi ha già il biglietto lo conserva.
                </p>
              )}
              {live && isSelling(initial, category.id) && (
                <div className="category-more">
                  {closed.includes(category.id) ? (
                    <p className="notice">Salva le impostazioni per chiudere le vendite.</p>
                  ) : (
                    <Button variant="secondary" onClick={() => closeNow(category.id)}>
                      Chiudi le vendite di questa categoria adesso
                    </Button>
                  )}
                </div>
              )}
              <CategoryDetails
                category={category}
                zone={timeZone}
                onChange={(fields) => changeCategory(category.id, fields)}
              />
            </div>
          ))}
          <p className="muted">
            Con la quantità i biglietti non hanno un posto: se ne vendono fino a quel numero. Senza
            quantità la categoria ha i suoi posti sulla mappa. Se elimini una categoria, i suoi
            posti passano alla prima categoria rimasta con i posti sulla mappa.
          </p>
          <Button
            variant="secondary"
            disabled={categories.length >= 20}
            onClick={() =>
              setCategories([
                ...categories,
                {
                  id: `category-${newId().slice(0, 8)}`,
                  name: `Categoria ${categories.length + 1}`,
                  price: '20.00',
                  ...noPeriod,
                },
              ])
            }
          >
            Aggiungi una categoria
          </Button>
        </fieldset>
        <fieldset className="configuration-section">
          <legend>Posti numerati</legend>
          <label className="check-row">
            <input
              type="checkbox"
              checked={!!layout}
              disabled={busy || (!layout && !numbered.length)}
              onChange={(e) => toggleMap(e.target.checked)}
            />{' '}
            Alcune categorie hanno i posti numerati sulla mappa
          </label>
          {!layout && (
            <p className="muted">
              {numbered.length
                ? 'Senza mappa ogni categoria ha la sua quantità e i biglietti non hanno un posto.'
                : 'Per aggiungere la mappa lascia vuota la quantità di almeno una categoria.'}
            </p>
          )}
        </fieldset>
        {layout && (
          <SeatGrid layout={layout} categories={numbered} onChange={setLayout} disabled={busy} />
        )}
        {validation && <Alert>{validation}</Alert>}
        {confirming === null && (
          <div className="row-actions">
            <Button type="submit" disabled={busy || saveDraft.isPending}>
              {save.isPending ? 'Salvataggio…' : 'Salva le impostazioni'}
            </Button>
            {!initial && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy || saveDraft.isPending}
                onClick={submitDraft}
              >
                {saveDraft.isPending ? 'Salvataggio…' : 'Salva la bozza incompleta'}
              </Button>
            )}
          </div>
        )}
      </fieldset>
      {confirming && initial && (
        <div ref={scrollHere} className="notice" role="group" aria-label="Conferma di data e luogo">
          <p>
            <strong>Controlla le modifiche più importanti.</strong> Chi sta comprando dovrà
            confermarle prima di pagare; chi ha già prenotato o comprato riceve un’email. I
            biglietti già emessi restano validi.
          </p>
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Dato</th>
                  <th scope="col">Prima</th>
                  <th scope="col">Dopo</th>
                </tr>
              </thead>
              <tbody>
                {importantChanges(initial, confirming).map(([label, before, after]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td>{before}</td>
                    <td>
                      <strong>{after}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row-actions">
            <Button disabled={save.isPending} onClick={() => save.mutate(confirming)}>
              {save.isPending ? 'Salvataggio…' : 'Conferma le modifiche'}
            </Button>
            <Button
              variant="secondary"
              disabled={save.isPending}
              onClick={() => setConfirming(null)}
            >
              Torna a modificare
            </Button>
          </div>
        </div>
      )}
      {save.error && (
        <div ref={scrollHere}>
          <ErrorMessage error={save.error} />
        </div>
      )}
      {saveDraft.error && (
        <div ref={scrollHere}>
          <ErrorMessage error={saveDraft.error} />
        </div>
      )}
      {saveDraft.isSuccess && (
        <p ref={scrollHere} className="notice" role="status">
          Bozza salvata. I campi mancanti si completano più tardi: per pubblicare servono tutti i
          dati, i biglietti e i posti.
        </p>
      )}
      {save.data && (
        <div ref={scrollHere}>
          <SaleChangeNote change={save.data.change} />
          {initial && save.data.change?.state === 'REFUSED' && (
            <Button variant="secondary" onClick={restoreSale}>
              Rimetti categorie e posti com’erano
            </Button>
          )}
        </div>
      )}
    </form>
  );
}

function CategoryCounts({
  counts,
}: {
  counts: Schemas['TicketCategoryCounts']['categories'][number] | undefined;
}) {
  if (!counts) return null;
  return (
    <p className="muted category-more">
      Biglietti in vendita: {counts.total} · venduti: {counts.sold} · riservati: {counts.reserved}
    </p>
  );
}

/** UC-EVT-03: i dati facoltativi di una categoria di biglietto. */
function CategoryDetails({
  category,
  zone,
  onChange,
}: {
  category: Category;
  zone: string;
  onChange: (fields: Partial<Category>) => void;
}) {
  const [open, setOpen] = useState(
    !!(category.description || category.opens.value || category.closes.value),
  );
  return (
    <details
      className="category-more"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Descrizione e periodo di vendita (facoltativi)</summary>
      <Field
        label="Descrizione"
        maxLength={300}
        value={category.description}
        onChange={(event) => onChange({ description: event.target.value })}
      />
      <p className="muted">
        Lascia vuote le date per vendere la categoria per tutto il periodo dell’evento.
      </p>
      <div className="schedule-fields">
        <LocalDateField
          label="Apertura delle vendite"
          date={category.opens}
          zone={zone}
          onChange={(opens) => onChange({ opens })}
        />
        <LocalDateField
          label="Chiusura delle vendite"
          date={category.closes}
          zone={zone}
          onChange={(closes) => onChange({ closes })}
        />
      </div>
    </details>
  );
}
