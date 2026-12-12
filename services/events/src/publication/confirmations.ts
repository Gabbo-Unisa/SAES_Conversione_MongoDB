import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  availabilitySchema,
  EVENT_EVENTS,
  provisionFailureSchema,
  provisionResultSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import { collections, type EventDocument, type PublicationFields } from '../collections';
import { announceEvent } from '../events/announce';

/**
 * Le risposte di Reservation (oggi il servizio Booking) alla messa in vendita di un evento: posti
 * creati, posti rifiutati, vendita sospesa o ripresa. Ogni messaggio ha effetto una volta sola.
 */
export class SaleConfirmations {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(event: EventEnvelope) {
    if (event.producer !== 'booking') throw new PermanentMessageError('Mittente non previsto');
    switch (event.eventType) {
      case 'SaleProvisioned.v1':
        return this.provisioned(event);
      case 'SaleProvisionFailed.v1':
        return this.failed(event);
      case 'SaleAvailabilityChanged.v1':
        return this.availability(event);
      default:
        throw new PermanentMessageError('Messaggio non previsto per Event');
    }
  }

  private provisioned(message: EventEnvelope) {
    const parsed = provisionResultSchema.safeParse(message.data);
    if (!parsed.success) throw new PermanentMessageError('Conferma della vendita non valida');
    return this.once(message, async (session, event, publication) => {
      if (publication.snapshotHash !== parsed.data.snapshotHash)
        throw new PermanentMessageError('La conferma riguarda altri posti o prezzi');
      if (publication.state === 'PUBLISHED') return;
      const { events, covers } = collections(this.db);
      const now = new Date();
      const updated = await events.findOneAndUpdate(
        { _id: event._id },
        {
          $set: {
            'publication.state': 'PUBLISHED',
            'publication.publishedAt': now,
            'publication.failureCode': null,
            updatedAt: now,
          },
          $inc: { announcedVersion: 1 },
        },
        { session, returnDocument: 'after' },
      );
      if (!updated) throw new PermanentMessageError('Evento sconosciuto');
      // UC-EVT-04: l'evento pubblicato diventa visibile allo staff assegnato (Ticket).
      await announceEvent(this.db, session, updated, EVENT_EVENTS.published);
      if (updated.coverId)
        await covers.updateOne({ _id: updated.coverId }, { $set: { isPublic: true } }, { session });
    });
  }

  private failed(message: EventEnvelope) {
    const parsed = provisionFailureSchema.safeParse(message.data);
    if (!parsed.success || !message.causationId)
      throw new PermanentMessageError('Rifiuto della vendita non valido');
    return this.once(message, async (session, event, publication) => {
      // Un rifiuto chiude solo il proprio tentativo; una pubblicazione riuscita non torna indietro.
      if (publication.state !== 'PROVISIONING' || publication.requestId !== message.causationId)
        return;
      if (publication.snapshotHash !== parsed.data.snapshotHash)
        throw new PermanentMessageError('Il rifiuto riguarda altri posti o prezzi');
      await collections(this.db).events.updateOne(
        { _id: event._id },
        {
          $set: {
            'publication.state': 'FAILED',
            'publication.failureCode': parsed.data.code,
            updatedAt: new Date(),
          },
        },
        { session },
      );
    });
  }

  private availability(message: EventEnvelope) {
    const parsed = availabilitySchema.safeParse(message.data);
    if (!parsed.success) throw new PermanentMessageError('Conferma della sospensione non valida');
    const { commandVersion, paused } = parsed.data;
    return this.once(message, async (session, event, publication) => {
      if (
        commandVersion > publication.commandVersion ||
        (commandVersion === publication.commandVersion && paused !== publication.desiredPaused)
      )
        throw new PermanentMessageError('La conferma non corrisponde alla richiesta');
      if (commandVersion <= publication.acknowledgedVersion) return;
      await collections(this.db).events.updateOne(
        { _id: event._id },
        {
          $set: {
            'publication.acknowledgedVersion': commandVersion,
            'publication.acknowledgedPaused': paused,
            updatedAt: new Date(),
          },
        },
        { session },
      );
    });
  }

  private once(
    message: EventEnvelope,
    apply: (
      session: ClientSession,
      event: EventDocument,
      publication: PublicationFields,
    ) => Promise<void>,
  ) {
    return runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, message.eventId))) return;
      const event = await collections(this.db).events.findOne(
        { _id: message.aggregateId },
        { session },
      );
      if (!event) throw new PermanentMessageError('Evento sconosciuto');
      if (event.publication?.version !== message.aggregateVersion)
        throw new PermanentMessageError('Versione della pubblicazione non valida');
      await apply(session, event, event.publication);
    });
  }
}
