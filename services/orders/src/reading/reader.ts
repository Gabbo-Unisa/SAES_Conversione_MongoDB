import type { Db } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import { collections, type Collections } from '../collections';
import type { ContactVault } from '../contact';
import { orderView } from './views';

export const ORDER_PAGE_SIZE = 20;

export class OrderReader {
  private readonly c: Collections;
  constructor(
    db: Db,
    private readonly contacts: ContactVault,
  ) {
    this.c = collections(db);
  }

  async read(buyerSubject: string, id: string) {
    const order = await this.c.orders.findOne({ _id: id, buyerSubject });
    if (!order) throw new ApiError(404, 'NOT_FOUND', 'Ordine non trovato.');
    return orderView(order, new Date());
  }

  async list(buyerSubject: string, page: number, eventId?: string) {
    const filter = { buyerSubject, ...(eventId ? { eventId } : {}) };
    const [orders, total] = await Promise.all([
      this.c.orders
        .find(filter)
        .sort({ createdAt: -1, _id: 1 })
        .skip((page - 1) * ORDER_PAGE_SIZE)
        .limit(ORDER_PAGE_SIZE)
        .toArray(),
      this.c.orders.countDocuments(filter),
    ]);
    const now = new Date();
    return {
      items: orders.map((order) => orderView(order, now)),
      total,
      page,
      pageSize: ORDER_PAGE_SIZE,
      serverNow: now.toISOString(),
    };
  }

  /**
   * Gli ordini di un evento per il suo organizzatore (UC-REP-01). Solo quelli Completati: gli
   * altri non sono vendite concluse e non contano nei report. Mai i codici dei biglietti.
   */
  async forOrganizer(organizerId: string, eventId: string, page: number) {
    const filter = { organizerId, eventId, state: 'COMPLETATO' as const };
    const [orders, total] = await Promise.all([
      this.c.orders
        .find(filter)
        .sort({ paidAt: -1, _id: 1 })
        .skip((page - 1) * ORDER_PAGE_SIZE)
        .limit(ORDER_PAGE_SIZE)
        .toArray(),
      this.c.orders.countDocuments(filter),
    ]);
    return {
      orders: orders.map((order) => {
        if (!order.commission || !order.paidAt) throw new Error('Ordine completato senza importi');
        const { email, firstName, lastName } = this.contacts.open(order._id, order.contact);
        return {
          id: order._id,
          customer: { firstName, lastName, email },
          paidAt: order.paidAt.toISOString(),
          ticketCount: order.items.length,
          items: order.items,
          currency: order.currency,
          totalMinor: order.totalMinor,
          commissionBasisPoints: order.commission.basisPoints,
          commissionMinor: order.commission.commissionMinor,
          netMinor: order.commission.netMinor,
        };
      }),
      total,
      page,
      pageSize: ORDER_PAGE_SIZE,
      pages: Math.max(1, Math.ceil(total / ORDER_PAGE_SIZE)),
      serverNow: new Date().toISOString(),
    };
  }

  /** L'email a cui Ticket manda i biglietti di un ordine pagato. */
  async deliveryContext(id: string) {
    const order = await this.c.orders.findOne({
      _id: id,
      state: { $in: ['PAGATO', 'COMPLETATO'] },
    });
    if (!order) throw new ApiError(404, 'NOT_FOUND', 'Ordine non trovato.');
    return { email: this.contacts.open(order._id, order.contact).email };
  }
}
