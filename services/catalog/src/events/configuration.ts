import { z } from 'zod';
import {
  eventCurrencySchema,
  MAX_LEGACY_VENUE_SEATS,
  MAX_SEAT_PRICE_MINOR,
  MAX_SEATS_PER_ROW,
  MAX_VENUE_ROWS,
  MAX_VENUE_SEATS,
  parseVenueSeatId,
  seatsInRow,
  sectorIdPattern,
  sectorSeatCount,
  venueMapSchema,
  venueSeatId,
} from '@eventflow/event-contracts';

const instant = z.iso.datetime();
const categoryId = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/);
export const configurationSchema = z
  .strictObject({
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
    admissionStartsAt: instant,
    admissionEndsAt: instant,
    currency: eventCurrencySchema,
    categories: z
      .array(
        z.strictObject({
          id: categoryId,
          name: z.string().trim().min(1).max(60),
          priceMinor: z.number().int().positive().max(MAX_SEAT_PRICE_MINOR),
        }),
      )
      .min(1)
      .max(20),
    layout: z.strictObject({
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
    }),
  })
  .superRefine((value, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    const time = (
      field:
        | 'startsAt'
        | 'endsAt'
        | 'salesStartsAt'
        | 'salesEndsAt'
        | 'admissionStartsAt'
        | 'admissionEndsAt',
    ) => Date.parse(value[field]);
    if (time('startsAt') >= time('endsAt'))
      issue(['endsAt'], 'La fine deve essere dopo l’inizio dell’evento.');
    if (time('salesStartsAt') >= time('salesEndsAt') || time('salesEndsAt') > time('startsAt'))
      issue(
        ['salesEndsAt'],
        'La vendita deve finire dopo il suo inizio e non oltre l’inizio dell’evento.',
      );
    if (
      time('admissionStartsAt') > time('startsAt') ||
      time('admissionEndsAt') < time('startsAt') ||
      time('admissionEndsAt') > time('endsAt') ||
      time('admissionStartsAt') >= time('admissionEndsAt')
    )
      issue(
        ['admissionEndsAt'],
        'Controlla la finestra di ingresso: deve comprendere l’inizio dell’evento e finire non oltre la sua fine.',
      );
    const categories = new Set(value.categories.map((category) => category.id));
    if (categories.size !== value.categories.length)
      issue(['categories'], 'Gli identificativi delle categorie devono essere unici.');
    const { rows, columns, defaultCategoryId, overrides } = value.layout;
    if (!categories.has(defaultCategoryId))
      issue(['layout', 'defaultCategoryId'], 'Categoria non trovata.');
    const sectors = new Map((value.layout.map?.sectors ?? []).map((sector) => [sector.id, sector]));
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
    if (value.layout.map) {
      // Il contratto della mappa esclude i doppioni: contare e controllare basta.
      const positions = value.layout.map.seats;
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
    });
    if (overrides.filter((seat) => seat.disabled).length >= gridSeatCount)
      issue(['layout'], 'Lascia almeno un posto disponibile.');
  });
export type EventConfiguration = z.infer<typeof configurationSchema>;

export function materializeSeats(configuration: EventConfiguration) {
  const { rows, columns, defaultCategoryId, overrides } = configuration.layout;
  const changes = new Map(
    overrides.map((seat) => [venueSeatId(seat.sectorId, seat.row, seat.number), seat]),
  );
  const categories = new Map(configuration.categories.map((category) => [category.id, category]));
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
        const category = categories.get(override?.categoryId ?? defaultCategoryId);
        if (!category) throw new Error('Validated seat category is missing');
        seats.push({
          seatId,
          row,
          number,
          ...(sector.label ? { sectorName: sector.label } : {}),
          categoryId: category.id,
          categoryName: category.name,
          priceMinor: category.priceMinor,
        });
      }
  return seats;
}
