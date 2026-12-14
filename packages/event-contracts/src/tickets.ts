import { z } from 'zod';
import { TICKETS_PER_RESERVATION_LIMIT } from './purchase.js';

/** Messaggi pubblicati da Ticket. */
export const TICKET_EVENTS = {
  issued: 'biglietti.emessi',
  entered: 'ingresso.registrato',
} as const;

/** Tutti i biglietti di un ordine sono pronti: Order lo porta a Completato (UC-ACQ-03, passo 8). */
export const ticketsIssuedSchema = z.strictObject({
  orderId: z.uuid(),
  eventId: z.uuid(),
  organizerId: z.uuid(),
  ticketCount: z.number().int().min(1).max(TICKETS_PER_RESERVATION_LIMIT),
  issuedAt: z.iso.datetime(),
});

/**
 * Un biglietto è entrato (UC-ACS-03): parte una volta sola per biglietto, mai per una verifica o per
 * un esito «recuperato». Analytics lo conta nei cruscotti (UC-REP-03).
 */
export const entryRegisteredSchema = z.strictObject({
  ticketId: z.uuid(),
  eventId: z.uuid(),
  organizerId: z.uuid(),
  enteredAt: z.iso.datetime(),
});
