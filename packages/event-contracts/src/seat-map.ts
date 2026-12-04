import { z } from 'zod';

/** File e posti per fila di un settore (o di tutta la sala, se la piantina non ha settori). */
export const MAX_VENUE_ROWS = 50;
export const MAX_SEATS_PER_ROW = 50;
/** Posti di tutta la piantina, sommando i settori. */
export const MAX_VENUE_SEATS = 20_000;
export const MAX_VENUE_SECTORS = 40;
/** Le piantine senza settori, create prima che i settori esistessero, restano a 1.000 posti. */
export const MAX_LEGACY_VENUE_SEATS = 1_000;
export const MAX_SECTOR_LABEL_LENGTH = 40;

export const MIN_VENUE_MAP_COORDINATE = 0;
export const MAX_VENUE_MAP_COORDINATE = 20_000;
export const MIN_VENUE_MAP_DIMENSION = 200;
export const MAX_VENUE_MAP_DIMENSION = 20_000;
export const MIN_VENUE_FEATURE_DIMENSION = 20;
export const MAX_VENUE_FEATURE_DIMENSION = 20_000;
export const MAX_VENUE_MAP_FEATURES = 40;

export const seatRadius = 14;
/** Spazio tra i posti e il bordo del settore nella mappa generale; sopra c'è anche il nome. */
export const SECTOR_PADDING = 24;
export const SECTOR_LABEL_SPACE = 30;

/** Codice breve del settore, che entra nel codice del posto: per esempio "A" o "T1". */
export const sectorIdPattern = /^[A-Z][A-Z0-9]{0,3}$/;
const seatIdPattern = /^(?:([A-Z][A-Z0-9]{0,3})-)?r([1-9]\d*)-s([1-9]\d*)$/;

export type VenueSeatPosition = { sectorId?: string; row: number; number: number };

/**
 * Codice del posto: "A-r3-s12" (settore A, fila 3, posto 12) oppure "r3-s12" nelle piantine
 * senza settori, create prima che i settori esistessero.
 */
export function parseVenueSeatId(seatId: string): VenueSeatPosition | undefined {
  const match = seatIdPattern.exec(seatId);
  if (!match) return undefined;
  const row = Number(match[2]);
  const number = Number(match[3]);
  if (row > MAX_VENUE_ROWS || number > MAX_SEATS_PER_ROW) return undefined;
  return match[1] ? { sectorId: match[1], row, number } : { row, number };
}

export function venueSeatId(sectorId: string | undefined, row: number, number: number) {
  return `${sectorId ? `${sectorId}-` : ''}r${row}-s${number}`;
}

export function seatSector(seatId: string) {
  return parseVenueSeatId(seatId)?.sectorId;
}

/** "Settore Tribuna Est · Fila 3, posto 12", oppure "Fila 3, posto 12" nelle sale senza settori. */
export function seatLabel(seat: { sectorName?: string | null; row: number; number: number }) {
  const place = `Fila ${seat.row}, posto ${seat.number}`;
  return seat.sectorName ? `Settore ${seat.sectorName} · ${place}` : place;
}

export const venueSeatIdSchema = z
  .string()
  .refine(
    (seatId) => parseVenueSeatId(seatId) !== undefined,
    'Identificativo del posto non valido.',
  );

export type SectorRect = { x: number; y: number; width: number; height: number };

/**
 * Riquadro di ogni settore nella mappa generale: racchiude i suoi posti, con un margine e lo
 * spazio per il nome. Si ricava dai posti, quindi segue il settore quando l'organizzatore lo sposta.
 */
export function sectorBounds(map: { seats: readonly { seatId: string; x: number; y: number }[] }) {
  const limits = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
  for (const seat of map.seats) {
    const sector = seatSector(seat.seatId);
    if (!sector) continue;
    const current = limits.get(sector);
    if (!current) limits.set(sector, { minX: seat.x, minY: seat.y, maxX: seat.x, maxY: seat.y });
    else {
      current.minX = Math.min(current.minX, seat.x);
      current.minY = Math.min(current.minY, seat.y);
      current.maxX = Math.max(current.maxX, seat.x);
      current.maxY = Math.max(current.maxY, seat.y);
    }
  }
  const margin = seatRadius + SECTOR_PADDING;
  const bounds = new Map<string, SectorRect>();
  for (const [sector, { minX, minY, maxX, maxY }] of limits)
    bounds.set(sector, {
      x: minX - margin,
      y: minY - margin - SECTOR_LABEL_SPACE,
      width: maxX - minX + margin * 2,
      height: maxY - minY + margin * 2 + SECTOR_LABEL_SPACE,
    });
  return bounds;
}

const coordinate = z.number().finite().min(MIN_VENUE_MAP_COORDINATE).max(MAX_VENUE_MAP_COORDINATE);
const mapDimension = z.number().finite().min(MIN_VENUE_MAP_DIMENSION).max(MAX_VENUE_MAP_DIMENSION);
const featureDimension = z
  .number()
  .finite()
  .min(MIN_VENUE_FEATURE_DIMENSION)
  .max(MAX_VENUE_FEATURE_DIMENSION);
export const venueSectorSchema = z.strictObject({
  id: z.string().regex(sectorIdPattern),
  label: z.string().trim().min(1).max(MAX_SECTOR_LABEL_LENGTH),
  rows: z.number().int().min(1).max(MAX_VENUE_ROWS),
  columns: z.number().int().min(1).max(MAX_SEATS_PER_ROW),
});
export type VenueSector = z.infer<typeof venueSectorSchema>;

export const venueMapSchema = z
  .strictObject({
    version: z.literal(1),
    width: mapDimension,
    height: mapDimension,
    // Facoltativo: le piantine create prima dei settori non lo hanno.
    sectors: z.array(venueSectorSchema).max(MAX_VENUE_SECTORS).optional(),
    seats: z
      .array(
        z.strictObject({
          seatId: venueSeatIdSchema,
          x: coordinate,
          y: coordinate,
          rotation: z.number().finite().min(-180).max(180),
        }),
      )
      .min(1)
      .max(MAX_VENUE_SEATS),
    features: z
      .array(
        z.strictObject({
          id: z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/),
          kind: z.enum(['stage', 'sector', 'aisle']),
          label: z.string().trim().min(1).max(60),
          x: coordinate,
          y: coordinate,
          width: featureDimension,
          height: featureDimension,
        }),
      )
      .max(MAX_VENUE_MAP_FEATURES),
  })
  .superRefine((map, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    const sectors = new Map<string, VenueSector>();
    (map.sectors ?? []).forEach((sector, i) => {
      if (sectors.has(sector.id)) issue(['sectors', i, 'id'], 'Settore indicato due volte.');
      sectors.set(sector.id, sector);
    });
    const ids = new Set<string>();
    // Griglia di celle grandi quanto un posto: per le sovrapposizioni basta guardare le celle
    // vicine, così il controllo resta veloce anche con 20.000 posti.
    const cellSize = seatRadius * 2;
    const cells = new Map<string, number[]>();
    map.seats.forEach((seat, i) => {
      if (ids.has(seat.seatId)) issue(['seats', i, 'seatId'], 'Posto indicato due volte.');
      ids.add(seat.seatId);
      const position = parseVenueSeatId(seat.seatId);
      if (sectors.size) {
        const sector = position?.sectorId ? sectors.get(position.sectorId) : undefined;
        if (!sector) issue(['seats', i, 'seatId'], 'Il posto non appartiene a nessun settore.');
        else if (position!.row > sector.rows || position!.number > sector.columns)
          issue(['seats', i, 'seatId'], 'Il posto è fuori dalle file del suo settore.');
      } else if (position?.sectorId)
        issue(['seats', i, 'seatId'], 'Il settore del posto non esiste.');
      if (
        seat.x < seatRadius ||
        seat.y < seatRadius ||
        seat.x > map.width - seatRadius ||
        seat.y > map.height - seatRadius
      )
        issue(['seats', i], 'Il posto è fuori dalla sala.');
      const cx = Math.floor(seat.x / cellSize),
        cy = Math.floor(seat.y / cellSize);
      let overlaps = false;
      for (let dx = -1; dx <= 1 && !overlaps; dx++)
        for (let dy = -1; dy <= 1 && !overlaps; dy++)
          overlaps = (cells.get(`${cx + dx}:${cy + dy}`) ?? []).some((j) => {
            const other = map.seats[j]!;
            return Math.hypot(seat.x - other.x, seat.y - other.y) < seatRadius * 2 - 0.01;
          });
      if (overlaps) issue(['seats', i], 'I posti si sovrappongono.');
      const key = `${cx}:${cy}`;
      const cell = cells.get(key);
      if (cell) cell.push(i);
      else cells.set(key, [i]);
    });
    const bounds = [...sectorBounds(map)];
    bounds.forEach(([id, a], i) => {
      for (const [other, b] of bounds.slice(0, i))
        if (
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height
        )
          issue(['sectors'], `I settori ${other} e ${id} si sovrappongono.`);
    });
    const features = new Set<string>();
    map.features.forEach((feature, i) => {
      if (features.has(feature.id)) issue(['features', i, 'id'], 'Oggetto indicato due volte.');
      features.add(feature.id);
      if (feature.x + feature.width > map.width || feature.y + feature.height > map.height)
        issue(['features', i], 'L’oggetto è fuori dalla sala.');
      if (
        feature.kind !== 'sector' &&
        map.seats.some(
          (seat) =>
            seat.x + seatRadius > feature.x &&
            seat.x - seatRadius < feature.x + feature.width &&
            seat.y + seatRadius > feature.y &&
            seat.y - seatRadius < feature.y + feature.height,
        )
      )
        issue(['features', i], 'Il palco o un corridoio si sovrappone a un posto.');
    });
  });
// Zod scrive i campi facoltativi come "sectors?: … | undefined"; il client generato dall'OpenAPI
// no. Con exactOptionalPropertyTypes i due tipi non sarebbero compatibili.
export type VenueMap = Omit<z.infer<typeof venueMapSchema>, 'sectors'> & {
  sectors?: VenueSector[];
};
