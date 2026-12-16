import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  availabilitySchema,
  EVENT_EVENTS,
  provisionFailureSchema,
  provisionResultSchema,
  saleChangedSchema,
  saleChangeRefusedSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, runTransaction } from '@eventflow/mongo';
import {
  collections,
  type EventDocument,
  type PublicationFields,
  type StoredConfiguration,
} from '../collections';
import { announceEvent } from '../events/announce';

const whenWhere = (configuration: StoredConfiguration) => ({
  startsAt: configuration.startsAt.toISOString(),
  endsAt: configuration.endsAt.toISOString(),
  timeZone: configuration.timeZone,
  venueName: configuration.venueName,
  city: configuration.city,
  address: configuration.address,
});

/**
 * UC-EVT-02, flusso 3a: data, ora e luogo di prima e di adesso, se ne è cambiato almeno uno. Titolo,
 * descrizione, prezzi e posti non si avvisano.
 */
function changedWhenWhere(before: StoredConfiguration | null, after: StoredConfiguration) {
  if (!before) return null;
  const previous = whenWhere(before);
  const current = whenWhere(after);
  const fields = Object.keys(current) as (keyof typeof current)[];
  return fields.some((field) => previous[field] !== current[field]) ? { previous, current } : null;
}

/**
 * Le risposte di Reservation alla messa in vendita di un evento: posti creati, posti rifiutati,
 * vendita sospesa o ripresa, modifica applicata o rifiutata. Ogni messaggio ha effetto una volta sola.
 */
export class SaleConfirmations {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(event: EventEnvelope) {
    if (event.producer !== 'reservations') throw new PermanentMessageError('Mittente non previsto');
    switch (event.eventType) {
      case 'vendita.attivata':
        return this.provisioned(event);
      case 'vendita.attivazione-fallita':
        return this.failed(event);
      case 'vendita.disponibilita-cambiata':
        return this.availability(event);
      case 'vendita.modificata':
        return this.changed(event);
      case 'vendita.modifica-rifiutata':
        return this.changeRefused(event);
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

  /** UC-EVT-02, passi 7 e 8: la modifica vale, e da adesso la vedono tutti. */
  private changed(message: EventEnvelope) {
    const parsed = saleChangedSchema.safeParse(message.data);
    if (!parsed.success) throw new PermanentMessageError('Conferma della modifica non valida');
    return this.once(message, async (session, event) => {
      const change = event.saleChange;
      if (change?.version !== parsed.data.changeVersion || !change.next) return;
      const { events, layouts, pendingLayouts } = collections(this.db);
      const pending = await pendingLayouts.findOneAndDelete({ _id: event._id }, { session });
      if (!pending) throw new PermanentMessageError('Manca la disposizione dei posti da applicare');
      await layouts.replaceOne({ _id: event._id }, { layout: pending.layout }, { session });
      const moved = changedWhenWhere(event.configuration, change.next.configuration);
      const updated = await events.findOneAndUpdate(
        { _id: event._id },
        {
          $set: {
            ...change.next,
            saleChange: { ...change, state: 'APPLIED', next: null },
            updatedAt: new Date(),
            // Data, ora o luogo nuovi: partono gli avvisi, e l'esito di prima non vale più.
            ...(moved
              ? {
                  changeAlert: {
                    version: change.version,
                    changedAt: new Date(),
                    outcome: null,
                    recipients: 0,
                    sent: 0,
                  },
                }
              : {}),
          },
          $inc: { revision: 1, announcedVersion: 1 },
        },
        { session, returnDocument: 'after' },
      );
      if (!updated) throw new PermanentMessageError('Evento sconosciuto');
      await announceEvent(
        this.db,
        session,
        updated,
        EVENT_EVENTS.updated,
        moved ? { version: change.version, ...moved } : undefined,
      );
    });
  }

  /** UC-EVT-02, eccezione 6a: posti prenotati o venduti impediscono la modifica. Nulla cambia. */
  private changeRefused(message: EventEnvelope) {
    const parsed = saleChangeRefusedSchema.safeParse(message.data);
    if (!parsed.success) throw new PermanentMessageError('Rifiuto della modifica non valido');
    const { changeVersion, ...refusal } = parsed.data;
    return this.once(message, async (session, event) => {
      const change = event.saleChange;
      if (change?.version !== changeVersion || change.state !== 'PENDING') return;
      const { events, pendingLayouts } = collections(this.db);
      await pendingLayouts.deleteOne({ _id: event._id }, { session });
      await events.updateOne(
        { _id: event._id },
        {
          $set: {
            saleChange: { ...change, state: 'REFUSED', next: null, refusal },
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
