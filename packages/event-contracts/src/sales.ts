import { randomUUID } from 'node:crypto';
import { currentTraceparent } from '@eventflow/telemetry';
import { z } from 'zod';
import {
  MAX_SEATS_PER_ROW,
  MAX_SECTOR_LABEL_LENGTH,
  MAX_VENUE_ROWS,
  MAX_VENUE_SEATS,
  venueMapSchema,
  venueSeatIdSchema,
} from './seat-map.js';
import { MAX_EVENT_TITLE_LENGTH } from './event-content.js';
import { eventCurrencySchema, seatPriceSchema } from './purchase.js';
import { SEAT_STATES } from './seat-states.js';
import type { EventEnvelope } from './index.js';

/** Il luogo di un evento. */
const place = {
  venueName: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  address: z.string().min(1).max(250),
};

/**
 * Quando e dove è l'evento, come il cliente lo ha visto e confermato. Reservation lo confronta con
 * i dati attuali prima di prenotare (UC-ACQ-01, 5d) e prima di avviare il pagamento (UC-ACQ-03, 4b).
 */
export const confirmedEventSchema = z.strictObject({
  startsAt: z.iso.datetime(),
  // Il luogo è vuoto solo per gli eventi messi in vendita quando Reservation non lo riceveva.
  venueName: z.string().max(100),
  city: z.string().max(100),
  address: z.string().max(250),
});
export type ConfirmedEvent = z.infer<typeof confirmedEventSchema>;

/** Una categoria di biglietto (UC-EVT-03). Senza periodo proprio vale quello dell'evento. */
export const saleCategorySchema = z.strictObject({
  id: z.string().min(1).max(32),
  name: z.string().min(1).max(60),
  description: z.string().min(1).max(300).optional(),
  priceMinor: seatPriceSchema,
  salesStartsAt: z.iso.datetime().optional(),
  salesEndsAt: z.iso.datetime().optional(),
});

/** L'evento in vendita: date, luogo, categorie di biglietto e posti. */
const saleSnapshot = z.strictObject({
  organizationId: z.uuid(),
  title: z.string().min(2).max(MAX_EVENT_TITLE_LENGTH),
  currency: eventCurrencySchema,
  timeZone: z.string().max(100),
  ...place,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  salesStartsAt: z.iso.datetime(),
  salesEndsAt: z.iso.datetime(),
  categories: z.array(saleCategorySchema).min(1).max(20),
  seats: z
    .array(
      z.strictObject({
        seatId: venueSeatIdSchema,
        row: z.number().int().min(1).max(MAX_VENUE_ROWS),
        number: z.number().int().min(1).max(MAX_SEATS_PER_ROW),
        // Solo nelle piantine con i settori: fila e numero ricominciano in ogni settore.
        sectorName: z.string().min(1).max(MAX_SECTOR_LABEL_LENGTH).optional(),
        categoryId: z.string().max(32),
      }),
    )
    .min(1)
    .max(MAX_VENUE_SEATS),
  seatMap: venueMapSchema.optional(),
});
export type SaleSnapshot = z.infer<typeof saleSnapshot>;

function mapMatchesSeats(
  snapshot: Pick<SaleSnapshot, 'seatMap' | 'seats'>,
  ctx: z.core.$RefinementCtx,
) {
  if (!snapshot.seatMap) return;
  const ids = new Set(snapshot.seats.map((seat) => seat.seatId));
  if (
    ids.size !== snapshot.seatMap.seats.length ||
    snapshot.seatMap.seats.some((seat) => !ids.has(seat.seatId))
  )
    ctx.addIssue({
      code: 'custom',
      path: ['seatMap', 'seats'],
      message: 'Map positions must match the sale inventory.',
    });
}
export const provisionSchema = saleSnapshot.superRefine(mapMatchesSeats);
export const provisionResultSchema = z.strictObject({
  snapshotHash: z.string().regex(/^[0-9a-f]{64}$/),
});
export const provisionFailureSchema = provisionResultSchema.extend({
  code: z.enum(['SNAPSHOT_CONFLICT', 'INVALID_SNAPSHOT']),
});
export const availabilitySchema = z.strictObject({
  commandVersion: z.number().int().positive().max(2147483647),
  paused: z.boolean(),
});

/**
 * Modifica di un evento già in vendita (UC-EVT-02, UC-EVT-03): Event chiede, Reservation controlla
 * le prenotazioni e applica la modifica in un'unica transazione, oppure la rifiuta. Il messaggio
 * porta l'evento completo, come la messa in vendita.
 */
export const saleChangeSchema = saleSnapshot
  .extend({ changeVersion: z.number().int().positive() })
  .superRefine(mapMatchesSeats);
export const saleChangedSchema = z.strictObject({ changeVersion: z.number().int().positive() });

/** Quanti posti si elencano, al massimo, in un rifiuto. */
export const MAX_REFUSED_SEATS = 50;
/**
 * Perché la modifica non si può fare. SEATS_IN_USE: toglierebbe o cambierebbe posti già riservati o
 * venduti; elenca quei posti (non più di MAX_REFUSED_SEATS) e le categorie eliminate che hanno ancora
 * biglietti. EVENT_STARTED: quando la richiesta è arrivata l'evento era già iniziato, o la data nuova
 * era già passata.
 */
export const saleChangeRefusalSchema = z.strictObject({
  code: z.enum(['SEATS_IN_USE', 'INVALID_SNAPSHOT', 'EVENT_STARTED']),
  seatCount: z.number().int().nonnegative(),
  seats: z
    .array(
      z.strictObject({
        seatId: venueSeatIdSchema,
        sectorName: z.string().max(MAX_SECTOR_LABEL_LENGTH),
        row: z.number().int().positive(),
        number: z.number().int().positive(),
        categoryName: z.string().min(1).max(60),
        state: z.enum(SEAT_STATES).exclude(['LIBERO']),
      }),
    )
    .max(MAX_REFUSED_SEATS),
  categories: z.array(z.string().min(1).max(60)).max(20),
});
export type SaleChangeRefusal = z.infer<typeof saleChangeRefusalSchema>;
export const saleChangeRefusedSchema = saleChangeRefusalSchema.extend({
  changeVersion: z.number().int().positive(),
});

export const saleRoutes = {
  reservations: [
    'SaleProvisionRequested.v1',
    'SaleAvailabilityRequested.v1',
    'SaleChangeRequested.v1',
  ],
  events: [
    'SaleProvisioned.v1',
    'SaleProvisionFailed.v1',
    'SaleAvailabilityChanged.v1',
    'SaleChanged.v1',
    'SaleChangeRefused.v1',
  ],
};
export function message(
  producer: EventEnvelope['producer'],
  eventType: string,
  aggregateId: string,
  aggregateVersion: number,
  data: EventEnvelope['data'],
  cause?: EventEnvelope,
): EventEnvelope {
  const traceparent = currentTraceparent() ?? cause?.traceparent;
  return {
    eventId: randomUUID(),
    eventType,
    schemaVersion: 1,
    aggregateId,
    aggregateVersion,
    data,
    occurredAt: new Date().toISOString(),
    producer,
    correlationId: cause?.correlationId ?? randomUUID(),
    ...(cause ? { causationId: cause.eventId } : {}),
    ...(traceparent ? { traceparent } : {}),
  };
}
