import type { Db, MongoClient } from 'mongodb';
import {
  announcedEventSchema,
  EVENT_EVENTS,
  ORDER_EVENTS,
  orderCompletedSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { currentTraceparent } from '@eventflow/telemetry';
import { collections, newJob } from './collections';

/**
 * Trasforma i messaggi ricevuti in email da spedire:
 * - ordine.completato (Order): la conferma d'acquisto (UC-ACQ-03, 9a);
 * - evento.modificato (Event) con data, ora o luogo cambiati: gli avvisi ai clienti (UC-EVT-02, 3a).
 */
export class NotificationMessages {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  handle(event: EventEnvelope) {
    if (event.producer === 'orders' && event.eventType === ORDER_EVENTS.completed)
      return this.confirmation(event);
    if (event.producer === 'events' && event.eventType === EVENT_EVENTS.updated)
      return this.change(event);
    throw new PermanentMessageError('Messaggio non previsto per Notification');
  }

  private async confirmation(message: EventEnvelope) {
    const parsed = orderCompletedSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.orderId !== message.aggregateId)
      throw new PermanentMessageError('Ordine completato non valido');
    const { orderId } = parsed.data;
    const { deliveries } = collections(this.db);
    // Un invio per ordine: quelli completati prima dell'installazione sono già segnati qui.
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      if (await deliveries.findOne({ _id: orderId }, { session, projection: { _id: 1 } })) return;
      await deliveries.insertOne(
        newJob(orderId, 'CONFERMA', currentTraceparent() ?? message.traceparent ?? null),
        { session },
      );
    });
  }

  private async change(message: EventEnvelope) {
    const parsed = announcedEventSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.eventId !== message.aggregateId)
      throw new PermanentMessageError('Messaggio dell’evento non valido');
    const { eventId, organizerId, title, status, change } = parsed.data;
    // Le altre modifiche (bozze, titolo, descrizione, prezzi) non si avvisano.
    if (!change || status !== 'PUBBLICATO') return;
    const { alerts, deliveries } = collections(this.db);
    const alertId = `${eventId}:${change.version}`;
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      if (await alerts.findOne({ _id: alertId }, { session, projection: { _id: 1 } })) return;
      await alerts.insertOne(
        {
          _id: alertId,
          eventId,
          organizerId,
          title,
          changeVersion: change.version,
          previous: change.previous,
          current: change.current,
          changedAt: new Date(message.occurredAt),
          recipients: null,
          sent: 0,
          failed: 0,
          outcome: null,
        },
        { session },
      );
      await deliveries.insertOne(
        newJob(
          `prepara:${alertId}`,
          'PREPARA_AVVISI',
          currentTraceparent() ?? message.traceparent ?? null,
          { alertId },
        ),
        { session },
      );
    });
  }
}
