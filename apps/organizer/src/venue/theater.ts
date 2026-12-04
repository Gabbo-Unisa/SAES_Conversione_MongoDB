import { createTheaterMap } from '@eventflow/seat-map';
import { seatsInRow } from '@eventflow/event-contracts';
import type { Category, Layout } from './model';

/** Categorie della sala ad anfiteatro, dalla più cara: sono quelle della slide del corso. */
export const theaterCategories: readonly Category[] = [
  { id: 'premium', name: 'Premium', price: '65.00' },
  { id: 'standard', name: 'Standard', price: '45.00' },
  { id: 'economy', name: 'Economica', price: '30.00' },
  { id: 'accessible', name: 'Accessibile', price: '20.00' },
];

/**
 * Sala ad anfiteatro con le categorie per fila: Premium nelle prime file, Economica nelle ultime
 * tre, posti accessibili alle estremità dell'ultima fila, Standard tutti gli altri. Una categoria
 * che l'evento non ha lascia i suoi posti alla categoria predefinita.
 */
export function theaterLayout(
  defaultCategoryId = 'standard',
  available?: ReadonlySet<string>,
): Layout {
  const map = createTheaterMap();
  const overrides: Layout['overrides'] = [];
  for (const sector of map.sectors ?? []) {
    const premiumRows = sector.id === 'B' ? 4 : 2;
    for (let row = 1; row <= sector.rows; row++) {
      const seats = seatsInRow(sector, row);
      for (let number = 1; number <= seats; number++) {
        const categoryId =
          row === sector.rows && (number <= 2 || number > seats - 2)
            ? 'accessible'
            : row <= premiumRows
              ? 'premium'
              : row > sector.rows - 3
                ? 'economy'
                : undefined;
        if (
          categoryId &&
          categoryId !== defaultCategoryId &&
          (!available || available.has(categoryId))
        )
          overrides.push({ sectorId: sector.id, row, number, categoryId, disabled: false });
      }
    }
  }
  return { rows: 5, columns: 10, defaultCategoryId, overrides, map };
}
