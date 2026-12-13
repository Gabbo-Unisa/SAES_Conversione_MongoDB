import { seatLabel, seatSector, sectorTitle } from '@eventflow/event-contracts';
import type { MapSeat, VenueMapViewProps } from './types.js';

/** Colori delle categorie: la più cara prende il primo, come nella legenda della mappa. */
const colors = [0x7c3aed, 0x2563eb, 0x059669, 0xd97706, 0xdb2777, 0x0891b2];
export const stateLabels: Record<MapSeat['state'], string> = {
  LIBERO: 'Libero',
  RISERVATO: 'Riservato',
  VENDUTO: 'Venduto',
  DISATTIVATO: 'Non disponibile',
};
/** Colore di riserva, per una categoria che non compare tra i posti. */
export function categoryColor(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length]!;
}
export type CategoryInfo = { id: string; name: string; priceMinor: number; color: number };
/**
 * Categorie dei posti, dalla più cara alla più economica, ognuna con il suo colore. Mappa
 * generale, settore e griglia dei posti usano gli stessi colori.
 */
export function categoryPalette(
  seats: readonly Pick<MapSeat, 'categoryId' | 'categoryName' | 'priceMinor'>[],
): CategoryInfo[] {
  const found = new Map<string, Omit<CategoryInfo, 'color'>>();
  for (const seat of seats)
    if (!found.has(seat.categoryId))
      found.set(seat.categoryId, {
        id: seat.categoryId,
        name: seat.categoryName,
        priceMinor: seat.priceMinor,
      });
  return [...found.values()]
    .sort(
      (a, b) =>
        b.priceMinor - a.priceMinor ||
        a.name.localeCompare(b.name, 'it') ||
        a.id.localeCompare(b.id),
    )
    .map((category, i) => ({ ...category, color: colors[i % colors.length]! }));
}
export function paletteColors(palette: readonly CategoryInfo[]) {
  return new Map(palette.map((category) => [category.id, category.color]));
}
/** Colore da usare nei fogli di stile: 0x2563eb → "#2563eb". */
export const cssColor = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
/** Posti riservati da altri, posti venduti e settori esauriti: stessi colori in piantina e legenda. */
export const HELD_COLOR = 0xf59e0b;
export const SOLD_COLOR = 0x94a3b8;
export const SOLD_OUT_COLOR = 0x64748b;
export function canSelect(seat: MapSeat, props: VenueMapViewProps): boolean {
  return (
    !props.disabled &&
    !props.overview &&
    (!props.focus || seatSector(seat.seatId) === props.focus) &&
    (!!props.edit || (seat.state === 'LIBERO' && !props.disabledIds?.includes(seat.seatId)))
  );
}
export type SectorSummary = { id: string; label: string; available: number; total: number };
/** Posti liberi e totali di ogni settore, nell'ordine della piantina. */
export function sectorSummaries(props: {
  map: VenueMapViewProps['map'];
  seats: MapSeat[];
  edit?: boolean | undefined;
}) {
  const summary = new Map<string, SectorSummary>(
    (props.map.sectors ?? []).map((s) => [
      s.id,
      { id: s.id, label: s.label, available: 0, total: 0 },
    ]),
  );
  const states = new Map(props.seats.map((seat) => [seat.seatId, seat.state]));
  for (const position of props.map.seats) {
    const item = summary.get(seatSector(position.seatId) ?? '');
    const state = states.get(position.seatId);
    if (!item || !state || state === 'DISATTIVATO') continue;
    item.total++;
    if (state === 'LIBERO') item.available++;
  }
  return [...summary.values()];
}
/** Seconda riga dell'etichetta del settore nella mappa generale. */
export function sectorAvailability(sector: SectorSummary, edit = false): string {
  if (edit) return `${sector.total} posti`;
  return sector.available ? `${sector.available} liberi su ${sector.total}` : 'Esaurito';
}
export function describeSector(sector: SectorSummary, edit = false): string {
  if (edit) return `${sectorTitle(sector.label)} · ${sector.total} posti attivi`;
  return sector.available
    ? `${sectorTitle(sector.label)} · ${sector.available} posti liberi su ${sector.total}`
    : `${sectorTitle(sector.label)} · esaurito`;
}
export function describeSeat(seat: MapSeat, currency = 'EUR'): string {
  const price = new Intl.NumberFormat('it', { style: 'currency', currency }).format(
    seat.priceMinor / 100,
  );
  return `${seatLabel(seat)} · ${seat.categoryName} · ${price} · ${stateLabels[seat.state]}`;
}
