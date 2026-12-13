import { z } from 'zod';
import { TICKETS_PER_RESERVATION_LIMIT } from './purchase.js';

/** Messaggi pubblicati da Ticket. */
export const TICKET_EVENTS = { issued: 'biglietti.emessi' } as const;

/** Tutti i biglietti di un ordine sono pronti: Order lo porta a Completato (UC-ACQ-03, passo 8). */
export const ticketsIssuedSchema = z.strictObject({
  orderId: z.uuid(),
  eventId: z.uuid(),
  organizerId: z.uuid(),
  ticketCount: z.number().int().min(1).max(TICKETS_PER_RESERVATION_LIMIT),
  issuedAt: z.iso.datetime(),
});
