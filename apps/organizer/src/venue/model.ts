import type { Schemas } from '../api';
import type { MapSeat } from '@eventflow/seat-map';
import { parseVenueSeatId, seatsInRow, venueSeatId } from '@eventflow/event-contracts';

export type Layout = NonNullable<Schemas['EventConfiguration']['layout']>;
export type Category = { id: string; name: string; price: string };
export type History = { past: Layout[]; future: Layout[] };
export const emptyHistory = (): History => ({ past: [], future: [] });
export function remember(history: History, current: Layout): History {
  return { past: [...history.past.slice(-29), current], future: [] };
}
export function travel(history: History, current: Layout, direction: 'undo' | 'redo') {
  const source = direction === 'undo' ? history.past : history.future;
  const value = source.at(-1);
  if (!value) return null;
  return {
    value,
    history:
      direction === 'undo'
        ? { past: source.slice(0, -1), future: [...history.future, current] }
        : { past: [...history.past, current], future: source.slice(0, -1) },
  };
}
/** File e posti per fila del settore del posto (o della sala senza settori). */
function gridOf(layout: Layout, sectorId: string | undefined) {
  const sectors = layout.map?.sectors ?? [];
  if (!sectors.length) return sectorId ? undefined : { rows: layout.rows, columns: layout.columns };
  return sectorId ? sectors.find((sector) => sector.id === sectorId) : undefined;
}
export function changeSeats(
  layout: Layout,
  ids: string[],
  patch: { categoryId?: string; disabled?: boolean },
): Layout {
  const changes = new Map(
    layout.overrides.map((seat) => [venueSeatId(seat.sectorId, seat.row, seat.number), seat]),
  );
  for (const id of ids) {
    const position = parseVenueSeatId(id);
    if (!position) continue;
    const grid = gridOf(layout, position.sectorId);
    if (!grid || position.row > grid.rows || position.number > seatsInRow(grid, position.row))
      continue;
    changes.set(id, {
      ...(position.sectorId ? { sectorId: position.sectorId } : {}),
      row: position.row,
      number: position.number,
      categoryId: layout.defaultCategoryId,
      disabled: false,
      ...changes.get(id),
      ...patch,
    });
  }
  return { ...layout, overrides: [...changes.values()] };
}
export function editorSeats(layout: Layout, categories: Category[]): MapSeat[] {
  const changes = new Map(
    layout.overrides.map((seat) => [venueSeatId(seat.sectorId, seat.row, seat.number), seat]),
  );
  const prices = new Map(
    categories.map((category) => {
      const price = Number(category.price.replace(',', '.'));
      return [
        category.id,
        { name: category.name, priceMinor: Number.isFinite(price) ? Math.round(price * 100) : 0 },
      ];
    }),
  );
  const sectorNames = new Map(layout.map?.sectors?.map((sector) => [sector.id, sector.label]));
  return (layout.map?.seats ?? []).map((position) => {
    const change = changes.get(position.seatId);
    const place = parseVenueSeatId(position.seatId);
    const categoryId = change?.categoryId ?? layout.defaultCategoryId;
    const category = prices.get(categoryId);
    const sectorName = place?.sectorId ? sectorNames.get(place.sectorId) : undefined;
    return {
      seatId: position.seatId,
      ...(sectorName ? { sectorName } : {}),
      row: place?.row ?? 0,
      number: place?.number ?? 0,
      categoryId,
      categoryName: category?.name ?? 'Senza categoria',
      priceMinor: category?.priceMinor ?? 0,
      state: change?.disabled ? 'DISATTIVATO' : 'LIBERO',
    };
  });
}
