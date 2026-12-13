import { z } from 'zod';

/** Traccia: al massimo 4 biglietti per prenotazione, contando tutte le categorie. */
export const DEFAULT_TICKETS_PER_RESERVATION = 4;
/** Quanto può valere al massimo quel parametro: limita la dimensione di richieste e messaggi. */
export const TICKETS_PER_RESERVATION_LIMIT = 10;
export const MAX_SEAT_PRICE_MINOR = 100_000_000;
/** Importo massimo di una prenotazione e di un ordine, in centesimi (4 milioni di euro). */
export const MAX_ORDER_TOTAL_MINOR = 400_000_000;

export const EVENT_CURRENCY = 'EUR';
export const eventCurrencySchema = z.literal(EVENT_CURRENCY);
/** Il prezzo di un biglietto, in centesimi: anche zero, per gli eventi gratuiti (UC-EVT-03). */
export const seatPriceSchema = z.number().int().nonnegative().max(MAX_SEAT_PRICE_MINOR);
export const orderTotalSchema = z.number().int().nonnegative().max(MAX_ORDER_TOTAL_MINOR);
