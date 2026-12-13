import type { Db, MongoClient } from 'mongodb';
import { ORDER_EVENTS, orderCancelledSchema, type EventEnvelope } from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections, OPEN_ATTEMPT_STATES } from './collections';

/** L'ordine è stato annullato: il suo pagamento, se è ancora aperto, va chiuso. */
export class PaymentMessages {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(event: EventEnvelope) {
    if (event.producer !== 'orders' || event.eventType !== ORDER_EVENTS.cancelled)
      throw new PermanentMessageError('Messaggio non previsto per Payment');
    const parsed = orderCancelledSchema.safeParse(event.data);
    if (!parsed.success || parsed.data.orderId !== event.aggregateId)
      throw new PermanentMessageError('Annullamento dell’ordine non valido');
    const { orderId } = parsed.data;
    const { attempts, orders } = collections(this.db);
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      // Anche se il pagamento non c'è ancora: una richiesta rimasta indietro non lo aprirà più.
      await orders.updateOne(
        { _id: orderId },
        { $set: { closed: true, updatedAt: new Date() } },
        { session, upsert: true },
      );
      await attempts.updateOne(
        { orderId, state: { $in: OPEN_ATTEMPT_STATES } },
        { $set: { closeRequested: true, nextRunAt: new Date(0), lease: null } },
        { session },
      );
    });
  }
}
