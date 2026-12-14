import type { Db, Filter } from 'mongodb';
import { ApiError } from '@eventflow/service-runtime';
import { collections, type Collections, type OrderDocument } from '../collections';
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
   * `search` cerca per codice dell'ordine, nome, cognome o email.
   */
  async forOrganizer(organizerId: string, eventId: string, page: number, search = '') {
    const sold = { organizerId, eventId, state: 'COMPLETATO' as const };
    const filter = search ? { ...sold, _id: { $in: await this.matching(sold, search) } } : sold;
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

  /**
   * Nomi ed email sono cifrati, quindi MongoDB non li può cercare: si decifrano qui, in memoria. Gli
   * ordini di un evento sono al massimo quanti i suoi posti, perciò l'elenco resta piccolo. Ogni
   * parola cercata deve comparire nel codice, nel nome, nel cognome o nell'email.
   */
  private async matching(filter: Filter<OrderDocument>, search: string) {
    const words = search.toLowerCase().split(/\s+/);
    const found: string[] = [];
    for await (const { _id, contact } of this.c.orders.find(filter, {
      projection: { contact: 1 },
      batchSize: 1000,
    })) {
      const { firstName, lastName, email } = this.contacts.open(_id, contact);
      const text = [_id, firstName, lastName, email].join(' ').toLowerCase();
      if (words.every((word) => text.includes(word))) found.push(_id);
    }
    return found;
  }

  /** L'email a cui Notification manda la conferma di un ordine pagato. */
  async deliveryContext(id: string) {
    const order = await this.c.orders.findOne({
      _id: id,
      state: { $in: ['PAGATO', 'COMPLETATO'] },
    });
    if (!order) throw new ApiError(404, 'NOT_FOUND', 'Ordine non trovato.');
    return { email: this.contacts.open(order._id, order.contact).email };
  }
}
