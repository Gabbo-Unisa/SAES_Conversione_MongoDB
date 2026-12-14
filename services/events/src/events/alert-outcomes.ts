import type { Db, MongoClient } from 'mongodb';
import { alertOutcomeSchema, type EventEnvelope } from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections } from '../collections';

/**
 * UC-EVT-02, eccezione 8a: Notification dice com'è andato l'invio degli avvisi, e l'organizzatore
 * lo vede sul suo evento. La modifica resta comunque salvata. L'esito di una modifica superata da
 * una più recente non si registra.
 */
export class AlertOutcomes {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(message: EventEnvelope) {
    const parsed = alertOutcomeSchema.safeParse(message.data);
    if (!parsed.success || parsed.data.eventId !== message.aggregateId)
      throw new PermanentMessageError('Esito degli avvisi non valido');
    const { eventId, organizerId, changeVersion, outcome, recipients, sent } = parsed.data;
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      // La revisione non cresce: l'organizzatore può continuare a modificare l'evento.
      await collections(this.db).events.updateOne(
        { _id: eventId, organizerId, 'changeAlert.version': changeVersion },
        {
          $set: {
            'changeAlert.outcome': outcome,
            'changeAlert.recipients': recipients,
            'changeAlert.sent': sent,
          },
        },
        { session },
      );
    });
  }
}
