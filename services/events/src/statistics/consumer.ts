import type { Db, MongoClient } from 'mongodb';
import { ORDER_EVENTS, orderCompletedSchema, type EventEnvelope } from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections } from '../collections';

/**
 * Raccoglie gli ordini completati (messaggio ordine.completato di Order) per i cruscotti
 * dell'organizzatore: solo questi ordini contano nei report. Uscirà da Event con il passo 6, quando
 * nascerà il servizio Analytics.
 */
export class StatisticsConsumer {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(event: EventEnvelope) {
    const parsed = orderCompletedSchema.safeParse(event.data);
    if (
      event.producer !== 'orders' ||
      event.eventType !== ORDER_EVENTS.completed ||
      !parsed.success ||
      parsed.data.orderId !== event.aggregateId
    )
      throw new PermanentMessageError('Ordine completato non valido');
    const { orderId, eventId, organizerId, ticketCount, currency, ...order } = parsed.data;
    const { events, completedOrders } = collections(this.db);
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      const known = await events.findOne(
        { _id: eventId, organizerId },
        { session, projection: { _id: 1 } },
      );
      if (!known) throw new PermanentMessageError('L’ordine riguarda un evento sconosciuto');
      // Un ordine completato non cambia più: se c'è già, il messaggio è una ripetizione.
      if (await completedOrders.findOne({ _id: orderId }, { session })) return;
      await completedOrders.insertOne(
        {
          _id: orderId,
          eventId,
          organizerId,
          ticketCount,
          currency,
          totalMinor: order.totalMinor,
          commissionMinor: order.commissionMinor,
          netMinor: order.netMinor,
          paidAt: new Date(order.paidAt),
          recordedAt: new Date(),
        },
        { session },
      );
    });
  }
}
