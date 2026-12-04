import { describe, expect, it } from 'vitest';
import {
  outlinesOverlap,
  seatLabel,
  seatsInRow,
  sectorBounds,
  sectorOutlines,
  sectorSeatCount,
  sectorTitle,
  venueMapSchema,
  venueSeatIdSchema,
  type VenueMap,
} from '../src/seat-map';

const map = (): VenueMap => ({
  version: 1,
  width: 400,
  height: 300,
  seats: [
    { seatId: 'r1-s1', x: 80, y: 140, rotation: 0 },
    { seatId: 'r1-s2', x: 120, y: 140, rotation: 0 },
  ],
  features: [{ id: 'stage', kind: 'stage', label: 'Palco', x: 80, y: 20, width: 200, height: 60 }],
});
describe('venue map transport validation', () => {
  it('accepts stable identities and touching seat boundaries', () => {
    const value = map();
    value.seats[1]!.x = 108;
    expect(venueMapSchema.parse(value)).toEqual(value);
  });
  it.each([
    'duplicate',
    'overlap',
    'boundary',
    'nonfinite',
    'feature',
    'feature-id',
    'stage-overlap',
    'version',
  ])('rejects %s before persisting geometry', (kind) => {
    const value = map();
    if (kind === 'duplicate') value.seats[1]!.seatId = 'r1-s1';
    if (kind === 'overlap') value.seats[1]!.x = 90;
    if (kind === 'boundary') value.seats[0]!.x = 2;
    if (kind === 'nonfinite') value.seats[0]!.x = NaN;
    if (kind === 'feature') value.features[0]!.width = 400;
    if (kind === 'feature-id') value.features.push({ ...value.features[0]! });
    if (kind === 'stage-overlap') value.features[0]!.y = 130;
    if (kind === 'version') Object.assign(value, { version: 2 });
    expect(venueMapSchema.safeParse(value).success).toBe(false);
  });
  it('accepts 20,000 seats split into sectors and rejects one more, quickly', () => {
    const sectors = 'ABCDEFGH'
      .split('')
      .map((id) => ({ id, label: `Settore ${id}`, rows: 50, columns: 50 }));
    const value: VenueMap = {
      version: 1,
      width: 6_900,
      height: 3_500,
      sectors,
      seats: sectors.flatMap(({ id }, index) =>
        Array.from({ length: 2_500 }, (_, seat) => {
          const row = Math.floor(seat / 50) + 1;
          const number = (seat % 50) + 1;
          return {
            seatId: `${id}-r${row}-s${number}`,
            x: (index % 4) * 1_700 + 60 + number * 30,
            y: Math.floor(index / 4) * 1_700 + 80 + row * 30,
            rotation: 0,
          };
        }),
      ),
      features: [],
    };
    const started = performance.now();
    expect(venueMapSchema.parse(value).seats).toHaveLength(20_000);
    expect(performance.now() - started).toBeLessThan(2_000);
    value.seats.push({ seatId: 'A-r1-s1', x: 15, y: 15, rotation: 0 });
    const result = venueMapSchema.safeParse(value);
    expect(result.error?.issues).toMatchObject([{ code: 'too_big', path: ['seats'] }]);
  });
  it('keeps canonical seat IDs at the row and column boundaries', () => {
    for (const seatId of ['r1-s1', 'r9-s10', 'r49-s49', 'r50-s50'])
      expect(venueSeatIdSchema.parse(seatId)).toBe(seatId);
    for (const seatId of ['r0-s1', 'r1-s0', 'r01-s1', 'r1-s01', 'r51-s1', 'r1-s51', 'r50-s50\n'])
      expect(venueSeatIdSchema.safeParse(seatId).success).toBe(false);
  });
  it('permits a sector containing seats; labels are plain text', () => {
    const value = map();
    value.features.push({
      id: 'sector',
      kind: 'sector',
      label: 'Platea',
      x: 20,
      y: 110,
      width: 200,
      height: 100,
    });
    expect(venueMapSchema.safeParse(value).success).toBe(true);
  });
  describe('sectors', () => {
    const sectorMap = (): VenueMap => ({
      version: 1,
      width: 600,
      height: 300,
      sectors: [
        { id: 'A', label: 'Tribuna Est', rows: 1, columns: 2 },
        { id: 'B', label: 'Tribuna Ovest', rows: 1, columns: 2 },
      ],
      seats: [
        { seatId: 'A-r1-s1', x: 80, y: 160, rotation: 0 },
        { seatId: 'A-r1-s2', x: 120, y: 160, rotation: 0 },
        { seatId: 'B-r1-s1', x: 400, y: 160, rotation: 0 },
        { seatId: 'B-r1-s2', x: 440, y: 160, rotation: 0 },
      ],
      features: [],
    });
    it('accepts seats that belong to their sector and derives each sector box', () => {
      const value = sectorMap();
      expect(venueMapSchema.parse(value)).toEqual(value);
      const bounds = sectorBounds(value);
      expect([...bounds.keys()]).toEqual(['A', 'B']);
      expect(bounds.get('A')).toMatchObject({ x: 42, width: 116 });
    });
    it.each([
      'no-sector',
      'unknown',
      'outside-grid',
      'overlap',
      'duplicate-sector',
      'legacy-with-sector',
    ])('rejects %s', (kind) => {
      const value = sectorMap();
      if (kind === 'no-sector') value.seats[0]!.seatId = 'r1-s1';
      if (kind === 'unknown') value.seats[0]!.seatId = 'C-r1-s1';
      if (kind === 'outside-grid') value.seats[0]!.seatId = 'A-r2-s1';
      if (kind === 'overlap') value.seats[2]!.x = 160;
      if (kind === 'duplicate-sector') value.sectors!.push({ ...value.sectors![0]! });
      if (kind === 'legacy-with-sector') delete value.sectors;
      expect(venueMapSchema.safeParse(value).success).toBe(false);
    });
  });
  describe('curved sectors and stage', () => {
    it('counts seats row by row and names sectors once', () => {
      const sector = { rows: 3, columns: 9, rowSeats: [5, 7, 9] };
      expect(seatsInRow(sector, 2)).toBe(7);
      expect(sectorSeatCount(sector)).toBe(21);
      expect(sectorSeatCount({ rows: 3, columns: 9 })).toBe(27);
      expect(sectorTitle('100')).toBe('Settore 100');
      expect(sectorTitle('Settore A')).toBe('Settore A');
      expect(seatLabel({ sectorName: 'Settore A', row: 1, number: 2 })).toBe(
        'Settore A · Fila 1, posto 2',
      );
    });
    it('treats a curved stage as a half ellipse, not as its whole box', () => {
      const value = map();
      value.features[0] = {
        ...value.features[0]!,
        x: 40,
        width: 200,
        height: 100,
        shape: 'curved',
      };
      // In basso a destra del riquadro, fuori dalla curva.
      value.seats = [{ seatId: 'r1-s1', x: 225, y: 100, rotation: 0 }];
      expect(venueMapSchema.safeParse(value).success).toBe(true);
      value.seats = [{ seatId: 'r1-s1', x: 140, y: 100, rotation: 0 }];
      expect(venueMapSchema.safeParse(value).success).toBe(false);
    });
    it('lets touching shapes be, but catches overlapping ones in any direction', () => {
      const rect = (x: number, y: number, size = 100) => ({
        points: [
          { x, y },
          { x: x + size, y },
          { x: x + size, y: y + size },
          { x, y: y + size },
        ],
        bounds: { x, y, width: size, height: size },
        label: { x: x + size / 2, y: y + size / 2 },
        curved: true,
      });
      expect(outlinesOverlap(rect(0, 0), rect(100, 0))).toBe(false);
      expect(outlinesOverlap(rect(0, 0), rect(0, 50))).toBe(true);
      expect(outlinesOverlap(rect(0, 0), rect(50, 50))).toBe(true);
      expect(outlinesOverlap(rect(0, 0, 300), rect(100, 100))).toBe(true);
      expect(outlinesOverlap(rect(0, 0), rect(300, 0))).toBe(false);
    });
    it('keeps the old boxes for straight sectors', () => {
      const value: VenueMap = {
        version: 1,
        width: 600,
        height: 300,
        sectors: [{ id: 'A', label: 'Tribuna', rows: 1, columns: 2 }],
        seats: [
          { seatId: 'A-r1-s1', x: 80, y: 160, rotation: 0 },
          { seatId: 'A-r1-s2', x: 120, y: 160, rotation: 0 },
        ],
        features: [],
      };
      expect(sectorOutlines(value).get('A')).toMatchObject({
        curved: false,
        bounds: sectorBounds(value).get('A'),
      });
    });
  });
});
