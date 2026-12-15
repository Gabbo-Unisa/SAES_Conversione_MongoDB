import { ALERT_OUTCOMES } from '@eventflow/event-contracts';
import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';

const uuid = {
  bsonType: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const text = (maxLength: number) => ({ bsonType: 'string', minLength: 1, maxLength });
const date = { bsonType: 'date' };
const integer = (minimum: number) => ({ bsonType: ['int', 'long', 'double'], minimum });
const nullable = (schema: { bsonType: string | string[] } & Record<string, unknown>) => ({
  ...schema,
  bsonType: [...(Array.isArray(schema.bsonType) ? schema.bsonType : [schema.bsonType]), 'null'],
});

/** Oggetto con i campi obbligatori e quelli facoltativi elencati, e nessun altro. */
const exact = (required: Record<string, object>, optional: Record<string, object> = {}) => ({
  bsonType: 'object',
  required: Object.keys(required),
  additionalProperties: false,
  properties: { ...required, ...optional },
});

const whenWhere = exact({
  startsAt: { bsonType: 'string' },
  endsAt: { bsonType: 'string' },
  timeZone: text(100),
  venueName: text(100),
  city: text(100),
  address: text(250),
});

/**
 * Raccolte di Notification: le email da spedire e le modifiche di cui avvisare i clienti.
 * Le applica lo script di installazione (scripts/mongo-setup.mjs) con l'amministratore.
 */
export const notificationSchema: SchemaDefinition = {
  deliveries: {
    validator: {
      $jsonSchema: exact(
        {
          _id: text(400),
          kind: { enum: ['CONFERMA', 'PREPARA_AVVISI', 'AVVISO'] },
          state: { enum: ['PENDING', 'SENT', 'SKIPPED', 'DEAD'] },
          attempts: integer(0),
          nextRunAt: date,
          lease: nullable(uuid),
          traceparent: { bsonType: ['string', 'null'], maxLength: 64 },
          createdAt: date,
        },
        { alertId: text(60), email: text(320), copied: { bsonType: 'bool' } },
      ),
      // L'indirizzo di un cliente resta scritto solo finché l'avviso è da spedire.
      $expr: {
        $or: [{ $eq: ['$state', 'PENDING'] }, { $eq: [{ $type: '$email' }, 'missing'] }],
      },
    },
    indexes: [
      { name: 'deliveries_due', key: { state: 1, nextRunAt: 1, _id: 1 } },
      { name: 'deliveries_alert', key: { alertId: 1 } },
    ],
  },
  alerts: {
    validator: {
      $jsonSchema: exact({
        _id: text(60),
        eventId: uuid,
        organizerId: uuid,
        title: text(160),
        changeVersion: integer(1),
        previous: whenWhere,
        current: whenWhere,
        changedAt: date,
        recipients: nullable(integer(0)),
        sent: integer(0),
        failed: integer(0),
        outcome: { enum: [...ALERT_OUTCOMES, null] },
      }),
    },
    // L'ultima modifica conosciuta di un evento.
    indexes: [{ name: 'alerts_event', key: { eventId: 1, changeVersion: -1 } }],
  },
  backfills: {
    validator: { $jsonSchema: exact({ _id: text(60), doneAt: date, count: integer(0) }) },
    indexes: [],
  },
  // Messaggi in uscita (avvisi.esito) e già ricevuti (inbox), salvati insieme al dato.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, notificationSchema);
}
