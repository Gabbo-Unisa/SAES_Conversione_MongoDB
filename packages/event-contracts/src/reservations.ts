import { z } from 'zod';
import { MAX_EVENT_TITLE_LENGTH } from './event-content.js';
import { confirmedEventSchema } from './sales.js';
import { MAX_SECTOR_LABEL_LENGTH } from './seat-map.js';
import {
  eventCurrencySchema,
  orderTotalSchema,
  seatPriceSchema,
  TICKETS_PER_RESERVATION_LIMIT,
} from './purchase.js';

/**
 * Stati della prenotazione (traccia). Attiva e In pagamento tengono i posti riservati; Convertita,
 * Scaduta e Annullata sono definitivi.
 */
export const RESERVATION_STATES = [
  'ATTIVA',
  'IN_PAGAMENTO',
  'CONVERTITA',
  'SCADUTA',
  'ANNULLATA',
] as const;
export type ReservationState = (typeof RESERVATION_STATES)[number];
export const LIVE_RESERVATION_STATES = ['ATTIVA', 'IN_PAGAMENTO'] as const;

/** Messaggi pubblicati da Reservation sulle prenotazioni. */
export const RESERVATION_EVENTS = { expired: 'prenotazione.scaduta' } as const;

/**
 * La prenotazione è scaduta e i posti sono di nuovo liberi. orderId c'è solo se era in corso un
 * pagamento: allora Order annulla l'ordine in attesa (UC-ACQ-04, flussi 2b e 2c).
 */
export const reservationExpiredSchema = z.strictObject({
  reservationId: z.uuid(),
  eventId: z.uuid(),
  orderId: z.uuid().nullable(),
});

const subject = z.string().min(1).max(255);
/**
 * Il codice di un posto della mappa («A-r3-s12»). I biglietti senza posto numerato (UC-EVT-03) non
 * hanno un posto: ognuno ha un numero d'ordine dentro la prenotazione («U1», «U2»…), che serve solo a
 * distinguerlo dagli altri.
 */
export const seatIdSchema = z
  .string()
  .regex(/^(?:(?:[A-Z][A-Z0-9]{0,3}-)?r\d{1,2}-s\d{1,2}|U\d{1,3})$/);
export const unnumberedTicketId = (index: number) => `U${index}`;
export const isUnnumberedTicketId = (seatId: string) => /^U\d{1,3}$/.test(seatId);

/**
 * Un biglietto prenotato: posto, categoria e prezzo fissati al momento della prenotazione. Se la
 * categoria non ha posti numerati, unnumbered è true e fila, numero e settore non hanno significato.
 */
export const reservedSeatSchema = z.strictObject({
  seatId: seatIdSchema,
  unnumbered: z.literal(true).optional(),
  row: z.number().int().positive(),
  number: z.number().int().positive(),
  /** Vuoto nelle sale senza settori. */
  sectorName: z.string().max(MAX_SECTOR_LABEL_LENGTH),
  categoryId: z.string().min(1).max(32),
  categoryName: z.string().min(1).max(60),
  priceMinor: seatPriceSchema,
});
export type ReservedSeat = z.infer<typeof reservedSeatSchema>;
export const reservedSeatsSchema = z
  .array(reservedSeatSchema)
  .min(1)
  .max(TICKETS_PER_RESERVATION_LIMIT)
  .refine((items) => new Set(items.map(({ seatId }) => seatId)).size === items.length, {
    message: 'Posti ripetuti.',
  });

/*
 * Chiamate sincrone Order → Reservation («stato prenotazione» nel diagramma dei componenti).
 */

/**
 * Order avvia il pagamento di una prenotazione: da Attiva a In pagamento (UC-ACQ-03, passo 5).
 * Porta data e luogo che il cliente ha appena confermato: se nel frattempo sono cambiati, il
 * pagamento non parte (eccezione 4b).
 */
export const reservationPaymentInput = z.strictObject({
  orderId: z.uuid(),
  buyerSubject: subject,
  event: confirmedEventSchema,
});

/**
 * La prenotazione con il suo pagamento. orderId è l'ordine a cui la prenotazione è legata: se un
 * pagamento era già in corso, o già confermato, è quello e non quello chiesto da Order.
 */
export const reservationPaymentSchema = z.strictObject({
  reservationId: z.uuid(),
  eventId: z.uuid(),
  organizerId: z.uuid(),
  buyerSubject: subject,
  title: z.string().min(1).max(MAX_EVENT_TITLE_LENGTH),
  state: z.enum(['IN_PAGAMENTO', 'CONVERTITA']),
  orderId: z.uuid(),
  /** Tempo massimo di attesa dell'esito. */
  deadline: z.iso.datetime(),
  currency: eventCurrencySchema,
  totalMinor: orderTotalSchema,
  items: reservedSeatsSchema,
});
export type ReservationPayment = z.infer<typeof reservationPaymentSchema>;

/** Order comunica l'esito del pagamento: converte la prenotazione, oppure la riapre. */
export const reservationOutcomeInput = z.discriminatedUnion('outcome', [
  z.strictObject({
    outcome: z.literal('ACCETTATO'),
    orderId: z.uuid(),
    verifiedAt: z.iso.datetime(),
  }),
  z.strictObject({ outcome: z.literal('RIFIUTATO'), orderId: z.uuid() }),
]);
export type ReservationOutcome = z.infer<typeof reservationOutcomeInput>;

/**
 * converted: true solo se i posti sono venduti per questo ordine. Con un esito positivo arrivato
 * tardi è false: i posti sono già liberi (o di un altro) e l'ordine va annullato.
 */
export const reservationOutcomeSchema = z.strictObject({
  state: z.enum(RESERVATION_STATES),
  converted: z.boolean(),
});
