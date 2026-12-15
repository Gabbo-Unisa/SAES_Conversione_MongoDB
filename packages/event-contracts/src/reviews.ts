import { eventEventTypes } from './events.js';
import { TICKET_EVENTS } from './tickets.js';

export * from './review-rules.js';

/**
 * I messaggi che servono al servizio Review (UC-CAT-02): data e fine dell'evento (Event) per sapere
 * quando è Concluso, e gli ingressi (Ticket) per sapere chi ha usato un biglietto. Nient'altro.
 */
export const reviewEventTypes = [...eventEventTypes, TICKET_EVENTS.entered];
