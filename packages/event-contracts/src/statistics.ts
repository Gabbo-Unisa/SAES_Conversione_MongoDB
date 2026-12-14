import { eventEventTypes } from './events.js';
import { organizerEventTypes } from './identity.js';
import { ORDER_EVENTS } from './orders.js';
import { TICKET_EVENTS } from './tickets.js';

/**
 * I messaggi che alimentano i cruscotti di Analytics: eventi (Event), organizzatori (Identity),
 * ordini completati (Order; sono gli unici che contano nei report) e ingressi (Ticket).
 */
export const analyticsEventTypes = [
  ...eventEventTypes,
  ...organizerEventTypes,
  ORDER_EVENTS.completed,
  TICKET_EVENTS.entered,
];
