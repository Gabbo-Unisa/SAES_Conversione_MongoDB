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
/** Distanza tra i posti e il bordo della forma di un settore. */
export const SECTOR_MARGIN = seatRadius + SECTOR_PADDING;
/** Corridoio tra le forme di due settori curvi vicini. */
export const SECTOR_AISLE = 20;
/** Settori curvi: ampiezza massima in gradi, distanza minima della prima fila dal centro. */
export const MAX_SECTOR_ARC_DEGREES = 300;
export const MIN_SECTOR_ARC_RADIUS = 60;
export const MAX_SECTOR_ARC_SPACING = 200;

/** Codice breve del settore, che entra nel codice del posto: per esempio "A" o "T1". */
export const sectorIdPattern = /^[A-Z][A-Z0-9]{0,3}$/;
const seatIdPattern = /^(?:([A-Z][A-Z0-9]{0,3})-)?r([1-9]\d*)-s([1-9]\d*)$/;

export type VenueSeatPosition = { sectorId?: string; row: number; number: number };
export type VenuePoint = { x: number; y: number };

/**
 * Settore curvo: le file sono archi con lo stesso centro (di solito il centro del palco), una
 * dietro l'altra. Gli angoli sono in gradi: 0 a destra del centro, 90 sotto, 180 a sinistra.
 */
export type VenueSectorArc = {
  kind: 'arc';
  cx: number;
  cy: number;
  /** Distanza della prima fila dal centro. */
  radius: number;
  /** Bordi del settore: i posti restano tra i due angoli, lasciando il corridoio. */
  start: number;
  end: number;
  /** Distanza tra due file vicine. */
  rowSpacing: number;
  /** Distanza tra due posti vicini della stessa fila. */
  seatSpacing: number;
};

export type VenueSector = {
  id: string;
  label: string;
  rows: number;
  /** Posti della fila più lunga. */
  columns: number;
  /** Posti di ogni fila, dalla prima. Senza, ogni fila ha `columns` posti. */
  rowSeats?: number[];
  /** Forma curva. Senza, il settore è una griglia di file dritte. */
  shape?: VenueSectorArc;
};

export type VenueFeature = {
  id: string;
  kind: 'stage' | 'sector' | 'aisle';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** "curved": lato dritto in alto e lato curvo verso il pubblico, come un palco di teatro. */
  shape?: 'rect' | 'curved';
};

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

// Accetta anche i tipi ricavati da Zod, dove i campi facoltativi possono valere undefined.
type SectorRows = { rows: number; columns: number; rowSeats?: readonly number[] | undefined };

/** Posti della fila `row` (contando da 1) di un settore. */
export function seatsInRow(sector: Pick<SectorRows, 'columns' | 'rowSeats'>, row: number) {
  return sector.rowSeats?.[row - 1] ?? sector.columns;
}

/** Posti di un settore, sommando le file. */
export function sectorSeatCount(sector: SectorRows) {
  return sector.rowSeats
    ? sector.rowSeats.reduce((sum, seats) => sum + seats, 0)
    : sector.rows * sector.columns;
}

/** "Settore 100"; un nome che comincia già con "Settore" resta com'è. */
export function sectorTitle(label: string) {
  const name = label.trim();
  return /^settore\b/i.test(name) ? name : `Settore ${name}`;
}

/**
 * "Settore Tribuna Est · Fila 3, posto 12", oppure "Fila 3, posto 12" nelle sale senza settori.
 * I biglietti di una categoria senza posti numerati non hanno un posto da mostrare.
 */
export function seatLabel(seat: {
  sectorName?: string | null;
  row: number;
  number: number;
  unnumbered?: boolean | null;
}) {
  if (seat.unnumbered) return 'Posto non numerato';
  const place = `Fila ${seat.row}, posto ${seat.number}`;
  return seat.sectorName ? `${sectorTitle(seat.sectorName)} · ${place}` : place;
}

export const venueSeatIdSchema = z
  .string()
  .refine(
    (seatId) => parseVenueSeatId(seatId) !== undefined,
    'Identificativo del posto non valido.',
  );

export type SectorRect = { x: number; y: number; width: number; height: number };

/**
 * Forma di un settore nella mappa generale: il poligono che avvolge i suoi posti, il riquadro
 * che lo contiene e il punto dove scrivere il nome.
 */
export type SectorOutline = {
  points: VenuePoint[];
  bounds: SectorRect;
  label: VenuePoint;
  curved: boolean;
};

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Punto a distanza `r` dal centro dell'arco, nella direzione `degrees`. */
export function arcPoint(shape: { cx: number; cy: number }, r: number, degrees: number) {
  return {
    x: shape.cx + r * Math.cos(radians(degrees)),
    y: shape.cy + r * Math.sin(radians(degrees)),
  };
}

/**
 * Di quanti gradi si sposta, sull'arco di raggio `r`, un punto che deve stare a `distance` dal
 * bordo dritto del settore. Così il corridoio tra due settori ha la stessa larghezza in ogni fila.
 */
export function arcEdgeOffset(distance: number, r: number) {
  return (Math.asin(Math.min(1, distance / r)) * 180) / Math.PI;
}

/** Raggio dell'ultima fila di un settore curvo. */
export function arcLastRowRadius(shape: VenueSectorArc, rows: number) {
  return shape.radius + (rows - 1) * shape.rowSpacing;
}

function validArc(sector: VenueSector): sector is VenueSector & { shape: VenueSectorArc } {
  const shape = sector.shape;
  return (
    !!shape &&
    shape.end > shape.start &&
    shape.end - shape.start <= MAX_SECTOR_ARC_DEGREES &&
    shape.radius - SECTOR_MARGIN > SECTOR_AISLE / 2
  );
}

function arcPoints(
  shape: VenueSectorArc,
  r: number,
  from: number,
  to: number,
  points: VenuePoint[],
) {
  const steps = Math.min(90, Math.max(2, Math.ceil(Math.abs(to - from) / 4)));
  for (let i = 0; i <= steps; i++)
    points.push(arcPoint(shape, r, from + ((to - from) * i) / steps));
}

function boundsOf(points: readonly VenuePoint[]): SectorRect {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Forma di un settore curvo: arco esterno, bordo dritto, arco interno, bordo dritto. I bordi
 * dritti sono paralleli ai raggi dei due angoli, a mezzo corridoio di distanza.
 */
function arcOutline(sector: VenueSector & { shape: VenueSectorArc }): SectorOutline {
  const { shape } = sector;
  const inner = shape.radius - SECTOR_MARGIN;
  const outer = arcLastRowRadius(shape, sector.rows) + SECTOR_MARGIN;
  const half = SECTOR_AISLE / 2;
  const points: VenuePoint[] = [];
  arcPoints(
    shape,
    outer,
    shape.start + arcEdgeOffset(half, outer),
    shape.end - arcEdgeOffset(half, outer),
    points,
  );
  arcPoints(
    shape,
    inner,
    shape.end - arcEdgeOffset(half, inner),
    shape.start + arcEdgeOffset(half, inner),
    points,
  );
  return {
    points,
    bounds: boundsOf(points),
    label: arcPoint(shape, (inner + outer) / 2, (shape.start + shape.end) / 2),
    curved: true,
  };
}

/**
 * Forma di ogni settore. Un settore curvo segue i suoi archi; un settore a griglia è il
 * rettangolo che racchiude i suoi posti, con un margine e lo spazio per il nome in alto. Le forme
 * si ricavano dai dati, quindi seguono il settore quando l'organizzatore lo sposta.
 */
export function sectorOutlines(map: {
  sectors?: readonly VenueSector[] | undefined;
  seats: readonly { seatId: string; x: number; y: number }[];
}): Map<string, SectorOutline> {
  const curved = new Map<string, VenueSector & { shape: VenueSectorArc }>();
  for (const sector of map.sectors ?? []) if (validArc(sector)) curved.set(sector.id, sector);
  const limits = new Map<string, { minX: number; minY: number; maxX: number; maxY: number }>();
  for (const seat of map.seats) {
    const sector = seatSector(seat.seatId);
    if (!sector || curved.has(sector)) continue;
    const current = limits.get(sector);
    if (!current) limits.set(sector, { minX: seat.x, minY: seat.y, maxX: seat.x, maxY: seat.y });
    else {
      current.minX = Math.min(current.minX, seat.x);
      current.minY = Math.min(current.minY, seat.y);
      current.maxX = Math.max(current.maxX, seat.x);
      current.maxY = Math.max(current.maxY, seat.y);
    }
  }
  const grid = (id: string): SectorOutline | undefined => {
    const limit = limits.get(id);
    if (!limit) return undefined;
    const rect = {
      x: limit.minX - SECTOR_MARGIN,
      y: limit.minY - SECTOR_MARGIN - SECTOR_LABEL_SPACE,
      width: limit.maxX - limit.minX + SECTOR_MARGIN * 2,
      height: limit.maxY - limit.minY + SECTOR_MARGIN * 2 + SECTOR_LABEL_SPACE,
    };
    return {
      points: [
        { x: rect.x, y: rect.y },
        { x: rect.x + rect.width, y: rect.y },
        { x: rect.x + rect.width, y: rect.y + rect.height },
        { x: rect.x, y: rect.y + rect.height },
      ],
      bounds: rect,
      label: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      curved: false,
    };
  };
  const outlines = new Map<string, SectorOutline>();
  // Nell'ordine dei settori; poi gli eventuali settori che compaiono solo nei posti.
  for (const id of [...(map.sectors ?? []).map((sector) => sector.id), ...limits.keys()]) {
    if (outlines.has(id)) continue;
    const arc = curved.get(id);
    const outline = arc ? arcOutline(arc) : grid(id);
    if (outline) outlines.set(id, outline);
  }
  return outlines;
}

/** Riquadro di ogni settore: contiene la sua forma. Serve per inquadrarlo. */
export function sectorBounds(map: {
  sectors?: readonly VenueSector[] | undefined;
  seats: readonly { seatId: string; x: number; y: number }[];
}) {
  const bounds = new Map<string, SectorRect>();
  for (const [id, outline] of sectorOutlines(map)) bounds.set(id, outline.bounds);
  return bounds;
}

const insideBox = (point: VenuePoint, box: SectorRect) =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

function insidePolygon(point: VenuePoint, polygon: readonly VenuePoint[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!,
      b = polygon[j]!;
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

/** Il punto cade dentro la forma del settore? */
export function pointInOutline(outline: SectorOutline, point: VenuePoint) {
  return insideBox(point, outline.bounds) && insidePolygon(point, outline.points);
}

function segmentDistance(point: VenuePoint, a: VenuePoint, b: VenuePoint) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length
    ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length))
    : 0;
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/** Dentro la forma e non sul suo bordo: due forme che si toccano non si sovrappongono. */
function strictlyInside(point: VenuePoint, outline: SectorOutline) {
  if (!pointInOutline(outline, point)) return false;
  const points = outline.points;
  for (let i = 0; i < points.length; i++)
    if (segmentDistance(point, points[i]!, points[(i + 1) % points.length]!) < 0.5) return false;
  return true;
}

const cross = (o: VenuePoint, a: VenuePoint, b: VenuePoint) =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Due lati si attraversano davvero (non basta che si tocchino). */
function edgesCross(p: readonly VenuePoint[], q: readonly VenuePoint[]) {
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!,
      b = p[(i + 1) % p.length]!;
    for (let j = 0; j < q.length; j++) {
      const c = q[j]!,
        d = q[(j + 1) % q.length]!;
      if (
        Math.max(a.x, b.x) <= Math.min(c.x, d.x) ||
        Math.max(c.x, d.x) <= Math.min(a.x, b.x) ||
        Math.max(a.y, b.y) <= Math.min(c.y, d.y) ||
        Math.max(c.y, d.y) <= Math.min(a.y, b.y)
      )
        continue;
      const tolerance = 1e-9 * Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(d.x - c.x, d.y - c.y);
      const d1 = cross(c, d, a),
        d2 = cross(c, d, b),
        d3 = cross(a, b, c),
        d4 = cross(a, b, d);
      if (
        ((d1 > tolerance && d2 < -tolerance) || (d1 < -tolerance && d2 > tolerance)) &&
        ((d3 > tolerance && d4 < -tolerance) || (d3 < -tolerance && d4 > tolerance))
      )
        return true;
    }
  }
  return false;
}

/** Le forme di due settori si sovrappongono? Toccarsi lungo un bordo è permesso. */
export function outlinesOverlap(a: SectorOutline, b: SectorOutline) {
  const x = a.bounds,
    y = b.bounds;
  const boxes =
    x.x < y.x + y.width && y.x < x.x + x.width && x.y < y.y + y.height && y.y < x.y + x.height;
  if (!boxes) return false;
  // Due griglie sono rettangoli allineati agli assi: basta il confronto dei riquadri.
  if (!a.curved && !b.curved) return true;
  if (edgesCross(a.points, b.points)) return true;
  const probes = (outline: SectorOutline) =>
    outline.points.flatMap((point, i) => {
      const next = outline.points[(i + 1) % outline.points.length]!;
      return [point, { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }];
    });
  return (
    probes(a).some((point) => strictlyInside(point, b)) ||
    probes(b).some((point) => strictlyInside(point, a))
  );
}

/** Punti del palco curvo: lato dritto in alto, mezza ellisse verso il basso. */
export function curvedFeaturePoints(feature: Pick<VenueFeature, 'x' | 'y' | 'width' | 'height'>) {
  const points: VenuePoint[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const angle = (Math.PI * i) / steps;
    points.push({
      x: feature.x + feature.width / 2 + (feature.width / 2) * Math.cos(angle),
      y: feature.y + feature.height * Math.sin(angle),
    });
  }
  return points;
}

function featureTouchesSeat(feature: VenueFeature, seat: { x: number; y: number }) {
  const inBox =
    seat.x + seatRadius > feature.x &&
    seat.x - seatRadius < feature.x + feature.width &&
    seat.y + seatRadius > feature.y &&
    seat.y - seatRadius < feature.y + feature.height;
  if (!inBox || feature.shape !== 'curved') return inBox;
  // Palco curvo: conta la mezza ellisse, allargata del raggio del posto.
  const rx = feature.width / 2 + seatRadius,
    ry = feature.height + seatRadius;
  const dx = seat.x - (feature.x + feature.width / 2),
    dy = seat.y - feature.y;
  return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) < 1;
}

const coordinate = z.number().finite().min(MIN_VENUE_MAP_COORDINATE).max(MAX_VENUE_MAP_COORDINATE);
const mapDimension = z.number().finite().min(MIN_VENUE_MAP_DIMENSION).max(MAX_VENUE_MAP_DIMENSION);
const featureDimension = z
  .number()
  .finite()
  .min(MIN_VENUE_FEATURE_DIMENSION)
  .max(MAX_VENUE_FEATURE_DIMENSION);
const arcCentre = z
  .number()
  .finite()
  .min(-MAX_VENUE_MAP_COORDINATE)
  .max(2 * MAX_VENUE_MAP_COORDINATE);
const arcAngle = z.number().finite().min(-360).max(360);
const arcSpacing = z
  .number()
  .finite()
  .min(seatRadius * 2)
  .max(MAX_SECTOR_ARC_SPACING);
export const venueSectorArcSchema = z.strictObject({
  kind: z.literal('arc'),
  cx: arcCentre,
  cy: arcCentre,
  radius: z.number().finite().min(MIN_SECTOR_ARC_RADIUS).max(MAX_VENUE_MAP_DIMENSION),
  start: arcAngle,
  end: arcAngle,
  rowSpacing: arcSpacing,
  seatSpacing: arcSpacing,
});
export const venueSectorSchema = z.strictObject({
  id: z.string().regex(sectorIdPattern),
  label: z.string().trim().min(1).max(MAX_SECTOR_LABEL_LENGTH),
  rows: z.number().int().min(1).max(MAX_VENUE_ROWS),
  columns: z.number().int().min(1).max(MAX_SEATS_PER_ROW),
  rowSeats: z
    .array(z.number().int().min(1).max(MAX_SEATS_PER_ROW))
    .min(1)
    .max(MAX_VENUE_ROWS)
    .optional(),
  shape: venueSectorArcSchema.optional(),
});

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
          shape: z.enum(['rect', 'curved']).optional(),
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
      sectors.set(sector.id, sector as VenueSector);
      if (
        sector.rowSeats &&
        (sector.rowSeats.length !== sector.rows || Math.max(...sector.rowSeats) !== sector.columns)
      )
        issue(
          ['sectors', i, 'rowSeats'],
          `Le file del settore ${sector.id} non corrispondono ai suoi posti.`,
        );
      if (sector.shape && !validArc(sector as VenueSector))
        issue(
          ['sectors', i, 'shape'],
          `Il settore curvo ${sector.id} deve essere ampio da 1 a ${MAX_SECTOR_ARC_DEGREES} gradi.`,
        );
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
        else if (
          position!.row > sector.rows ||
          position!.number > seatsInRow(sector, position!.row)
        )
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
    const outlines = sectorOutlines(map as { sectors?: VenueSector[]; seats: typeof map.seats });
    map.seats.forEach((seat, i) => {
      const id = seatSector(seat.seatId);
      const outline = id && sectors.get(id)?.shape ? outlines.get(id) : undefined;
      if (outline && !pointInOutline(outline, seat))
        issue(['seats', i], 'Il posto esce dalla forma del suo settore.');
    });
    const shapes = [...outlines];
    shapes.forEach(([id, a], i) => {
      for (const [other, b] of shapes.slice(0, i))
        if (outlinesOverlap(a, b))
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
        map.seats.some((seat) => featureTouchesSeat(feature as VenueFeature, seat))
      )
        issue(['features', i], 'Il palco o un corridoio si sovrappone a un posto.');
    });
  });
// Zod scrive i campi facoltativi come "sectors?: … | undefined"; il client generato dall'OpenAPI
// no. Con exactOptionalPropertyTypes i due tipi non sarebbero compatibili.
export type VenueMap = Omit<z.infer<typeof venueMapSchema>, 'sectors' | 'features'> & {
  sectors?: VenueSector[];
  features: VenueFeature[];
};
