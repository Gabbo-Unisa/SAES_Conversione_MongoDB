import {
  ALERT_OUTCOMES,
  MAX_PAGE_DESCRIPTION_LENGTH,
  MAX_PAGE_DISPLAY_NAME_LENGTH,
  MAX_PAGE_PHONE_LENGTH,
  MAX_PAGE_WEBSITE_LENGTH,
  MAX_TICKET_TEXT_LENGTH,
  ORGANIZER_IMAGE_KINDS,
} from '@eventflow/event-contracts';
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
const ticketCategory = { id: text(32), name: text(60), priceMinor: integer(0) };

/** Oggetto con i soli campi elencati: tutti obbligatori, tranne quelli di `optional`. */
const exact = (properties: Record<string, object>, optional: Record<string, object> = {}) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties: { ...properties, ...optional },
});
const nullable = (schema: object) => ({ oneOf: [{ bsonType: 'null' }, schema] });

const configuration = exact({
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
    items: exact(ticketCategory, {
      description: text(300),
      quantity: integer(1),
      salesStartsAt: date,
      salesEndsAt: date,
    }),
  },
});
const listing = exact({
  localDate: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
  minPriceMinor: integer(0),
  capacity: integer(1),
  ticketCategories: {
    bsonType: 'array',
    minItems: 1,
    maxItems: 20,
    items: exact({ ...ticketCategory, seats: integer(0) }),
  },
});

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
      $jsonSchema: exact(
        {
          _id: uuid,
          organizerId: uuid,
          title: text(160),
          description: text(5000, 0),
          categoryId: optionalUuid,
          coverId: optionalUuid,
          configuration: nullable(configuration),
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
          listing: nullable(listing),
          createdAt: date,
          updatedAt: date,
        },
        {
          draftConfiguration: { bsonType: ['object', 'null'] },
          saleChange: exact(
            {
              version: integer(1),
              state: { enum: ['PENDING', 'APPLIED', 'REFUSED'] },
              requestedAt: date,
              next: nullable(exact({ title: text(160), configuration, listing })),
              refusal: { bsonType: ['object', 'null'] },
            },
            { resentAt: date },
          ),
          changeAlert: exact({
            version: integer(1),
            changedAt: date,
            outcome: { enum: [...ALERT_OUTCOMES, null] },
            recipients: integer(0),
            sent: integer(0),
          }),
        },
      ),
      $expr: {
        $and: [
          // I dati nuovi ci sono solo mentre si aspetta Reservation, il motivo solo se rifiuta.
          {
            $eq: [{ $eq: ['$saleChange.state', 'PENDING'] }, { $gt: ['$saleChange.next', null] }],
          },
          {
            $eq: [
              { $eq: ['$saleChange.state', 'REFUSED'] },
              { $gt: ['$saleChange.refusal', null] },
            ],
          },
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
      // Le modifiche che aspettano ancora la risposta di Reservation (StaleChanges).
      {
        name: 'events_pending_changes',
        key: { 'saleChange.requestedAt': 1 },
        options: { partialFilterExpression: { 'saleChange.state': 'PENDING' } },
      },
    ],
  },
  layouts: {
    validator: { $jsonSchema: exact({ _id: uuid, layout: { bsonType: ['object', 'null'] } }) },
    indexes: [],
  },
  // Le disposizioni nuove che aspettano la risposta di Reservation.
  pending_layouts: {
    validator: { $jsonSchema: exact({ _id: uuid, layout: { bsonType: ['object', 'null'] } }) },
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
  // Immagini della pagina pubblica e dei biglietti: l'oggetto sta nell'archivio, qui i suoi dati.
  organizer_images: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        organizerId: uuid,
        kind: { enum: [...ORGANIZER_IMAGE_KINDS] },
        objectKey: text(250),
        width: integer(1),
        height: integer(1),
        bytes: integer(1),
        createdAt: date,
      }),
    },
    indexes: [{ name: 'organizer_images_organizer', key: { organizerId: 1 } }],
  },
  organizer_pages: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        displayName: nullable(text(MAX_PAGE_DISPLAY_NAME_LENGTH)),
        description: nullable(text(MAX_PAGE_DESCRIPTION_LENGTH)),
        primaryColor: { bsonType: 'string', pattern: '^#[0-9a-f]{6}$' },
        accentColor: { bsonType: 'string', pattern: '^#[0-9a-f]{6}$' },
        contactEmail: nullable(text(200)),
        contactPhone: nullable(text(MAX_PAGE_PHONE_LENGTH)),
        website: nullable(text(MAX_PAGE_WEBSITE_LENGTH)),
        logoId: optionalUuid,
        headerId: optionalUuid,
        updatedAt: date,
      }),
    },
    indexes: [],
  },
  ticket_templates: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        logoId: optionalUuid,
        color: { bsonType: 'string', pattern: '^#[0-9a-f]{6}$' },
        text: nullable(text(MAX_TICKET_TEXT_LENGTH)),
        updatedAt: date,
      }),
    },
    indexes: [],
  },
  publication_retries: {
    validator: { $jsonSchema: exact({ _id: uuid, eventId: uuid, attempt: integer(2) }) },
    // Ogni tentativo di un evento nasce da una sola richiesta.
    indexes: [
      { name: 'retries_attempt', key: { eventId: 1, attempt: 1 }, options: { unique: true } },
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
