import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
import { MAX_REVIEW_COMMENT_LENGTH } from '@eventflow/event-contracts';
import type { Db } from 'mongodb';

const uuid = {
  bsonType: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const text = (maxLength: number) => ({ bsonType: 'string', minLength: 1, maxLength });
const date = { bsonType: 'date' };
const integer = (minimum: number, maximum?: number) => ({
  bsonType: ['int', 'long', 'double'],
  minimum,
  ...(maximum === undefined ? {} : { maximum }),
});

/** Oggetto con tutti e soli i campi elencati. */
const exact = (properties: Record<string, object>) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties,
});

/**
 * Raccolte di Review (UC-CAT-02): le date degli eventi e gli ingressi, ricevuti con i messaggi, e
 * le recensioni con la loro media. Le applica lo script di installazione (scripts/mongo-setup.mjs).
 */
export const reviewsSchema: SchemaDefinition = {
  events: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        title: text(160),
        startsAt: date,
        endsAt: date,
        version: integer(1),
        updatedAt: date,
      }),
    },
    indexes: [],
  },
  attendances: {
    validator: {
      $jsonSchema: exact({ _id: uuid, eventId: uuid, customerId: text(255), enteredAt: date }),
    },
    indexes: [{ name: 'attendances_customer', key: { eventId: 1, customerId: 1 } }],
  },
  reviews: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'eventId', 'customerId', 'authorName', 'rating', 'comment', 'createdAt'],
        additionalProperties: false,
        properties: {
          _id: uuid,
          eventId: uuid,
          customerId: text(255),
          authorName: text(120),
          rating: integer(1, 5),
          comment: { bsonType: ['string', 'null'], maxLength: MAX_REVIEW_COMMENT_LENGTH },
          createdAt: date,
        },
      },
    },
    indexes: [
      // Una recensione per cliente ed evento (UC-CAT-02, passo 5): la garantisce il database, anche
      // con due richieste nello stesso istante.
      {
        name: 'reviews_one_per_customer',
        key: { eventId: 1, customerId: 1 },
        options: { unique: true },
      },
      { name: 'reviews_recent', key: { eventId: 1, createdAt: -1, _id: 1 } },
    ],
  },
  ratings: {
    validator: { $jsonSchema: exact({ _id: uuid, count: integer(1), sum: integer(1) }) },
    indexes: [],
  },
  backfills: {
    validator: { $jsonSchema: exact({ _id: text(60), doneAt: date, count: integer(0) }) },
    indexes: [],
  },
  // Messaggi già ricevuti (inbox): ognuno ha effetto una volta sola.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, reviewsSchema);
}
