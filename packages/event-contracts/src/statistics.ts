import { ORDER_EVENTS } from './orders.js';

/** I cruscotti contano solo gli ordini completati (traccia, stati dell'ordine). */
export const statisticsEventTypes = [ORDER_EVENTS.completed] as const;
