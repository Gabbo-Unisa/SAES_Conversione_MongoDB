import {
  MAX_LEGACY_VENUE_SEATS,
  MAX_SEATS_PER_ROW,
  MAX_VENUE_MAP_DIMENSION,
  MAX_VENUE_ROWS,
  SECTOR_LABEL_SPACE,
  SECTOR_PADDING,
  seatRadius,
  seatSector,
  sectorBounds,
  venueSeatId,
  type SectorRect,
  type VenueMap,
  type VenueSector,
} from '@eventflow/event-contracts';
import type { Point, Rect, Viewport } from './types.js';

const boundedScale = (scale: number) => Math.min(6, Math.max(0.01, scale));

export function createGridMap(rows: number, columns: number): VenueMap {
  if (
    !Number.isInteger(rows) ||
    !Number.isInteger(columns) ||
    rows < 1 ||
    columns < 1 ||
    rows > MAX_VENUE_ROWS ||
    columns > MAX_SEATS_PER_ROW ||
    rows * columns > MAX_LEGACY_VENUE_SEATS
  )
    throw new RangeError(
      'La sala deve avere da 1 a 1000 posti, con al massimo 50 file e 50 posti per fila.',
    );
  const width = Math.max(240, (columns - 1) * 40 + 100);
  return {
    version: 1,
    width,
    height: Math.max(240, (rows - 1) * 40 + 180),
    seats: Array.from({ length: rows * columns }, (_, i) => ({
      seatId: `r${Math.floor(i / columns) + 1}-s${(i % columns) + 1}`,
      x: (width - (columns - 1) * 40) / 2 + (i % columns) * 40,
      y: 130 + Math.floor(i / columns) * 40,
      rotation: 0,
    })),
    features: [
      { id: 'stage', kind: 'stage', label: 'Palco', x: 30, y: 20, width: width - 60, height: 50 },
    ],
  };
}

/** Apply one shared snapped delta, preserving relative positions at map edges. */
export function moveSeats(
  map: VenueMap,
  ids: string[],
  dx: number,
  dy: number,
  snap = 10,
): VenueMap {
  if (![dx, dy, snap].every(Number.isFinite) || snap < 0)
    throw new RangeError('Spostamento non valido.');
  const selected = new Set(ids);
  const seats = map.seats.filter((seat) => selected.has(seat.seatId));
  if (!seats.length) return map;
  const quantize = (value: number) => (snap ? Math.round(value / snap) * snap : value);
  const x = Math.max(
    seatRadius - Math.min(...seats.map((s) => s.x)),
    Math.min(quantize(dx), map.width - seatRadius - Math.max(...seats.map((s) => s.x))),
  );
  const y = Math.max(
    seatRadius - Math.min(...seats.map((s) => s.y)),
    Math.min(quantize(dy), map.height - seatRadius - Math.max(...seats.map((s) => s.y))),
  );
  return {
    ...map,
    seats: map.seats.map((seat) =>
      selected.has(seat.seatId) ? { ...seat, x: seat.x + x, y: seat.y + y } : seat,
    ),
  };
}

/** Rotate a group around its centroid; callers validate bounds/collisions before accepting. */
export function rotateSeats(map: VenueMap, ids: string[], degrees: number): VenueMap {
  if (!Number.isFinite(degrees)) throw new RangeError('Angolo non valido.');
  const selected = new Set(ids);
  const seats = map.seats.filter((seat) => selected.has(seat.seatId));
  if (!seats.length) return map;
  const centre = {
    x: seats.reduce((sum, seat) => sum + seat.x, 0) / seats.length,
    y: seats.reduce((sum, seat) => sum + seat.y, 0) / seats.length,
  };
  const radians = (degrees * Math.PI) / 180,
    cos = Math.cos(radians),
    sin = Math.sin(radians);
  return {
    ...map,
    seats: map.seats.map((seat) =>
      selected.has(seat.seatId)
        ? {
            ...seat,
            x: centre.x + (seat.x - centre.x) * cos - (seat.y - centre.y) * sin,
            y: centre.y + (seat.x - centre.x) * sin + (seat.y - centre.y) * cos,
            rotation: ((((seat.rotation + degrees + 180) % 360) + 360) % 360) - 180,
          }
        : seat,
    ),
  };
}

export function normalizedRect(start: Point, end: Point): Rect {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

/** Select seat centres, independent of the direction of the drag. */
export function seatsInRect(map: VenueMap, rect: Rect, focus?: string): string[] {
  const bounds = normalizedRect(rect, { x: rect.x + rect.width, y: rect.y + rect.height });
  return map.seats
    .filter(
      (s) =>
        (!focus || seatSector(s.seatId) === focus) &&
        s.x >= bounds.x &&
        s.x <= bounds.x + bounds.width &&
        s.y >= bounds.y &&
        s.y <= bounds.y + bounds.height,
    )
    .map((s) => s.seatId);
}

export function hitSeat(map: VenueMap, point: Point, focus?: string): string | undefined {
  return map.seats.find(
    (s) =>
      Math.hypot(s.x - point.x, s.y - point.y) <= seatRadius &&
      (!focus || seatSector(s.seatId) === focus),
  )?.seatId;
}

export function hitSector(bounds: Map<string, SectorRect>, point: Point): string | undefined {
  for (const [id, rect] of bounds)
    if (
      point.x >= rect.x &&
      point.x <= rect.x + rect.width &&
      point.y >= rect.y &&
      point.y <= rect.y + rect.height
    )
      return id;
  return undefined;
}

export function fitViewport(
  map: Pick<VenueMap, 'width' | 'height'>,
  width: number,
  height: number,
  padding = 20,
): Viewport {
  return fitRect({ x: 0, y: 0, width: map.width, height: map.height }, width, height, padding);
}

/** Inquadra un riquadro della piantina, per esempio un solo settore. */
export function fitRect(rect: Rect, width: number, height: number, padding = 20): Viewport {
  const scale = boundedScale(
    Math.min(
      Math.max(1, width - padding * 2) / rect.width,
      Math.max(1, height - padding * 2) / rect.height,
    ),
  );
  return {
    scale,
    x: (width - rect.width * scale) / 2 - rect.x * scale,
    y: (height - rect.height * scale) / 2 - rect.y * scale,
  };
}
export const screenToWorld = (point: Point, view: Viewport): Point => ({
  x: (point.x - view.x) / view.scale,
  y: (point.y - view.y) / view.scale,
});
export const worldToScreen = (point: Point, view: Viewport): Point => ({
  x: point.x * view.scale + view.x,
  y: point.y * view.scale + view.y,
});
export function zoomViewport(view: Viewport, factor: number, anchor: Point): Viewport {
  const scale = boundedScale(view.scale * factor);
  const world = screenToWorld(anchor, view);
  return { scale, x: anchor.x - world.x * scale, y: anchor.y - world.y * scale };
}

/** Distanza tra due posti vicini quando un settore viene creato. */
export const SEAT_SPACING = 40;
const SECTOR_GAP = 40;
const SECTOR_MARGIN = seatRadius + SECTOR_PADDING;
const STAGE_BOTTOM = 70;
const STAGE_SIDE = 30;
const MAX_ROW_WIDTH = 8_000;

/** Ingombro del riquadro di un settore nuovo, nella mappa generale. */
export function sectorBlockSize(rows: number, columns: number) {
  return {
    width: (columns - 1) * SEAT_SPACING + SECTOR_MARGIN * 2,
    height: (rows - 1) * SEAT_SPACING + SECTOR_MARGIN * 2 + SECTOR_LABEL_SPACE,
  };
}

function checkSector(sector: VenueSector) {
  if (
    !Number.isInteger(sector.rows) ||
    !Number.isInteger(sector.columns) ||
    sector.rows < 1 ||
    sector.columns < 1 ||
    sector.rows > MAX_VENUE_ROWS ||
    sector.columns > MAX_SEATS_PER_ROW
  )
    throw new RangeError('Ogni settore ha da 1 a 50 file e da 1 a 50 posti per fila.');
}

/** Posti di un settore disposti a griglia; `box` è l'angolo in alto a sinistra del suo riquadro. */
function sectorSeats(sector: VenueSector, box: Point): VenueMap['seats'] {
  checkSector(sector);
  const left = box.x + SECTOR_MARGIN,
    top = box.y + SECTOR_MARGIN + SECTOR_LABEL_SPACE;
  return Array.from({ length: sector.rows * sector.columns }, (_, i) => {
    const row = Math.floor(i / sector.columns) + 1,
      number = (i % sector.columns) + 1;
    return {
      seatId: venueSeatId(sector.id, row, number),
      x: left + (number - 1) * SEAT_SPACING,
      y: top + (row - 1) * SEAT_SPACING,
      rotation: 0,
    };
  });
}

function fitMap(map: VenueMap): VenueMap {
  let right = 0,
    bottom = 0;
  for (const rect of sectorBounds(map).values()) {
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  for (const feature of map.features) {
    right = Math.max(right, feature.x + feature.width);
    bottom = Math.max(bottom, feature.y + feature.height);
  }
  const width = Math.max(map.width, Math.ceil(right + SECTOR_GAP));
  const height = Math.max(map.height, Math.ceil(bottom + SECTOR_GAP));
  if (width > MAX_VENUE_MAP_DIMENSION || height > MAX_VENUE_MAP_DIMENSION)
    throw new RangeError('Non c’è più spazio nella piantina per un altro settore.');
  // Il palco creato con la piantina occupa tutta la larghezza: se la sala si allarga, si allarga
  // anche lui. Un palco spostato o ridimensionato dall'organizzatore resta com'è.
  const features = map.features.map((feature) =>
    feature.id === 'stage' &&
    feature.x === STAGE_SIDE &&
    feature.width === map.width - STAGE_SIDE * 2
      ? { ...feature, width: width - STAGE_SIDE * 2 }
      : feature,
  );
  return { ...map, width, height, features };
}

/** Piantina nuova: il palco in alto e i settori affiancati, su più righe se serve. */
export function createSectorMap(sectors: VenueSector[]): VenueMap {
  if (!sectors.length) throw new RangeError('Serve almeno un settore.');
  const seats: VenueMap['seats'] = [];
  let x = SECTOR_GAP,
    y = STAGE_BOTTOM + SECTOR_GAP,
    rowHeight = 0,
    right = 0;
  for (const sector of sectors) {
    const size = sectorBlockSize(sector.rows, sector.columns);
    if (x > SECTOR_GAP && x + size.width > MAX_ROW_WIDTH) {
      x = SECTOR_GAP;
      y += rowHeight + SECTOR_GAP;
      rowHeight = 0;
    }
    seats.push(...sectorSeats(sector, { x, y }));
    right = Math.max(right, x + size.width);
    rowHeight = Math.max(rowHeight, size.height);
    x += size.width + SECTOR_GAP;
  }
  const width = Math.max(240, right + SECTOR_GAP);
  return fitMap({
    version: 1,
    width,
    height: 240,
    sectors,
    seats,
    features: [
      {
        id: 'stage',
        kind: 'stage',
        label: 'Palco',
        x: STAGE_SIDE,
        y: 20,
        width: width - STAGE_SIDE * 2,
        height: 50,
      },
    ],
  });
}

function occupied(map: VenueMap): Rect[] {
  return [...sectorBounds(map).values(), ...map.features.filter((f) => f.kind !== 'sector')];
}
const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Aggiunge un settore nel primo spazio libero: a destra dell'ultimo o sotto a tutti. */
export function addSector(map: VenueMap, sector: VenueSector): VenueMap {
  checkSector(sector);
  if (map.sectors?.some((s) => s.id === sector.id))
    throw new RangeError('Esiste già un settore con questo codice.');
  const size = sectorBlockSize(sector.rows, sector.columns);
  const taken = occupied(map);
  const bounds = sectorBounds(map);
  const last = [...(map.sectors ?? [])]
    .reverse()
    .map((s) => bounds.get(s.id))
    .find((rect) => rect !== undefined);
  const bottom = Math.max(STAGE_BOTTOM, ...taken.map((rect) => rect.y + rect.height));
  const candidates: Point[] = [
    ...(last ? [{ x: last.x + last.width + SECTOR_GAP, y: last.y }] : []),
    { x: SECTOR_GAP, y: bottom + SECTOR_GAP },
  ];
  const place =
    candidates.find(
      (point) =>
        point.x + size.width <= MAX_ROW_WIDTH &&
        !taken.some((rect) => intersects(rect, { ...point, ...size })),
    ) ?? candidates.at(-1)!;
  return fitMap({
    ...map,
    sectors: [...(map.sectors ?? []), sector],
    seats: [...map.seats, ...sectorSeats(sector, place)],
  });
}

/** Rifà la griglia di un settore (file, posti per fila, nome) nello stesso punto della piantina. */
export function rebuildSector(map: VenueMap, sector: VenueSector): VenueMap {
  checkSector(sector);
  const current = sectorBounds(map).get(sector.id);
  if (!current || !map.sectors?.some((s) => s.id === sector.id))
    throw new RangeError('Settore non trovato.');
  return fitMap({
    ...map,
    sectors: map.sectors.map((s) => (s.id === sector.id ? sector : s)),
    seats: [
      ...map.seats.filter((seat) => seatSector(seat.seatId) !== sector.id),
      ...sectorSeats(sector, current),
    ],
  });
}

export function renameSector(map: VenueMap, id: string, label: string): VenueMap {
  return {
    ...map,
    sectors: (map.sectors ?? []).map((s) => (s.id === id ? { ...s, label } : s)),
  };
}

export function removeSector(map: VenueMap, id: string): VenueMap {
  if ((map.sectors ?? []).length <= 1) throw new RangeError('Serve almeno un settore.');
  return {
    ...map,
    sectors: (map.sectors ?? []).filter((s) => s.id !== id),
    seats: map.seats.filter((seat) => seatSector(seat.seatId) !== id),
  };
}

export function sectorSeatIds(map: VenueMap, id: string): string[] {
  return map.seats.filter((seat) => seatSector(seat.seatId) === id).map((seat) => seat.seatId);
}

/** Primo codice libero per un settore nuovo: A, B, … Z, poi S1, S2, … */
export function nextSectorId(map: VenueMap): string {
  const used = new Set(map.sectors?.map((s) => s.id));
  for (const id of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.has(id)) return id;
  for (let n = 1; ; n++) if (!used.has(`S${n}`)) return `S${n}`;
}

/**
 * Trasforma una piantina senza settori in una con un solo settore, lasciando i posti dove sono.
 * Serve agli eventi creati prima dei settori.
 */
export function toSectorMap(map: VenueMap, sector: VenueSector): VenueMap {
  if (map.sectors?.length) return map;
  return {
    ...map,
    sectors: [sector],
    seats: map.seats.map((seat) => ({ ...seat, seatId: `${sector.id}-${seat.seatId}` })),
  };
}
