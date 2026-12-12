import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';

const uuid = {
  bsonType: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const optionalUuid = { ...uuid, bsonType: ['string', 'null'] };
const text = (maxLength: number, minLength = 1) => ({ bsonType: 'string', minLength, maxLength });
const date = { bsonType: 'date' };
const optionalDate = { bsonType: ['date', 'null'] };
const integer = (minimum: number) => ({ bsonType: 'int', minimum });
const hash = { bsonType: 'string', pattern: '^[0-9a-f]{64}$' };
const ticketCategory = { id: text(32), name: text(60), priceMinor: integer(1) };

/** Oggetto con tutti e soli i campi elencati. */
const exact = (properties: Record<string, object>) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties,
});
const nullable = (schema: object) => ({ oneOf: [{ bsonType: 'null' }, schema] });

/**
 * Raccolte di Event, con le regole (validatori) e gli indici. Le applica lo script di
 * installazione (scripts/mongo-setup.mjs) con l'amministratore: il servizio può solo leggere e
 * scrivere i dati.
 */
export const eventsSchema: SchemaDefinition = {
  organizers: {
    validator: {
      $jsonSchema: exact({ _id: uuid, name: text(100), version: integer(1), updatedAt: date }),
    },
    indexes: [],
  },
  categories: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        name: text(60),
        nameKey: text(60),
        description: text(300, 0),
        active: { bsonType: 'bool' },
        createdAt: date,
        updatedAt: date,
        touchedAt: date,
      }),
    },
    // UC-ADM-02: due categorie non possono avere lo stesso nome, maiuscole a parte.
    indexes: [{ name: 'categories_name', key: { nameKey: 1 }, options: { unique: true } }],
  },
  events: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        organizerId: uuid,
        title: text(160),
        description: text(5000, 0),
        categoryId: optionalUuid,
        coverId: optionalUuid,
        configuration: nullable(
          exact({
            venueName: text(100),
            city: text(100),
            address: text(250),
            timeZone: text(100),
            startsAt: date,
            endsAt: date,
            salesStartsAt: date,
            salesEndsAt: date,
            currency: { enum: ['EUR'] },
            categories: {
              bsonType: 'array',
              minItems: 1,
              maxItems: 20,
              items: exact(ticketCategory),
            },
          }),
        ),
        revision: integer(0),
        announcedVersion: integer(0),
        publication: nullable(
          exact({
            state: { enum: ['PROVISIONING', 'PUBLISHED', 'FAILED'] },
            version: integer(1),
            attempt: integer(1),
            requestId: uuid,
            failureCode: { bsonType: ['string', 'null'], maxLength: 32 },
            snapshotHash: hash,
            requestedAt: date,
            publishedAt: optionalDate,
            desiredPaused: { bsonType: 'bool' },
            acknowledgedPaused: { bsonType: 'bool' },
            commandVersion: integer(0),
            acknowledgedVersion: integer(0),
          }),
        ),
        listing: nullable(
          exact({
            localDate: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            minPriceMinor: integer(1),
            capacity: integer(1),
            ticketCategories: {
              bsonType: 'array',
              minItems: 1,
              maxItems: 20,
              items: exact({ ...ticketCategory, seats: integer(0) }),
            },
          }),
        ),
        createdAt: date,
        updatedAt: date,
      }),
      $expr: {
        $and: [
          // Le date sono coerenti: vendita prima dell'inizio, inizio prima della fine.
          {
            $or: [
              { $eq: ['$configuration', null] },
              {
                $and: [
                  { $lt: ['$configuration.startsAt', '$configuration.endsAt'] },
                  { $lt: ['$configuration.salesStartsAt', '$configuration.salesEndsAt'] },
                  { $lte: ['$configuration.salesEndsAt', '$configuration.startsAt'] },
                ],
              },
            ],
          },
          // Un evento in vendita conserva sempre i dati obbligatori (UC-EVT-02, eccezione 4b).
          {
            $or: [
              { $eq: ['$publication', null] },
              { $eq: ['$publication.state', 'FAILED'] },
              {
                $and: [
                  { $ne: ['$configuration', null] },
                  { $ne: ['$listing', null] },
                  { $ne: ['$categoryId', null] },
                ],
              },
            ],
          },
        ],
      },
    },
    indexes: [
      // Gli eventi di un organizzatore, dal più recente.
      { name: 'events_organizer', key: { organizerId: 1, createdAt: -1 } },
      // Il catalogo: eventi pubblicati, in ordine di data.
      {
        name: 'events_catalog',
        key: { 'publication.state': 1, 'configuration.startsAt': 1, _id: 1 },
      },
      // Quanti eventi pubblicati usano una categoria (UC-ADM-02).
      { name: 'events_category', key: { categoryId: 1, 'publication.state': 1 } },
    ],
  },
  layouts: {
    validator: { $jsonSchema: exact({ _id: uuid, layout: { bsonType: 'object' } }) },
    indexes: [],
  },
  covers: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        eventId: uuid,
        objectKey: text(250),
        width: integer(1),
        height: integer(1),
        bytes: integer(1),
        isPublic: { bsonType: 'bool' },
        createdAt: date,
      }),
    },
    indexes: [{ name: 'covers_event', key: { eventId: 1 } }],
  },
  publication_retries: {
    validator: { $jsonSchema: exact({ _id: uuid, eventId: uuid, attempt: integer(2) }) },
    // Ogni tentativo di un evento nasce da una sola richiesta.
    indexes: [
      { name: 'retries_attempt', key: { eventId: 1, attempt: 1 }, options: { unique: true } },
    ],
  },
  sales_orders: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        eventId: uuid,
        organizerId: uuid,
        version: integer(1),
        payloadHash: hash,
        state: { enum: ['HELD', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'REFUNDED'] },
        seatCount: integer(1),
        totalMinor: integer(1),
        currency: text(3, 3),
        createdAt: date,
        expiresAt: date,
        confirmedAt: optionalDate,
        updatedAt: date,
      }),
    },
    indexes: [{ name: 'sales_orders_event', key: { organizerId: 1, eventId: 1 } }],
  },
  sales_payments: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        orderId: uuid,
        providerPaymentId: text(255),
        amountMinor: integer(1),
        currency: text(3, 3),
        verifiedAt: date,
        payloadHash: hash,
        updatedAt: date,
      }),
    },
    indexes: [
      { name: 'sales_payments_order', key: { orderId: 1 } },
      {
        name: 'sales_payments_provider',
        key: { providerPaymentId: 1 },
        options: { unique: true },
      },
    ],
  },
  sales_refunds: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        attemptId: uuid,
        orderId: uuid,
        providerPaymentId: text(255),
        completedAt: date,
        payloadHash: hash,
        updatedAt: date,
      }),
    },
    indexes: [
      { name: 'sales_refunds_attempt', key: { attemptId: 1 }, options: { unique: true } },
      { name: 'sales_refunds_order', key: { orderId: 1 } },
    ],
  },
  backfills: {
    validator: { $jsonSchema: exact({ _id: text(60), doneAt: date, count: integer(0) }) },
    indexes: [],
  },
  // Messaggi in uscita (outbox) e già ricevuti (inbox), salvati insieme al dato.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, eventsSchema);
}
