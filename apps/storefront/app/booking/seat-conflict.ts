import { seatLabel } from '@eventflow/event-contracts';

type Seat = { seatId: string; sectorName?: string | null; row: number; number: number };

/**
 * Posti persi alla conferma (UC-ACQ-02, eccezione 5a): il server dice quali sono stati presi da
 * altri. Quelli si tolgono dalla scelta e si nominano; gli altri restano selezionati, così il
 * cliente rivede la scelta senza rifarla da capo.
 */
export function splitLostSeats<T extends Seat>(
  lostIds: readonly string[] | undefined,
  chosen: T[],
) {
  const lost = new Set(lostIds ?? []);
  return {
    kept: chosen.filter(({ seatId }) => !lost.has(seatId)),
    lost: chosen.filter(({ seatId }) => lost.has(seatId)).map((seat) => seatLabel(seat)),
  };
}
