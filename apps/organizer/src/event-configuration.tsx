import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, Button, Field, Loading, Select } from '@eventflow/ui';
import { api, unwrap, type Schemas } from './api';
import { eventDetailOptions, invalidateEventList } from './event-queries';
import { ErrorMessage } from './feedback';
import { EventSchedule, dateLabels, type DateField, type Schedule } from './event-schedule';
import { localTimeToUtc, parsePrice, utcToLocal } from './event-time';
import { SeatGrid } from './seat-grid';
import { theaterCategories, theaterLayout } from './venue/theater';

const dateFields = Object.keys(dateLabels) as DateField[];
type Category = { id: string; name: string; price: string };
function initialSchedule(config: Schemas['EventConfiguration'] | null): Schedule {
  return Object.fromEntries(
    dateFields.map((field) => [
      field,
      config ? utcToLocal(config[field], config.timeZone) : { value: '', offset: '' },
    ]),
  ) as Schedule;
}

type Props = { id: string; onSaved: () => void };

/** Luogo, date, categorie di biglietto e posti di un evento in bozza (UC-EVT-01, UC-EVT-03). */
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
  const venues = useQuery({
    queryKey: ['venues', id],
    queryFn: async () =>
      unwrap(
        await api.client.GET('/api/v1/organizations/{id}/venues', { params: { path: { id } } }),
      ),
  });
  const [venueName, setVenueName] = useState(initial?.venueName ?? '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [timeZone, setTimeZone] = useState(initial?.timeZone ?? 'Europe/Rome');
  const [schedule, setSchedule] = useState(() => initialSchedule(initial));
  const [categories, setCategories] = useState<Category[]>(
    () =>
      initial?.categories.map((category) => ({
        id: category.id,
        name: category.name,
        price: (category.priceMinor / 100).toFixed(2),
      })) ?? theaterCategories.map((category) => ({ ...category })),
  );
  const [layout, setLayout] = useState<Schemas['EventConfiguration']['layout']>(
    // Un evento nuovo parte dalla sala ad anfiteatro (palco curvo e tre settori curvi), con le
    // categorie Premium, Standard, Economica e Accessibile. L'organizzatore può cambiare tutto.
    () => initial?.layout ?? theaterLayout(),
  );
  const [validation, setValidation] = useState('');
  const save = useMutation({
    mutationFn: async (configuration: Schemas['EventConfiguration']) =>
      unwrap(
        await api.client.PUT('/api/v1/organizations/{id}/events/{eventId}/configuration', {
          params: { path: { id, eventId: event.id } },
          body: { revision: event.revision, configuration },
        }),
      ),
    onSuccess: async () => {
      await invalidateEventList(id);
      onSaved();
    },
  });
  function submit(formEvent: FormEvent) {
    formEvent.preventDefault();
    setValidation('');
    try {
      const dates = Object.fromEntries(
        dateFields.map((field) => {
          try {
            return [field, localTimeToUtc(schedule[field].value, timeZone, schedule[field].offset)];
          } catch (error) {
            throw new Error(
              `${dateLabels[field]}: ${error instanceof Error ? error.message : 'Controlla la data.'}`,
              { cause: error },
            );
          }
        }),
      ) as Record<DateField, string>;
      save.mutate({
        venueName,
        city,
        address,
        timeZone,
        ...dates,
        currency: 'EUR',
        layout,
        categories: categories.map((category) => ({
          id: category.id,
          name: category.name,
          priceMinor: parsePrice(category.price),
        })),
      });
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
  }
  /** UC-EVT-01, flusso 3b: un luogo già usato precompila i campi, che restano modificabili. */
  function applyVenue(index: string) {
    const venue = venues.data?.venues[Number(index)];
    if (!index || !venue) return;
    setVenueName(venue.name);
    setCity(venue.city);
    setAddress(venue.address);
    if (venue.timeZone !== timeZone) changeTimeZone(venue.timeZone);
  }
  function removeCategory(id: string) {
    const remaining = categories.filter((category) => category.id !== id);
    const replacement = remaining[0]?.id;
    if (!replacement) return;
    setCategories(remaining);
    setLayout({
      ...layout,
      defaultCategoryId: layout.defaultCategoryId === id ? replacement : layout.defaultCategoryId,
      overrides: layout.overrides.map((seat) =>
        seat.categoryId === id ? { ...seat, categoryId: replacement } : seat,
      ),
    });
  }
  return (
    <form className="configuration-form" onSubmit={submit}>
      <fieldset disabled={save.isPending} className="configuration-fields">
        <fieldset className="configuration-section">
          <legend>Luogo</legend>
          {!!venues.data?.venues.length && (
            <Select
              label="Usa un luogo già inserito"
              defaultValue=""
              onChange={(e) => applyVenue(e.target.value)}
            >
              <option value="">Scegli per compilare i campi</option>
              {venues.data.venues.map((venue, index) => (
                <option key={index} value={index}>
                  {venue.name} · {venue.address}, {venue.city}
                </option>
              ))}
            </Select>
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
            onChange={(field, date) => setSchedule({ ...schedule, [field]: date })}
          />
        </fieldset>
        <fieldset className="configuration-section">
          <legend>Categorie di biglietto · EUR</legend>
          {categories.map((category, index) => (
            <div className="category-row" key={category.id}>
              <Field
                label={`Categoria ${index + 1}`}
                required
                maxLength={60}
                value={category.name}
                onChange={(e) =>
                  setCategories(
                    categories.map((item) =>
                      item.id === category.id ? { ...item, name: e.target.value } : item,
                    ),
                  )
                }
              />
              <Field
                label={`Prezzo della categoria ${index + 1}, EUR`}
                required
                inputMode="decimal"
                value={category.price}
                onChange={(e) =>
                  setCategories(
                    categories.map((item) =>
                      item.id === category.id ? { ...item, price: e.target.value } : item,
                    ),
                  )
                }
              />
              <Button
                variant="secondary"
                disabled={categories.length === 1}
                aria-label={`Elimina la categoria ${index + 1}`}
                onClick={() => removeCategory(category.id)}
              >
                Elimina
              </Button>
            </div>
          ))}
          <p className="muted">
            Se elimini una categoria, i suoi posti passano alla prima categoria rimasta.
          </p>
          <Button
            variant="secondary"
            disabled={categories.length >= 20}
            onClick={() =>
              setCategories([
                ...categories,
                {
                  id: `category-${crypto.randomUUID().slice(0, 8)}`,
                  name: `Categoria ${categories.length + 1}`,
                  price: '20.00',
                },
              ])
            }
          >
            Aggiungi una categoria
          </Button>
        </fieldset>
        <SeatGrid
          layout={layout}
          categories={categories}
          onChange={setLayout}
          disabled={save.isPending}
        />
        {validation && <Alert>{validation}</Alert>}
        <ErrorMessage error={save.error} />
        <Button type="submit" disabled={save.isPending}>
          Salva le impostazioni
        </Button>
      </fieldset>
    </form>
  );
}
