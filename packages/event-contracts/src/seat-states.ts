/** Stati di un posto (traccia). */
export const SEAT_STATES = ['LIBERO', 'RISERVATO', 'VENDUTO'] as const;
export type SeatState = (typeof SEAT_STATES)[number];
