import { randomUUID } from 'node:crypto';
import type { ClientSession, Collection, Db } from 'mongodb';
import type { EventEnvelope } from '@eventflow/event-contracts';
import {
  outboxLeaseSeconds,
  outboxRetryDelay,
  type ClaimedMessage,
  type OutboxStore,
} from '@eventflow/messaging';
import type { SchemaDefinition } from './schema';

/** I messaggi già pubblicati restano una settimana, utili per controlli; poi MongoDB li cancella. */
const SENT_RETENTION_SECONDS = 7 * 24 * 60 * 60;

export type OutboxDocument = {
  /** Uguale a envelope.eventId: lo stesso messaggio non può entrare due volte. */
  _id: string;
  envelope: EventEnvelope;
  /** Da quando il messaggio si può pubblicare (o ripubblicare). */
  availableAt: Date;
  sentAt: Date | null;
  /** Chi sta pubblicando il messaggio in questo momento: vedi MongoOutbox.claim. */
  lease: string | null;
  attempts: number;
};

export type InboxDocument = { _id: string; seenAt: Date };

/**
 * Le raccolte dei messaggi, da aggiungere allo schema di ogni servizio:
 * - outbox: i messaggi in uscita, salvati nella stessa transazione del dato che li genera;
 * - inbox: i messaggi in entrata già elaborati, così ognuno ha effetto una volta sola.
 */
export const messagingSchema: SchemaDefinition = {
  outbox: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'envelope', 'availableAt', 'sentAt', 'lease', 'attempts'],
        properties: {
          _id: { bsonType: 'string' },
          envelope: { bsonType: 'object', required: ['eventId', 'eventType'] },
          availableAt: { bsonType: 'date' },
          sentAt: { bsonType: ['date', 'null'] },
          lease: { bsonType: ['string', 'null'] },
          attempts: { bsonType: 'int', minimum: 0 },
        },
      },
      $expr: { $eq: ['$_id', '$envelope.eventId'] },
    },
    indexes: [
      { name: 'outbox_pending', key: { sentAt: 1, availableAt: 1, _id: 1 } },
      {
        name: 'outbox_sent_expiry',
        key: { sentAt: 1 },
        options: { expireAfterSeconds: SENT_RETENTION_SECONDS },
      },
    ],
  },
  inbox: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'seenAt'],
        properties: { _id: { bsonType: 'string' }, seenAt: { bsonType: 'date' } },
      },
    },
    indexes: [],
  },
};

const outboxOf = (db: Db) => db.collection<OutboxDocument>('outbox');

/**
 * Mette un messaggio nell'outbox, dentro la transazione del dato che lo genera: se la transazione
 * fallisce il messaggio sparisce con lei, se riesce il messaggio partirà di sicuro.
 */
export async function enqueue(db: Db, session: ClientSession, envelope: EventEnvelope) {
  await outboxOf(db).insertOne(
    {
      _id: envelope.eventId,
      envelope,
      availableAt: new Date(),
      sentAt: null,
      lease: null,
      attempts: 0,
    },
    { session },
  );
}

/**
 * L'outbox su MongoDB, per il MessageWorker di @eventflow/messaging (come Outbox su PostgreSQL).
 * Più copie dello stesso servizio possono pubblicare insieme: ognuna prenota un messaggio alla
 * volta con un aggiornamento indivisibile, quindi due copie non prendono mai lo stesso messaggio.
 */
export class MongoOutbox implements OutboxStore {
  private readonly outbox: Collection<OutboxDocument>;
  constructor(db: Db) {
    this.outbox = outboxOf(db);
  }

  /**
   * Prende il messaggio pronto più vecchio e lo prenota per outboxLeaseSeconds. Se chi l'ha preso
   * si ferma prima di pubblicarlo, alla scadenza della prenotazione lo riprende un altro.
   * Gli orari sono quelli del database ($$NOW), uguali per tutte le copie del servizio.
   */
  async claim(): Promise<ClaimedMessage | null> {
    const lease = randomUUID();
    const message = await this.outbox.findOneAndUpdate(
      { sentAt: null, $expr: { $lte: ['$availableAt', '$$NOW'] } },
      [
        {
          $set: {
            lease: { $literal: lease },
            availableAt: { $add: ['$$NOW', outboxLeaseSeconds * 1000] },
            attempts: { $add: ['$attempts', 1] },
          },
        },
      ],
      { sort: { availableAt: 1, _id: 1 }, returnDocument: 'after' },
    );
    return message
      ? { id: message._id, envelope: message.envelope, attempts: message.attempts, lease }
      : null;
  }

  /**
   * Chiude il tentativo: segna il messaggio come pubblicato, oppure lo rimette in coda più tardi.
   * Vale solo se la prenotazione è ancora di chi chiama.
   */
  async settle(id: string, lease: string, sent: boolean, attempts: number) {
    await this.outbox.updateOne({ _id: id, lease }, [
      {
        $set: {
          sentAt: sent ? '$$NOW' : null,
          lease: null,
          availableAt: { $add: ['$$NOW', outboxRetryDelay(attempts)] },
        },
      },
    ]);
  }
}

/**
 * Registra l'arrivo di un messaggio, dentro la transazione del suo effetto. Restituisce false se
 * il messaggio era già stato elaborato: allora chi chiama si ferma senza fare nulla.
 *
 * Due consegne dello stesso messaggio nello stesso momento scrivono lo stesso documento: MongoDB
 * ne lascia passare una, l'altra riparte (runTransaction), trova il documento e si ferma.
 */
export async function firstDelivery(db: Db, session: ClientSession, eventId: string) {
  const inbox = db.collection<InboxDocument>('inbox');
  if (await inbox.findOne({ _id: eventId }, { session, projection: { _id: 1 } })) return false;
  await inbox.insertOne({ _id: eventId, seenAt: new Date() }, { session });
  return true;
}
