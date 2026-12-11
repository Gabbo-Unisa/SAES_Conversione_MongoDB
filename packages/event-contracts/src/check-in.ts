import { z } from 'zod';

const id = z.uuid().transform((value) => value.toLowerCase());
/** Il codice del biglietto, lo stesso del QR e di quello stampato sotto il QR. */
export const ticketCredentialSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);

/**
 * Verifica di un biglietto senza registrare l'ingresso (UC-ACS-02). L'organizzatore e il codice
 * dell'addetto li ricava Ticket dal token.
 */
export const ticketVerificationInput = z.strictObject({
  eventId: id,
  credential: ticketCredentialSchema,
});
export type TicketVerificationInput = z.infer<typeof ticketVerificationInput>;

/**
 * Registrazione di un ingresso (UC-ACS-03). requestId lo sceglie il dispositivo e resta lo stesso
 * quando ripete una richiesta rimasta senza risposta (flusso 1b).
 */
export const checkInInput = ticketVerificationInput.extend({ requestId: id });
export type CheckInInput = z.infer<typeof checkInInput>;

/**
 * Esiti di verifica e registrazione:
 * - ADMITTED: ingresso registrato (solo registrazione);
 * - VALID: biglietto valido, nessuna modifica (solo verifica);
 * - ALREADY_USED: ingresso già registrato, con data, ora e codice dell'addetto;
 * - WRONG_EVENT: biglietto di un altro evento, senza dire quale;
 * - INVALID_TICKET: nessun biglietto con questo codice;
 * - WINDOW_CLOSED: varchi chiusi in questo momento, con gli orari della finestra.
 */
export const checkInResult = z.enum([
  'ADMITTED',
  'VALID',
  'ALREADY_USED',
  'WRONG_EVENT',
  'INVALID_TICKET',
  'WINDOW_CLOSED',
]);
export type CheckInResult = z.infer<typeof checkInResult>;
