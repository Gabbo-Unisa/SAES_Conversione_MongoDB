import { z } from 'zod';
import {
  eventCurrencySchema,
  MAX_CATEGORY_QUANTITY,
  MAX_LEGACY_VENUE_SEATS,
  MAX_SEATS_PER_ROW,
  MAX_VENUE_ROWS,
  MAX_VENUE_SEATS,
  parseVenueSeatId,
  seatPriceSchema,
  seatsInRow,
  sectorIdPattern,
  sectorSeatCount,
  venueMapSchema,
  venueSeatId,
} from '@eventflow/event-contracts';
import type { ListingFields, StoredConfiguration, TicketCategory } from '../collections';

const instant = z.iso.datetime();
const categoryId = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/);
const configurationObject = z.strictObject({
  venueName: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  address: z.string().trim().min(5).max(250),
  timeZone: z
    .string()
    .max(100)
    .refine((value) => {
      if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)*$/.test(value)) return false;
      try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, 'Indica un fuso orario IANA esistente.'),
  startsAt: instant,
  endsAt: instant,
  salesStartsAt: instant,
  salesEndsAt: instant,
  currency: eventCurrencySchema,
  categories: z
    .array(
      z.strictObject({
        id: categoryId,
        name: z.string().trim().min(1).max(60),
        description: z.string().trim().min(1).max(300).optional(),
        priceMinor: seatPriceSchema,
        // Biglietti senza posto numerato: quanti sono. Senza quantità la categoria ha i posti della mappa.
        quantity: z.number().int().min(1).max(MAX_CATEGORY_QUANTITY).optional(),
        // Facoltativi: senza, la categoria si vende per tutto il periodo dell'evento.
        salesStartsAt: instant.optional(),
        salesEndsAt: instant.optional(),
      }),
    )
    .min(1)
    .max(20),
  // Manca negli eventi senza posti numerati: allora ogni categoria ha la sua quantità.
  layout: z
    .strictObject({
      // Con i settori, file e posti per fila stanno in ogni settore della mappa;
      // rows e columns servono solo alle sale senza settori.
      map: venueMapSchema.optional(),
      rows: z.number().int().min(1).max(MAX_VENUE_ROWS),
      columns: z.number().int().min(1).max(MAX_SEATS_PER_ROW),
      defaultCategoryId: categoryId,
      overrides: z
        .array(
          z.strictObject({
            sectorId: z.string().regex(sectorIdPattern).optional(),
            row: z.number().int().min(1),
            number: z.number().int().min(1),
            categoryId,
            disabled: z.boolean(),
          }),
        )
        .max(MAX_VENUE_SEATS),
    })
    .optional(),
});

export const configurationSchema = configurationObject.superRefine((value, ctx) => {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message });
  const time = (field: 'startsAt' | 'endsAt' | 'salesStartsAt' | 'salesEndsAt') =>
    Date.parse(value[field]);
  if (time('startsAt') >= time('endsAt'))
    issue(['endsAt'], 'La fine deve essere dopo l’inizio dell’evento.');
  if (time('salesStartsAt') >= time('salesEndsAt') || time('salesEndsAt') > time('startsAt'))
    issue(
      ['salesEndsAt'],
      'La vendita deve finire dopo il suo inizio e non oltre l’inizio dell’evento.',
    );
  value.categories.forEach((category, index) => {
    const opening = Date.parse(category.salesStartsAt ?? value.salesStartsAt);
    const closing = Date.parse(category.salesEndsAt ?? value.salesEndsAt);
    if (opening >= closing)
      issue(
        ['categories', index, 'salesEndsAt'],
        `«${category.name}»: la vendita deve chiudere dopo la sua apertura.`,
      );
    else if (opening < time('salesStartsAt') || closing > time('salesEndsAt'))
      issue(
        ['categories', index, 'salesEndsAt'],
        `«${category.name}»: il periodo di vendita deve stare dentro quello dell’evento.`,
      );
  });
  const categories = new Set(value.categories.map((category) => category.id));
  if (categories.size !== value.categories.length)
    issue(['categories'], 'Gli identificativi delle categorie devono essere unici.');
  // Una categoria ha i posti sulla mappa oppure la quantità, non tutti e due.
  const counted = new Set(
    value.categories.filter((category) => category.quantity).map((category) => category.id),
  );
  const { layout } = value;
  if (!layout) {
    const missing = value.categories.find((category) => !category.quantity);
    if (missing)
      issue(
        ['categories'],
        `«${missing.name}»: indica la quantità dei biglietti, oppure aggiungi la mappa dei posti.`,
      );
    return;
  }
  const { rows, columns, defaultCategoryId, overrides } = layout;
  if (!categories.has(defaultCategoryId))
    issue(['layout', 'defaultCategoryId'], 'Categoria non trovata.');
  else if (counted.has(defaultCategoryId))
    issue(
      ['layout', 'defaultCategoryId'],
      'Una categoria con la quantità non ha posti sulla mappa.',
    );
  const sectors = new Map((layout.map?.sectors ?? []).map((sector) => [sector.id, sector]));
  // Posti della sala: con i settori, la somma delle file di ogni settore (nei settori curvi le
  // file lontane dal palco hanno più posti).
  const gridSeatCount = sectors.size
    ? [...sectors.values()].reduce((sum, sector) => sum + sectorSeatCount(sector), 0)
    : rows * columns;
  const limit = sectors.size ? MAX_VENUE_SEATS : MAX_LEGACY_VENUE_SEATS;
  if (gridSeatCount > limit)
    issue(
      ['layout', sectors.size ? 'map' : 'rows'],
      `Al massimo ${limit.toLocaleString('it-IT')} posti nella mappa.`,
    );
  const inGrid = (sectorId: string | undefined, row: number, number: number) => {
    if (!sectors.size) return !sectorId && row <= rows && number <= columns;
    const sector = sectorId ? sectors.get(sectorId) : undefined;
    return !!sector && row <= sector.rows && number <= seatsInRow(sector, row);
  };
  if (layout.map) {
    // Il contratto della mappa esclude i doppioni: contare e controllare basta.
    const positions = layout.map.seats;
    if (
      positions.length !== gridSeatCount ||
      positions.some((seat) => {
        const position = parseVenueSeatId(seat.seatId);
        return !position || !inGrid(position.sectorId, position.row, position.number);
      })
    )
      issue(
        ['layout', 'map', 'seats'],
        sectors.size
          ? 'La mappa deve contenere tutti i posti di ogni settore.'
          : 'La mappa deve contenere tutti i posti della griglia con gli identificativi originali.',
      );
  }
  const seats = new Set<string>();
  overrides.forEach((seat, index) => {
    const key = venueSeatId(seat.sectorId, seat.row, seat.number);
    if (seats.has(key)) issue(['layout', 'overrides', index], 'Posto indicato due volte.');
    seats.add(key);
    if (!inGrid(seat.sectorId, seat.row, seat.number))
      issue(['layout', 'overrides', index], 'Il posto è fuori dalla mappa.');
    if (!categories.has(seat.categoryId))
      issue(['layout', 'overrides', index, 'categoryId'], 'Categoria non trovata.');
    else if (counted.has(seat.categoryId))
      issue(
        ['layout', 'overrides', index, 'categoryId'],
        'Una categoria con la quantità non ha posti sulla mappa.',
      );
  });
  if (overrides.filter((seat) => seat.disabled).length >= gridSeatCount)
    issue(['layout'], 'Lascia almeno un posto disponibile.');
});
export type EventConfiguration = z.infer<typeof configurationSchema>;

/**
 * La bozza incompleta (UC-EVT-01, flusso 3a): gli stessi campi, ognuno controllato solo se c'è, e i
 * confronti solo tra quelli presenti. La mappa dei posti non c'è: si fa quando la bozza è completa.
 * La completezza si verifica alla pubblicazione (UC-EVT-04).
 */
export const partialConfigurationSchema = configurationObject
  .omit({ layout: true })
  .partial()
  .superRefine((value, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    const { startsAt, endsAt, salesStartsAt, salesEndsAt } = value;
    if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt))
      issue(['endsAt'], 'La fine deve essere dopo l’inizio dell’evento.');
    if (salesStartsAt && salesEndsAt && Date.parse(salesStartsAt) >= Date.parse(salesEndsAt))
      issue(['salesEndsAt'], 'La vendita deve finire dopo il suo inizio.');
    if (startsAt && salesEndsAt && Date.parse(salesEndsAt) > Date.parse(startsAt))
      issue(['salesEndsAt'], 'La vendita non può finire dopo l’inizio dell’evento.');
    const categories = value.categories ?? [];
    if (new Set(categories.map((category) => category.id)).size !== categories.length)
      issue(['categories'], 'Gli identificativi delle categorie devono essere unici.');
    categories.forEach((category, index) => {
      if (
        category.salesStartsAt &&
        category.salesEndsAt &&
        Date.parse(category.salesStartsAt) >= Date.parse(category.salesEndsAt)
      )
        issue(
          ['categories', index, 'salesEndsAt'],
          `«${category.name}»: la vendita deve chiudere dopo la sua apertura.`,
        );
    });
  });
export type PartialEventConfiguration = z.infer<typeof partialConfigurationSchema>;
/** La disposizione dei posti numerati; manca negli eventi con i soli biglietti a quantità. */
export type SeatLayout = NonNullable<EventConfiguration['layout']>;

/** I posti in vendita, ognuno con la sua categoria: quelli disattivati non ci sono. */
export function materializeSeats(configuration: EventConfiguration) {
  // Senza posti numerati i biglietti si contano: non ci sono posti da elencare.
  if (!configuration.layout) return [];
  const { rows, columns, defaultCategoryId, overrides } = configuration.layout;
  const changes = new Map(
    overrides.map((seat) => [venueSeatId(seat.sectorId, seat.row, seat.number), seat]),
  );
  const sectors = configuration.layout.map?.sectors?.length
    ? configuration.layout.map.sectors
    : [{ id: undefined, label: undefined, rows, columns }];
  const seats = [];
  for (const sector of sectors)
    for (let row = 1; row <= sector.rows; row++)
      for (let number = 1; number <= seatsInRow(sector, row); number++) {
        const seatId = venueSeatId(sector.id, row, number);
        const override = changes.get(seatId);
        if (override?.disabled) continue;
        seats.push({
          seatId,
          row,
          number,
          ...(sector.label ? { sectorName: sector.label } : {}),
          categoryId: override?.categoryId ?? defaultCategoryId,
        });
      }
  return seats;
}

/** Divide la configurazione: i dati leggeri nell'evento, la disposizione dei posti a parte. */
export function splitConfiguration({ layout, categories, ...configuration }: EventConfiguration): {
  stored: StoredConfiguration;
  layout: EventConfiguration['layout'];
} {
  return {
    stored: {
      ...configuration,
      startsAt: new Date(configuration.startsAt),
      endsAt: new Date(configuration.endsAt),
      salesStartsAt: new Date(configuration.salesStartsAt),
      salesEndsAt: new Date(configuration.salesEndsAt),
      categories: categories.map(
        ({ description, quantity, salesStartsAt, salesEndsAt, ...category }): TicketCategory => ({
          ...category,
          ...(quantity ? { quantity } : {}),
          ...(description ? { description } : {}),
          ...(salesStartsAt ? { salesStartsAt: new Date(salesStartsAt) } : {}),
          ...(salesEndsAt ? { salesEndsAt: new Date(salesEndsAt) } : {}),
        }),
      ),
    },
    layout,
  };
}

/** La configurazione salvata, con le date in formato testo come nelle API. */
export function storedView(stored: StoredConfiguration) {
  return {
    ...stored,
    startsAt: stored.startsAt.toISOString(),
    endsAt: stored.endsAt.toISOString(),
    salesStartsAt: stored.salesStartsAt.toISOString(),
    salesEndsAt: stored.salesEndsAt.toISOString(),
    categories: stored.categories.map(({ salesStartsAt, salesEndsAt, ...category }) => ({
      ...category,
      ...(salesStartsAt ? { salesStartsAt: salesStartsAt.toISOString() } : {}),
      ...(salesEndsAt ? { salesEndsAt: salesEndsAt.toISOString() } : {}),
    })),
  };
}

/** Il giorno di un istante nel fuso orario del luogo, nella forma AAAA-MM-GG. */
export function localDate(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** I dati del catalogo ricavati dai posti in vendita: capienza, prezzo minimo, posti per prezzo. */
export function listingFields(
  configuration: Pick<StoredConfiguration, 'startsAt' | 'timeZone' | 'categories'>,
  seats: ReturnType<typeof materializeSeats>,
): ListingFields {
  const counts = new Map<string, number>();
  for (const { categoryId } of seats) counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1);
  // Senza posti numerati i biglietti sono la quantità della categoria.
  for (const { id, quantity } of configuration.categories) if (quantity) counts.set(id, quantity);
  const onSale = configuration.categories.filter(({ id }) => counts.has(id));
  return {
    localDate: localDate(configuration.startsAt, configuration.timeZone),
    minPriceMinor: Math.min(...onSale.map(({ priceMinor }) => priceMinor)),
    capacity: [...counts.values()].reduce((sum, count) => sum + count, 0),
    ticketCategories: configuration.categories.map(({ id, name, priceMinor }) => ({
      id,
      name,
      priceMinor,
      seats: counts.get(id) ?? 0,
    })),
  };
}
