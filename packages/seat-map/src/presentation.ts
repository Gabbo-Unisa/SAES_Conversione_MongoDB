import { seatLabel, seatSector } from '@eventflow/event-contracts';
import type { MapSeat, VenueMapViewProps } from './types.js';

const colors = [0x2563eb, 0x7c3aed, 0x059669, 0xd97706, 0xdb2777, 0x0891b2];
export const stateLabels: Record<MapSeat['state'], string> = {
  AVAILABLE: 'Libero',
  HELD: 'Riservato',
  SOLD: 'Venduto',
  DISABLED: 'Non disponibile',
};
export function categoryColor(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length]!;
}
export function canSelect(seat: MapSeat, props: VenueMapViewProps): boolean {
  return (
    !props.disabled &&
    !props.overview &&
    (!props.focus || seatSector(seat.seatId) === props.focus) &&
    (!!props.edit || (seat.state === 'AVAILABLE' && !props.disabledIds?.includes(seat.seatId)))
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
    if (!item || !state || state === 'DISABLED') continue;
    item.total++;
    if (state === 'AVAILABLE') item.available++;
  }
  return [...summary.values()];
}
export function describeSector(sector: SectorSummary, edit = false): string {
  if (edit) return `Settore ${sector.label} · ${sector.total} posti attivi`;
  return sector.available
    ? `Settore ${sector.label} · ${sector.available} posti liberi su ${sector.total}`
    : `Settore ${sector.label} · esaurito`;
}
export function describeSeat(seat: MapSeat, currency = 'EUR'): string {
  const price = new Intl.NumberFormat('it', { style: 'currency', currency }).format(
    seat.priceMinor / 100,
  );
  return `${seatLabel(seat)} · ${seat.categoryName} · ${price} · ${stateLabels[seat.state]}`;
}
