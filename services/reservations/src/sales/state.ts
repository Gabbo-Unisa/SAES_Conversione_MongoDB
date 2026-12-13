import type { ConfirmedEvent } from '@eventflow/event-contracts';
import { ApiError } from '@eventflow/service-runtime';
import type { Place, SaleDocument, TicketCategory } from '../collections';

export type SaleState = 'SCHEDULED' | 'OPEN' | 'PAUSED' | 'CLOSED';

/** Le vendite sono aperte tra apertura e chiusura, se il gestore non le ha sospese. */
export function saleState(
  sale: Pick<SaleDocument, 'salesStartsAt' | 'salesEndsAt' | 'paused'>,
  now: Date,
): SaleState {
  if (now >= sale.salesEndsAt) return 'CLOSED';
  if (now < sale.salesStartsAt) return 'SCHEDULED';
  return sale.paused ? 'PAUSED' : 'OPEN';
}

type Period = Pick<SaleDocument, 'salesStartsAt' | 'salesEndsAt'>;

/** Il periodo di vendita di una categoria: il suo, oppure quello dell'evento (UC-EVT-03). */
export const categoryPeriod = (sale: Period, category: TicketCategory): Period => ({
  salesStartsAt: category.salesStartsAt ?? sale.salesStartsAt,
  salesEndsAt: category.salesEndsAt ?? sale.salesEndsAt,
});

export const categoryState = (sale: Period, category: TicketCategory, now: Date) =>
  saleState({ ...categoryPeriod(sale, category), paused: false }, now);

const placeOf = ({ place }: SaleDocument): Place =>
  place ?? { venueName: '', city: '', address: '' };

/** Data e luogo attuali dell'evento, da salvare nella prenotazione quando il cliente conferma. */
export const agreedFacts = (sale: SaleDocument) => ({
  ...placeOf(sale),
  startsAt: sale.startsAt,
  timeZone: sale.timeZone,
});

/** Data e luogo attuali dell'evento come li vede il cliente. */
export const eventFacts = (sale: SaleDocument) => ({
  ...placeOf(sale),
  startsAt: sale.startsAt.toISOString(),
  timeZone: sale.timeZone,
});

/**
 * Il cliente conferma data, ora e luogo che vede. Se nel frattempo l'organizzatore li ha cambiati,
 * la richiesta si ferma: il cliente vede la variazione e conferma di nuovo (UC-ACQ-01, 5d e
 * UC-ACQ-03, 4b).
 */
export function assertStillConfirmed(sale: SaleDocument, confirmed: ConfirmedEvent) {
  const { venueName, city, address } = placeOf(sale);
  if (
    Date.parse(confirmed.startsAt) !== sale.startsAt.getTime() ||
    confirmed.venueName !== venueName ||
    confirmed.city !== city ||
    confirmed.address !== address
  )
    throw new ApiError(
      409,
      'EVENT_CHANGED',
      'L’organizzatore ha cambiato la data o il luogo dell’evento. Controlla i nuovi dati e conferma di nuovo.',
    );
}
