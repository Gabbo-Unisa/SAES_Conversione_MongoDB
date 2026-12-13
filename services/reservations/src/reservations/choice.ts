import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  confirmedEventSchema,
  orderTotalSchema,
  seatIdSchema,
  seatSector,
} from '@eventflow/event-contracts';
import { uuidInput } from '../access';

/** Solo per non leggere richieste enormi: il limite vero è MAX_TICKETS_PER_RESERVATION. */
const MAX_REQUEST_ITEMS = 100;
const distinct = <T>(values: readonly T[]) => new Set(values).size === values.length;

/** Data, luogo e totale che il cliente ha visto e confermato (UC-ACQ-01, passi 4 e 5). */
const confirmation = { event: confirmedEventSchema, totalMinor: orderTotalSchema };

/**
 * Che cosa si prenota: i posti scelti sulla mappa (UC-ACQ-02), oppure quanti biglietti di ogni
 * categoria (UC-ACQ-01) e allora i posti li sceglie il sistema.
 */
export const reserveInput = z.union([
  z.strictObject({
    eventId: uuidInput,
    seatIds: z
      .array(seatIdSchema)
      .min(1)
      .max(MAX_REQUEST_ITEMS)
      .refine(distinct, 'Scegli posti diversi.'),
    ...confirmation,
  }),
  z.strictObject({
    eventId: uuidInput,
    tickets: z
      .array(
        z.strictObject({
          categoryId: z.string().min(1).max(32),
          quantity: z.number().int().min(1).max(MAX_REQUEST_ITEMS),
        }),
      )
      .min(1)
      .max(MAX_REQUEST_ITEMS)
      .refine((list) => distinct(list.map(({ categoryId }) => categoryId)), {
        message: 'Indica ogni categoria una volta sola.',
      }),
    ...confirmation,
  }),
]);
export type ReserveInput = z.infer<typeof reserveInput>;

export const ticketCount = (input: ReserveInput) =>
  'seatIds' in input
    ? input.seatIds.length
    : input.tickets.reduce((sum, { quantity }) => sum + quantity, 0);

/** Impronta della scelta: la stessa scelta in un altro ordine ha la stessa impronta. */
export function choiceHash(input: ReserveInput) {
  const choice =
    'seatIds' in input
      ? { eventId: input.eventId, seatIds: [...input.seatIds].sort() }
      : {
          eventId: input.eventId,
          tickets: input.tickets.map((t) => `${t.categoryId}:${t.quantity}`).sort(),
        };
  return createHash('sha256').update(JSON.stringify(choice)).digest('hex');
}

type Place = { seatId: string; row: number; number: number };

/**
 * Sceglie `quantity` posti vicini tra quelli liberi, già in ordine di fila e numero in ogni settore.
 * Se non ce ne sono abbastanza di fila, ne prende alcuni consecutivi nell'elenco.
 *
 * Il punto di partenza è casuale: se tutti prendessero il primo gruppo libero, i clienti che
 * prenotano nello stesso momento si contenderebbero sempre gli stessi posti.
 */
export function nearbySeats<T extends Place>(list: readonly T[], quantity: number): T[] {
  // Il settore si riconosce dal codice: due settori possono avere lo stesso nome.
  const sectors = new Map<string | undefined, T[]>();
  for (const seat of list) {
    const id = seatSector(seat.seatId);
    const seats = sectors.get(id);
    if (seats) seats.push(seat);
    else sectors.set(id, [seat]);
  }
  const free = [...sectors.values()].flat();
  const starts: number[] = [];
  for (let i = 0; i + quantity <= free.length; i++) {
    const [first, last] = [free[i]!, free[i + quantity - 1]!];
    if (
      seatSector(first.seatId) === seatSector(last.seatId) &&
      first.row === last.row &&
      last.number - first.number === quantity - 1
    )
      starts.push(i);
  }
  const start = starts.length
    ? starts[Math.floor(Math.random() * starts.length)]!
    : Math.floor(Math.random() * (free.length - quantity + 1));
  return free.slice(start, start + quantity);
}
