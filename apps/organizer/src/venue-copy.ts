import { seatsInRow, venueSeatId } from '@eventflow/event-contracts';
import type { Schemas } from './api';

type Layout = NonNullable<Schemas['EventConfiguration']['layout']>;

/**
 * Copia la disposizione dei posti di un altro evento sulle categorie di questo (UC-EVT-05, 3a).
 * Un posto la cui categoria qui non esiste non prende un'altra categoria e un altro prezzo: resta
 * senza categoria, cioè disattivato e non prenotabile, finché l'organizzatore non lo assegna
 * (UC-EVT-05, 7a). `fallbackId` serve solo come categoria formale dei posti disattivati.
 */
export function fitLayoutToCategories(
  layout: Layout,
  known: ReadonlySet<string>,
  fallbackId: string,
) {
  const sectors = layout.map?.sectors?.length
    ? layout.map.sectors
    : [{ id: undefined, rows: layout.rows, columns: layout.columns, rowSeats: undefined }];
  const changed = new Map(
    layout.overrides.map((seat) => [venueSeatId(seat.sectorId, seat.row, seat.number), seat]),
  );
  const defaultKnown = known.has(layout.defaultCategoryId);
  const overrides: Layout['overrides'] = [];
  const seen = new Set<string>();
  let withoutCategory = 0;
  for (const sector of sectors)
    for (let row = 1; row <= sector.rows; row++)
      for (let number = 1; number <= seatsInRow(sector, row); number++) {
        const key = venueSeatId(sector.id, row, number);
        const seat = changed.get(key);
        seen.add(key);
        const categoryId = seat?.categoryId ?? layout.defaultCategoryId;
        // Un posto già disattivato lo resta. Uno con una categoria sconosciuta si disattiva.
        if (seat?.disabled)
          overrides.push({ ...seat, categoryId: known.has(categoryId) ? categoryId : fallbackId });
        else if (!known.has(categoryId)) {
          withoutCategory++;
          overrides.push({
            ...(sector.id ? { sectorId: sector.id } : {}),
            row,
            number,
            categoryId: fallbackId,
            disabled: true,
          });
        } else if (seat) overrides.push(seat);
      }
  return {
    layout: {
      ...layout,
      defaultCategoryId: defaultKnown ? layout.defaultCategoryId : fallbackId,
      overrides,
    },
    withoutCategory,
  };
}
