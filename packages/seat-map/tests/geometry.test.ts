import { describe, expect, it } from 'vitest';
import {
  pointInOutline,
  seatRadius,
  seatsInRow,
  sectorBounds,
  sectorOutlines,
  sectorSeatCount,
  venueMapSchema,
  type VenueMap,
} from '@eventflow/event-contracts';
import {
  addArcSector,
  addSector,
  arcSector,
  createTheaterMap,
  moveSector,
  nextArcShape,
  rotateSector,
  createSectorMap,
  fitRect,
  hitSector,
  nextSectorId,
  rebuildSector,
  removeSector,
  sectorSeatIds,
  toSectorMap,
  createGridMap,
  fitViewport,
  hitSeat,
  moveSeats,
  rotateSeats,
  screenToWorld,
  seatsInRect,
  worldToScreen,
  zoomViewport,
} from '../src/geometry.js';

describe('venue map geometry', () => {
  it('generates valid stable grids at the 1000-seat limit without stage collisions', () => {
    const map = createGridMap(20, 50);
    expect(venueMapSchema.safeParse(map).success).toBe(true);
    expect(map.seats).toHaveLength(1000);
    expect(map.seats[0]?.seatId).toBe('r1-s1');
    expect(map.seats[999]?.seatId).toBe('r20-s50');
    expect(createGridMap(1, 1).seats[0]?.seatId).toBe('r1-s1');
    expect(venueMapSchema.safeParse(createGridMap(1, 1)).success).toBe(true);
    expect(() => createGridMap(21, 50)).toThrow(RangeError);
    expect(() => createGridMap(0, 4)).toThrow(RangeError);
    expect(() => createGridMap(1, 100)).toThrow(RangeError);
    expect(() => createGridMap(51, 1)).toThrow(RangeError);
    expect(() => createGridMap(1, 51)).toThrow(RangeError);
    expect(() => createGridMap(1.5, 4)).toThrow(RangeError);
  });
  it('snaps a common delta and preserves offsets at edges without mutating input', () => {
    const map = createGridMap(2, 3),
      original = structuredClone(map);
    const moved = moveSeats(map, ['r1-s1', 'r1-s2'], 16, 24);
    expect(moved.seats[0]?.x).toBe(map.seats[0]!.x + 20);
    expect(moved.seats[1]?.y).toBe(map.seats[1]!.y + 20);
    expect(moved.seats[2]).toBe(map.seats[2]);
    const clipped = moveSeats(map, ['r1-s1', 'r1-s2'], -10000, -10000);
    expect(clipped.seats[0]?.x).toBe(14);
    expect(clipped.seats[0]?.y).toBe(14);
    expect(clipped.seats[1]!.x - clipped.seats[0]!.x).toBe(40);
    expect(map).toEqual(original);
    expect(moveSeats(map, [], 20, 20)).toBe(map);
    expect(() => moveSeats(map, ['r1-s1'], NaN, 1)).toThrow(RangeError);
    expect(() => moveSeats(map, ['r1-s1'], 1, 1, -1)).toThrow(RangeError);
  });
  it('wraps chair orientation consistently and rotates groups without distorting spacing', () => {
    const map = createGridMap(1, 2);
    const result = rotateSeats(rotateSeats(map, ['r1-s1'], 170), ['r1-s1'], 30);
    expect(result.seats[0]).toEqual({ ...map.seats[0], rotation: -160 });
    expect(rotateSeats(result, ['r1-s1'], -580).seats[0]?.rotation).toBe(-20);
    expect(result.seats[1]).toBe(map.seats[1]);
    const group = rotateSeats(map, ['r1-s1', 'r1-s2'], 90);
    expect(group.seats[0]!.x).toBeCloseTo((map.seats[0]!.x + map.seats[1]!.x) / 2);
    expect(group.seats[0]!.y).toBeCloseTo(map.seats[0]!.y - 20);
    expect(group.seats[1]!.y).toBeCloseTo(map.seats[1]!.y + 20);
    expect(
      Math.hypot(group.seats[0]!.x - group.seats[1]!.x, group.seats[0]!.y - group.seats[1]!.y),
    ).toBeCloseTo(40);
    expect(group.seats.map((s) => s.seatId)).toEqual(map.seats.map((s) => s.seatId));
    expect(() => rotateSeats(map, [], Infinity)).toThrow(RangeError);
  });
  it('selects centres in world space in either rectangle direction and hit-tests seat radius', () => {
    const map = createGridMap(2, 3);
    const first = map.seats[0]!;
    expect(seatsInRect(map, { x: first.x, y: first.y, width: 40, height: 0 })).toEqual([
      'r1-s1',
      'r1-s2',
    ]);
    expect(seatsInRect(map, { x: first.x + 40, y: first.y + 40, width: -40, height: -40 })).toEqual(
      ['r1-s1', 'r1-s2', 'r2-s1', 'r2-s2'],
    );
    expect(hitSeat(map, { x: first.x + 14, y: first.y })).toBe(first.seatId);
    expect(hitSeat(map, { x: first.x + 15, y: first.y })).toBeUndefined();
  });
  it('fits inside the viewport, round-trips coordinates and zooms around the anchor', () => {
    const map = createGridMap(20, 50),
      view = fitViewport(map, 800, 400);
    const start = worldToScreen({ x: 0, y: 0 }, view),
      end = worldToScreen({ x: map.width, y: map.height }, view);
    expect(start.x).toBeGreaterThanOrEqual(20);
    expect(start.y).toBeGreaterThanOrEqual(20);
    expect(end.x).toBeLessThanOrEqual(780);
    expect(end.y).toBeLessThanOrEqual(380);
    const point = { x: 305, y: 205 },
      world = screenToWorld(point, view),
      zoomed = zoomViewport(view, 2, point);
    expect(worldToScreen(world, zoomed).x).toBeCloseTo(point.x);
    expect(worldToScreen(world, zoomed).y).toBeCloseTo(point.y);
    expect(screenToWorld(worldToScreen(world, view), view)).toEqual(world);
    expect(zoomViewport(view, 1e9, point).scale).toBe(6);
    expect(zoomViewport(view, 1e-9, point).scale).toBe(0.01);
  });
  it('fits extreme map sizes without reversing the direction of subsequent zoom', () => {
    const anchor = { x: 90, y: 140 };
    const small = fitViewport({ width: 10000, height: 10000 }, 180, 280);
    const large = fitViewport({ width: 200, height: 200 }, 5000, 5000);
    expect(zoomViewport(small, 0.8, anchor).scale).toBeLessThan(small.scale);
    expect(zoomViewport(large, 1.25, anchor).scale).toBeGreaterThanOrEqual(large.scale);
    expect(worldToScreen({ x: 10000, y: 10000 }, small).x).toBeLessThanOrEqual(160);
  });
});

describe('sectors', () => {
  const sector = (id: string, rows = 3, columns = 4) => ({
    id,
    label: `Settore ${id}`,
    rows,
    columns,
  });
  it('creates a valid map with one block per sector and the stage above', () => {
    const map = createSectorMap([sector('A'), sector('B', 2, 2)]);
    expect(venueMapSchema.safeParse(map).success).toBe(true);
    expect(sectorSeatIds(map, 'A')).toHaveLength(12);
    expect(sectorSeatIds(map, 'B')).toEqual(['B-r1-s1', 'B-r1-s2', 'B-r2-s1', 'B-r2-s2']);
    const stage = map.features[0]!;
    for (const rect of sectorBounds(map).values())
      expect(rect.y).toBeGreaterThanOrEqual(stage.y + stage.height);
  });
  it('reaches 20,000 seats by adding sectors in free space', () => {
    let map = createSectorMap([sector('A', 50, 50)]);
    while (map.seats.length < 20_000) map = addSector(map, sector(nextSectorId(map), 50, 50));
    expect(map.sectors).toHaveLength(8);
    expect(venueMapSchema.safeParse(map).success).toBe(true);
    expect(() => addSector(map, sector('A'))).toThrow(RangeError);
  });
  it('widens the default stage with the map, but not a stage the organizer moved', () => {
    const wide = addSector(createSectorMap([sector('A', 5, 10)]), sector('B', 50, 50));
    expect(wide.features[0]).toMatchObject({ x: 30, width: wide.width - 60 });
    const start = createSectorMap([sector('A', 5, 10)]);
    const moved = { ...start, features: [{ ...start.features[0]!, x: 40, width: 100 }] };
    expect(addSector(moved, sector('B', 50, 50)).features[0]).toMatchObject({ x: 40, width: 100 });
  });
  it('rebuilds, removes and converts sectors without touching the others', () => {
    const map = createSectorMap([sector('A'), sector('B')]);
    const rebuilt = rebuildSector(map, { ...sector('A'), rows: 5, label: 'Curva Nord' });
    expect(sectorSeatIds(rebuilt, 'A')).toHaveLength(20);
    expect(rebuilt.sectors?.[0]?.label).toBe('Curva Nord');
    expect(sectorSeatIds(rebuilt, 'B')).toEqual(sectorSeatIds(map, 'B'));
    expect(sectorBounds(rebuilt).get('A')?.x).toBe(sectorBounds(map).get('A')?.x);
    const removed = removeSector(map, 'A');
    expect(removed.sectors?.map((s) => s.id)).toEqual(['B']);
    expect(() => removeSector(removed, 'B')).toThrow(RangeError);
    const legacy = toSectorMap(createGridMap(2, 3), sector('A', 2, 3));
    expect(legacy.seats[0]?.seatId).toBe('A-r1-s1');
    expect(venueMapSchema.safeParse(legacy).success).toBe(true);
  });
  it('finds the clicked sector and frames it', () => {
    const map = createSectorMap([sector('A'), sector('B')]);
    const bounds = sectorBounds(map);
    const b = bounds.get('B')!;
    expect(hitSector(sectorOutlines(map), { x: b.x + 5, y: b.y + 5 })).toBe('B');
    expect(hitSector(sectorOutlines(map), { x: 1, y: 1 })).toBeUndefined();
    const view = fitRect(b, 800, 600);
    expect(view.x + b.x * view.scale).toBeGreaterThanOrEqual(0);
    expect(view.x + (b.x + b.width) * view.scale).toBeLessThanOrEqual(800 + 1e-9);
  });
});

describe('curved sectors (theater)', () => {
  const valid = (map: VenueMap) => {
    const result = venueMapSchema.safeParse(map);
    if (!result.success) throw new Error(result.error.issues[0]?.message);
    return true;
  };
  it('builds the theater: curved stage on top, sectors 100, 200 and 300 around it', () => {
    const map = createTheaterMap();
    expect(valid(map)).toBe(true);
    expect(map.sectors?.map((s) => s.label)).toEqual(['100', '200', '300']);
    expect(map.features[0]).toMatchObject({ kind: 'stage', shape: 'curved' });
    const outlines = sectorOutlines(map);
    const left = outlines.get('A')!,
      centre = outlines.get('B')!,
      right = outlines.get('C')!;
    // Settore 100 a sinistra, 200 al centro, 300 a destra, tutti sotto il palco.
    expect(left.label.x).toBeLessThan(centre.label.x);
    expect(centre.label.x).toBeLessThan(right.label.x);
    for (const outline of [left, centre, right]) expect(outline.curved).toBe(true);
    expect(centre.label.y).toBeGreaterThan(map.features[0]!.y + map.features[0]!.height);
    for (const s of map.sectors!) {
      // Le file lontane dal palco sono più lunghe.
      expect(s.rowSeats![s.rows - 1]!).toBeGreaterThan(s.rowSeats![0]!);
      expect(sectorSeatIds(map, s.id)).toHaveLength(sectorSeatCount(s));
    }
  });
  it('keeps each seat inside its curved shape, facing the stage', () => {
    const map = createTheaterMap();
    const outlines = sectorOutlines(map);
    for (const seat of map.seats) {
      const id = seat.seatId.split('-')[0]!;
      expect(pointInOutline(outlines.get(id)!, seat)).toBe(true);
    }
    // Il posto al centro della prima fila del settore 200 guarda dritto verso il palco.
    const b = map.sectors!.find((s) => s.id === 'B')!;
    const middle = Math.ceil(seatsInRow(b, 1) / 2);
    const front = map.seats.find((s) => s.seatId === `B-r1-s${middle}`)!;
    expect(Math.abs(front.rotation)).toBeLessThan(5);
    // Il posto 1 è a sinistra guardando la piantina.
    const first = map.seats.find((s) => s.seatId === 'B-r1-s1')!;
    const last = map.seats.find((s) => s.seatId === `B-r1-s${seatsInRow(b, 1)}`)!;
    expect(first.x).toBeLessThan(last.x);
  });
  it('hits a sector inside its curve, not in the aisle or in front of the stage', () => {
    const map = createTheaterMap();
    const outlines = sectorOutlines(map);
    const shape = map.sectors![1]!.shape!;
    const at = (r: number, degrees: number) => ({
      x: shape.cx + r * Math.cos((degrees * Math.PI) / 180),
      y: shape.cy + r * Math.sin((degrees * Math.PI) / 180),
    });
    expect(hitSector(outlines, at(500, 90))).toBe('B');
    expect(hitSector(outlines, at(500, 150))).toBe('A');
    expect(hitSector(outlines, at(500, 30))).toBe('C');
    // Il corridoio tra 200 e 300 e lo spazio davanti al palco non sono di nessuno.
    expect(hitSector(outlines, at(500, 50))).toBeUndefined();
    expect(hitSector(outlines, at(200, 90))).toBeUndefined();
    // Nel riquadro di B ma fuori dalla curva: prima la forma, poi il riquadro.
    const box = outlines.get('B')!.bounds;
    expect(hitSector(outlines, { x: box.x + 2, y: box.y + box.height - 2 })).toBeUndefined();
  });
  it('rejects overlapping curves and seats outside their curve', () => {
    const map = createTheaterMap();
    const wide = {
      ...map,
      sectors: map.sectors!.map((s) =>
        s.id === 'B' ? { ...s, shape: { ...s.shape!, start: 40 } } : s,
      ),
    };
    expect(venueMapSchema.safeParse(wide).error?.issues[0]?.message).toMatch(/si sovrappongono/);
    const outside = {
      ...map,
      seats: map.seats.map((seat) =>
        seat.seatId === 'B-r1-s1' ? { ...seat, y: seat.y - 120 } : seat,
      ),
    };
    expect(venueMapSchema.safeParse(outside).error?.issues[0]?.message).toMatch(/forma/);
    const rows = {
      ...map,
      sectors: map.sectors!.map((s) => (s.id === 'B' ? { ...s, rowSeats: [3] } : s)),
    };
    expect(venueMapSchema.safeParse(rows).success).toBe(false);
    const extra = {
      ...map,
      seats: [
        ...map.seats,
        { seatId: `A-r1-s${seatsInRow(map.sectors![0]!, 1) + 1}`, x: 15, y: 900, rotation: 0 },
      ],
    };
    expect(venueMapSchema.safeParse(extra).success).toBe(false);
  });
  it('moves, turns around the stage and rebuilds a curved sector', () => {
    const map = createTheaterMap();
    const moved = moveSector(map, 'B', 40, 80);
    expect(valid(moved)).toBe(true);
    expect(moved.sectors![1]!.shape).toMatchObject({ cx: 860, cy: 120 });
    // Spostare tutto a sinistra oltre il bordo non porta il settore fuori dalla sala.
    const left = moveSector(map, 'A', -2000, 0);
    expect(sectorBounds(left).get('A')!.x).toBeGreaterThanOrEqual(0);
    const turned = rotateSector(map, 'C', -15);
    expect(turned.sectors![2]!.shape).toMatchObject({ start: -5, end: 35 });
    expect(valid(turned)).toBe(true);
    const deeper = rebuildSector(map, { ...map.sectors![1]!, rows: 15, label: 'Platea' });
    expect(valid(deeper)).toBe(true);
    expect(deeper.sectors![1]).toMatchObject({ rows: 15, label: 'Platea' });
    expect(sectorSeatIds(deeper, 'B')).toHaveLength(sectorSeatCount(deeper.sectors![1]!));
    expect(sectorSeatIds(deeper, 'A')).toEqual(sectorSeatIds(map, 'A'));
    expect(() =>
      rebuildSector(map, { ...map.sectors![1]!, shape: { ...map.sectors![1]!.shape!, end: 40 } }),
    ).toThrow(RangeError);
  });
  it('adds a gallery behind the theater and keeps the venue valid', () => {
    const map = createTheaterMap();
    const shape = nextArcShape(map);
    expect(shape.radius).toBeGreaterThan(map.sectors![1]!.shape!.radius + 11 * 40);
    const gallery = addArcSector(map, { id: 'D', label: 'Galleria', rows: 4, shape });
    expect(valid(gallery)).toBe(true);
    expect(gallery.height).toBeGreaterThan(map.height);
    expect(() => addArcSector(gallery, { id: 'D', label: 'Bis', rows: 1, shape })).toThrow(
      RangeError,
    );
  });
  it('places seats one seat apart along every curved row', () => {
    const { seats, sector: s } = arcSector({
      id: 'T',
      label: 'Prova',
      rows: 50,
      shape: {
        kind: 'arc',
        cx: 3000,
        cy: 100,
        radius: 300,
        start: 20,
        end: 160,
        rowSpacing: 40,
        seatSpacing: 36,
      },
    });
    expect(Math.max(...s.rowSeats!)).toBeLessThanOrEqual(50);
    for (let i = 1; i < seats.length; i++) {
      const a = seats[i - 1]!,
        b = seats[i]!;
      if (a.seatId.split('-s')[0] === b.seatId.split('-s')[0])
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(seatRadius * 2);
    }
  });
});
