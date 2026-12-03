import { z } from 'zod';

// Traccia: al massimo 4 biglietti per prenotazione, contando tutte le categorie.
export const MAX_SEATS_PER_ORDER = 4;
export const MAX_SEAT_PRICE_MINOR = 100_000_000;
export const MAX_ORDER_TOTAL_MINOR = 400_000_000;

export const EVENT_CURRENCY = 'EUR';
export const eventCurrencySchema = z.literal(EVENT_CURRENCY);
