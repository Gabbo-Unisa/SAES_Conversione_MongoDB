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
 * un esito «recuperato». Analytics lo conta nei cruscotti (UC-REP-03); Review sa così chi ha usato
 * un biglietto e può recensire l'evento (UC-CAT-02). customerId è il cliente che ha comprato il
 * biglietto (i biglietti sono al portatore, ma l'acquirente resta registrato). Facoltativo: i
 * messaggi del formato di prima, ancora in coda durante un aggiornamento, non lo hanno; Review li
 * ignora, Analytics li conta come sempre.
 */
export const entryRegisteredSchema = z.strictObject({
  ticketId: z.uuid(),
  eventId: z.uuid(),
  organizerId: z.uuid(),
  customerId: z.string().min(1).max(255).optional(),
  enteredAt: z.iso.datetime(),
});
