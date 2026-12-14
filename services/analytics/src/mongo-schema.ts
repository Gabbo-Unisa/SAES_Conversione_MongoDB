import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';

const uuid = {
  bsonType: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const text = (maxLength: number) => ({ bsonType: 'string', minLength: 1, maxLength });
const date = { bsonType: 'date' };
const integer = (minimum: number) => ({ bsonType: ['int', 'long', 'double'], minimum });

/** Oggetto con tutti e soli i campi elencati. */
const exact = (properties: Record<string, object>) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties,
});

/**
 * Raccolte di Analytics: copie dei soli dati che servono ai cruscotti, ricevute con i messaggi.
 * Le applica lo script di installazione (scripts/mongo-setup.mjs) con l'amministratore.
 */
export const analyticsSchema: SchemaDefinition = {
  events: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        organizerId: uuid,
        title: text(160),
        startsAt: date,
        endsAt: date,
        localDate: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        capacity: integer(0),
        version: integer(1),
        updatedAt: date,
      }),
    },
    indexes: [{ name: 'events_organizer', key: { organizerId: 1, startsAt: -1, _id: 1 } }],
  },
  organizers: {
    validator: {
      $jsonSchema: exact({ _id: uuid, name: text(200), version: integer(1), updatedAt: date }),
    },
    indexes: [],
  },
  completed_orders: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        eventId: uuid,
        organizerId: uuid,
        ticketCount: integer(1),
        currency: { enum: ['EUR'] },
        totalMinor: integer(0),
        commissionMinor: integer(0),
        netMinor: integer(0),
        paidAt: date,
        recordedAt: date,
      }),
      // Commissione più ricavo netto danno sempre l'importo lordo.
      $expr: { $eq: ['$totalMinor', { $add: ['$commissionMinor', '$netMinor'] }] },
    },
    indexes: [
      { name: 'completed_orders_event', key: { organizerId: 1, eventId: 1, paidAt: 1 } },
      { name: 'completed_orders_paid', key: { paidAt: 1 } },
    ],
  },
  entries: {
    validator: {
      $jsonSchema: exact({ _id: uuid, eventId: uuid, organizerId: uuid, enteredAt: date }),
    },
    indexes: [{ name: 'entries_event', key: { eventId: 1 } }],
  },
  backfills: {
    validator: { $jsonSchema: exact({ _id: text(60), doneAt: date, count: integer(0) }) },
    indexes: [],
  },
  // Messaggi già ricevuti (inbox): ognuno ha effetto una volta sola.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, analyticsSchema);
}
