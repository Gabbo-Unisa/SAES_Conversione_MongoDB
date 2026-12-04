import {
  MAX_LEGACY_VENUE_SEATS,
  MAX_SECTOR_ARC_DEGREES,
  MAX_SEATS_PER_ROW,
  MAX_VENUE_MAP_DIMENSION,
  MAX_VENUE_ROWS,
  MIN_SECTOR_ARC_RADIUS,
  SECTOR_AISLE,
  SECTOR_LABEL_SPACE,
  SECTOR_MARGIN,
  arcEdgeOffset,
  arcLastRowRadius,
  arcPoint,
  pointInOutline,
  seatRadius,
  seatSector,
  sectorBounds,
  sectorOutlines,
  venueSeatId,
  type SectorOutline,
  type VenueMap,
  type VenueSector,
  type VenueSectorArc,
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

/** Settore sotto il punto: conta la sua forma (curva o rettangolare), non il riquadro. */
export function hitSector(outlines: Map<string, SectorOutline>, point: Point): string | undefined {
  for (const [id, outline] of outlines) if (pointInOutline(outline, point)) return id;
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

/**
 * Rifà i posti di un settore (file, posti per fila, nome; per un settore curvo anche distanza
 * dal palco e angoli) nello stesso punto della piantina.
 */
export function rebuildSector(map: VenueMap, sector: VenueSector): VenueMap {
  if (sector.shape) {
    if (!map.sectors?.some((s) => s.id === sector.id)) throw new RangeError('Settore non trovato.');
    const built = arcSector({
      id: sector.id,
      label: sector.label,
      rows: sector.rows,
      shape: sector.shape,
    });
    return fitMap({
      ...map,
      sectors: map.sectors.map((s) => (s.id === sector.id ? built.sector : s)),
      seats: [...map.seats.filter((seat) => seatSector(seat.seatId) !== sector.id), ...built.seats],
    });
  }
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

/** Distanze dei settori curvi creati dall'editor e dalla sala ad anfiteatro. */
export const ARC_ROW_SPACING = 40;
export const ARC_SEAT_SPACING = 36;

const round = (value: number) => Math.round(value * 100) / 100;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
/** Angolo tra -180 (compreso) e 180. */
const normalizeAngle = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

function checkArc(shape: VenueSectorArc, rows: number) {
  if (!Number.isInteger(rows) || rows < 1 || rows > MAX_VENUE_ROWS)
    throw new RangeError('Ogni settore ha da 1 a 50 file.');
  if (
    ![shape.cx, shape.cy, shape.radius, shape.start, shape.end].every(Number.isFinite) ||
    shape.end <= shape.start ||
    shape.end - shape.start > MAX_SECTOR_ARC_DEGREES
  )
    throw new RangeError(
      `L’angolo finale deve essere maggiore di quello iniziale, al massimo di ${MAX_SECTOR_ARC_DEGREES} gradi.`,
    );
  if (shape.radius < MIN_SECTOR_ARC_RADIUS)
    throw new RangeError(
      `La prima fila deve stare ad almeno ${MIN_SECTOR_ARC_RADIUS} dal centro del palco.`,
    );
}

/**
 * Posti di ogni fila di un settore curvo. Le file lontane dal palco sono più lunghe e quindi
 * contengono più posti; ai due bordi resta sempre mezzo corridoio.
 */
export function arcRowSeats(shape: VenueSectorArc, rows: number): number[] {
  checkArc(shape, rows);
  const edge = SECTOR_MARGIN + SECTOR_AISLE / 2;
  return Array.from({ length: rows }, (_, i) => {
    const r = shape.radius + i * shape.rowSpacing;
    const span = shape.end - shape.start - 2 * arcEdgeOffset(edge, r);
    const seats = span > 0 ? Math.floor((radians(span) * r) / shape.seatSpacing + 1e-9) + 1 : 0;
    if (seats < 1)
      throw new RangeError(
        `La fila ${i + 1} non ha spazio: allarga il settore o allontanalo dal palco.`,
      );
    return Math.min(MAX_SEATS_PER_ROW, seats);
  });
}

/**
 * Settore curvo completo. Il posto 1 di ogni fila è quello più a sinistra guardando la piantina
 * con il palco in alto; ogni posto è girato verso il centro del palco.
 */
export function arcSector(input: {
  id: string;
  label: string;
  rows: number;
  shape: VenueSectorArc;
}): { sector: VenueSector; seats: VenueMap['seats'] } {
  const rowSeats = arcRowSeats(input.shape, input.rows);
  const { shape } = input;
  const middle = (shape.start + shape.end) / 2;
  const seats: VenueMap['seats'] = [];
  rowSeats.forEach((count, i) => {
    const r = shape.radius + i * shape.rowSpacing;
    const step = (shape.seatSpacing / r) * (180 / Math.PI);
    for (let n = 0; n < count; n++) {
      const angle = middle + ((count - 1) / 2 - n) * step;
      const point = arcPoint(shape, r, angle);
      seats.push({
        seatId: venueSeatId(input.id, i + 1, n + 1),
        x: round(point.x),
        y: round(point.y),
        rotation: round(normalizeAngle(angle - 90)),
      });
    }
  });
  return {
    sector: {
      id: input.id,
      label: input.label,
      rows: input.rows,
      columns: Math.max(...rowSeats),
      rowSeats,
      shape,
    },
    seats,
  };
}

/** Aggiunge un settore curvo, per esempio una galleria dietro i settori che ci sono già. */
export function addArcSector(
  map: VenueMap,
  input: { id: string; label: string; rows: number; shape: VenueSectorArc },
): VenueMap {
  if (map.sectors?.some((s) => s.id === input.id))
    throw new RangeError('Esiste già un settore con questo codice.');
  const built = arcSector(input);
  return fitMap({
    ...map,
    sectors: [...(map.sectors ?? []), built.sector],
    seats: [...map.seats, ...built.seats],
  });
}

/**
 * Dove mettere un settore curvo nuovo: stesso centro dei settori curvi che ci sono (o il centro
 * del palco), subito dietro l'ultimo, con un corridoio in mezzo.
 */
export function nextArcShape(map: VenueMap): VenueSectorArc {
  const arcs = (map.sectors ?? []).filter(
    (s): s is VenueSector & { shape: VenueSectorArc } => !!s.shape,
  );
  const stage = map.features.find((feature) => feature.kind === 'stage');
  const centre = arcs[0]?.shape ?? {
    cx: stage ? stage.x + stage.width / 2 : map.width / 2,
    cy: stage ? stage.y : 40,
  };
  const behind = arcs
    .filter((s) => s.shape.cx === centre.cx && s.shape.cy === centre.cy)
    .map((s) => arcLastRowRadius(s.shape, s.rows) + SECTOR_MARGIN * 2 + SECTOR_AISLE);
  const stageDepth = stage ? stage.height + SECTOR_MARGIN * 2 + SECTOR_AISLE : 0;
  const radius = Math.ceil(Math.max(300, stageDepth, ...behind) / 10) * 10;
  return {
    kind: 'arc',
    cx: centre.cx,
    cy: centre.cy,
    radius,
    start: 50,
    end: 130,
    rowSpacing: ARC_ROW_SPACING,
    seatSpacing: ARC_SEAT_SPACING,
  };
}

/**
 * Sposta un settore (posti e forma). Il settore non esce a sinistra o in alto; a destra e in
 * basso la piantina si allarga.
 */
export function moveSector(map: VenueMap, id: string, dx: number, dy: number): VenueMap {
  if (![dx, dy].every(Number.isFinite)) throw new RangeError('Spostamento non valido.');
  const outline = sectorOutlines(map).get(id);
  if (!outline) throw new RangeError('Settore non trovato.');
  // Interi, così gli arrotondamenti non portano la forma appena oltre il bordo.
  const x = Math.max(dx, Math.min(0, -Math.floor(outline.bounds.x)));
  const y = Math.max(dy, Math.min(0, -Math.floor(outline.bounds.y)));
  if (!x && !y) return map;
  return fitMap({
    ...map,
    sectors: (map.sectors ?? []).map((s) =>
      s.id === id && s.shape
        ? { ...s, shape: { ...s.shape, cx: round(s.shape.cx + x), cy: round(s.shape.cy + y) } }
        : s,
    ),
    seats: map.seats.map((seat) =>
      seatSector(seat.seatId) === id
        ? { ...seat, x: round(seat.x + x), y: round(seat.y + y) }
        : seat,
    ),
  });
}

/**
 * Ruota un settore. Un settore curvo gira attorno al centro del palco, restando rivolto verso di
 * esso; un settore a griglia gira attorno al proprio centro.
 */
export function rotateSector(map: VenueMap, id: string, degrees: number): VenueMap {
  const sector = map.sectors?.find((s) => s.id === id);
  if (!sector) throw new RangeError('Settore non trovato.');
  if (!sector.shape) return rotateSeats(map, sectorSeatIds(map, id), degrees);
  const turn = normalizeAngle(sector.shape.start + degrees) - sector.shape.start;
  return rebuildSector(map, {
    ...sector,
    shape: { ...sector.shape, start: sector.shape.start + turn, end: sector.shape.end + turn },
  });
}

/**
 * Sala ad anfiteatro: palco curvo in alto e tre settori curvi attorno, a sinistra (100), al
 * centro (200) e a destra (300). Le file sono archi attorno al palco.
 */
export function createTheaterMap(): VenueMap {
  const centre = { cx: 820, cy: 40 };
  const shape = (start: number, end: number): VenueSectorArc => ({
    kind: 'arc',
    ...centre,
    radius: 300,
    start,
    end,
    rowSpacing: ARC_ROW_SPACING,
    seatSpacing: ARC_SEAT_SPACING,
  });
  const parts = [
    arcSector({ id: 'A', label: '100', rows: 12, shape: shape(130, 170) }),
    arcSector({ id: 'B', label: '200', rows: 12, shape: shape(50, 130) }),
    arcSector({ id: 'C', label: '300', rows: 12, shape: shape(10, 50) }),
  ];
  return fitMap({
    version: 1,
    width: 240,
    height: 240,
    sectors: parts.map((part) => part.sector),
    seats: parts.flatMap((part) => part.seats),
    features: [
      {
        id: 'stage',
        kind: 'stage',
        label: 'Palco',
        x: centre.cx - 230,
        y: centre.cy,
        width: 460,
        height: 150,
        shape: 'curved',
      },
    ],
  });
}
