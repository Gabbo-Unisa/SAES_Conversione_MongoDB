import type { Db } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import { collections, type Collections } from '../collections';
import { overdueFilter } from '../reservations/state';
import { saleState } from './state';

export type SaleLimits = { maxTickets: number; reservationMinutes: number };

/** La pagina pubblica di una vendita: posti con prezzo e stato, e i limiti da mostrare. */
export class SaleReader {
  private readonly c: Collections;
  constructor(
    db: Db,
    private readonly limits: SaleLimits,
  ) {
    this.c = collections(db);
  }

  async read(id: string) {
    const now = new Date();
    const [sale, seatMap, seats, overdue] = await Promise.all([
      this.c.sales.findOne({ _id: id }),
      this.c.seatMaps.findOne({ _id: id }),
      this.c.seats
        .find({ eventId: id }, { projection: { _id: 0, eventId: 0 }, batchSize: 5000 })
        .sort({ sectorName: 1, row: 1, number: 1 })
        .toArray(),
      this.c.reservations
        .find({ eventId: id, ...overdueFilter(now) }, { projection: { _id: 1 } })
        .toArray(),
    ]);
    if (!sale) throw new ApiError(404, 'NOT_FOUND', 'Vendita non trovata.');
    const categories = new Map(sale.categories.map((category) => [category.id, category]));
    // I posti di una prenotazione fuori tempo sono già liberi, anche se il Timer non è passato.
    const released = new Set(overdue.map(({ _id }) => _id));
    return {
      id: sale._id,
      seatMap: seatMap?.map ?? null,
      currency: sale.currency,
      state: saleState(sale, now),
      serverNow: now.toISOString(),
      salesStartsAt: sale.salesStartsAt.toISOString(),
      salesEndsAt: sale.salesEndsAt.toISOString(),
      paused: sale.paused,
      commandVersion: sale.commandVersion,
      ...this.limits,
      seats: seats.map(({ seatId, row, number, sectorName, categoryId, state, reservationId }) => {
        const category = categories.get(categoryId);
        if (!category) throw new Error('Posto con una categoria sconosciuta');
        const free = state === 'RISERVATO' && reservationId && released.has(reservationId);
        return {
          seatId,
          row,
          number,
          sectorName,
          categoryId,
          categoryName: category.name,
          priceMinor: category.priceMinor,
          state: free ? 'LIBERO' : state,
        };
      }),
    };
  }
}
