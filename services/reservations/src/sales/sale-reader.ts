import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { SeatState } from '@eventflow/event-contracts';
import { ApiError } from '@eventflow/service-runtime';
import { collections, type Collections, type StockDocument } from '../collections';
import { overdueFilter } from '../reservations/state';
import { categoryPeriod, categoryState, eventFacts, saleState } from './state';

/** Quanti biglietti restano in una categoria senza posti numerati; null se i posti sono sulla mappa. */
function availableOf(
  categoryId: string,
  stock: Map<string, StockDocument>,
  overdue: { categoryId: string }[],
) {
  const item = stock.get(categoryId);
  if (!item) return null;
  // I biglietti di una prenotazione fuori tempo sono già liberi, anche se il Timer non è passato.
  const freed = overdue.filter((ticket) => ticket.categoryId === categoryId).length;
  return Math.min(item.quantity, item.quantity - item.held - item.sold + freed);
}

export type SaleLimits = { maxTickets: number; reservationMinutes: number };

/** La pagina pubblica di una vendita: posti con prezzo e stato, e i limiti da mostrare. */
export class SaleReader {
  private readonly c: Collections;
  constructor(
    db: Db,
    private readonly client: MongoClient,
    private readonly limits: SaleLimits,
  ) {
    this.c = collections(db);
  }

  /**
   * Tutte le letture vedono la stessa fotografia del database: una modifica dell'evento o una
   * scadenza nello stesso istante non mescola dati di prima e di dopo. La prima lettura fissa il
   * momento della fotografia, perciò va fatta da sola.
   */
  private snapshot<T>(read: (session: ClientSession) => Promise<T>) {
    return this.client.withSession({ snapshot: true }, read);
  }

  read(id: string) {
    return this.snapshot((session) => this.readAt(session, id));
  }

  private async readAt(session: ClientSession, id: string) {
    const now = new Date();
    const sale = await this.c.sales.findOne({ _id: id }, { session });
    if (!sale) throw new ApiError(404, 'NOT_FOUND', 'Vendita non trovata.');
    const [seatMap, stock, seats, overdue] = await Promise.all([
      this.c.seatMaps.findOne({ _id: id }, { session }),
      this.c.stock.find({ eventId: id }, { session }).toArray(),
      this.c.seats
        .find({ eventId: id }, { projection: { _id: 0, eventId: 0 }, batchSize: 5000, session })
        .sort({ sectorName: 1, row: 1, number: 1 })
        .toArray(),
      this.c.reservations
        .find({ eventId: id, ...overdueFilter(now) }, { projection: { items: 1 }, session })
        .toArray(),
    ]);
    const categories = new Map(sale.categories.map((category) => [category.id, category]));
    // I posti di una prenotazione fuori tempo sono già liberi, anche se il Timer non è passato.
    const released = new Set(overdue.map(({ _id }) => _id));
    const stockOf = new Map(stock.map((item) => [item.categoryId, item]));
    const overdueTickets = overdue.flatMap(({ items }) => items);
    return {
      id: sale._id,
      seatMap: seatMap?.map ?? null,
      currency: sale.currency,
      event: eventFacts(sale),
      state: saleState(sale, now),
      serverNow: now.toISOString(),
      salesStartsAt: sale.salesStartsAt.toISOString(),
      salesEndsAt: sale.salesEndsAt.toISOString(),
      paused: sale.paused,
      commandVersion: sale.commandVersion,
      ...this.limits,
      categories: sale.categories.map((category) => {
        const period = categoryPeriod(sale, category);
        return {
          id: category.id,
          name: category.name,
          description: category.description ?? null,
          priceMinor: category.priceMinor,
          state: categoryState(sale, category, now),
          // Senza posti numerati i biglietti si contano: qui quanti ne restano (null = posti sulla mappa).
          available: availableOf(category.id, stockOf, overdueTickets),
          salesStartsAt: period.salesStartsAt.toISOString(),
          salesEndsAt: period.salesEndsAt.toISOString(),
        };
      }),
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

  /**
   * UC-EVT-03, passo 2: quanti biglietti di ogni categoria ci sono, venduti e riservati. I posti di
   * una prenotazione fuori tempo non contano più come riservati.
   */
  counts(organizerId: string, eventId: string) {
    return this.snapshot((session) => this.countsAt(session, organizerId, eventId));
  }

  private async countsAt(session: ClientSession, organizerId: string, eventId: string) {
    const sale = await this.c.sales.findOne({ _id: eventId, organizerId }, { session });
    if (!sale) throw new ApiError(404, 'NOT_FOUND', 'Vendita non trovata.');
    const [groups, stock, overdue] = await Promise.all([
      this.c.seats
        .aggregate<{ _id: { categoryId: string; state: SeatState }; count: number }>(
          [
            { $match: { eventId } },
            { $group: { _id: { categoryId: '$categoryId', state: '$state' }, count: { $sum: 1 } } },
          ],
          { session },
        )
        .toArray(),
      this.c.stock.find({ eventId }, { session }).toArray(),
      this.c.reservations
        .find({ eventId, ...overdueFilter(new Date()) }, { projection: { items: 1 }, session })
        .toArray(),
    ]);
    const released = overdue.flatMap(({ items }) => items);
    return {
      categories: sale.categories.map(({ id, name }) => {
        const count = (state: SeatState) =>
          groups.find(({ _id }) => _id.categoryId === id && _id.state === state)?.count ?? 0;
        const free = released.filter(({ categoryId }) => categoryId === id).length;
        const counted = stock.find(({ categoryId }) => categoryId === id);
        if (counted)
          return {
            id,
            name,
            total: counted.quantity,
            sold: counted.sold,
            reserved: Math.max(0, counted.held - free),
          };
        const [sold, reserved] = [count('VENDUTO'), count('RISERVATO') - free];
        return { id, name, total: count('LIBERO') + count('RISERVATO') + sold, sold, reserved };
      }),
    };
  }
}
