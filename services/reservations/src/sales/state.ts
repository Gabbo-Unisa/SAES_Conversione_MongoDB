import type { SaleDocument } from '../collections';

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
