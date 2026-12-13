import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';

const uuid = {
  bsonType: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const text = (maxLength: number) => ({ bsonType: 'string', minLength: 1, maxLength });
const accountId = { bsonType: 'string', pattern: '^[\\w:-]{1,128}$' };
const staffCode = { bsonType: 'string', pattern: '^ADD-[A-Z2-9]{6}$' };
const date = { bsonType: 'date' };
const version = { bsonType: 'int', minimum: 1 };

/**
 * Raccolte di Ticket, con le regole (validatori) e gli indici. Le applica lo script di
 * installazione (scripts/mongo-setup.mjs) con l'amministratore: il servizio può solo leggere e
 * scrivere i dati.
 */
export const ticketsSchema: SchemaDefinition = {
  tickets: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: [
          '_id',
          'orderId',
          'eventId',
          'organizerId',
          'buyerSubject',
          'seatId',
          'row',
          'number',
          'sectorName',
          'categoryName',
          'qrHash',
          'qrKeyId',
          'qrEncrypted',
          'issuedAt',
          'entry',
        ],
        properties: {
          _id: uuid,
          orderId: uuid,
          eventId: uuid,
          organizerId: uuid,
          buyerSubject: text(255),
          seatId: text(64),
          row: { bsonType: 'int', minimum: 1 },
          number: { bsonType: 'int', minimum: 1 },
          sectorName: { bsonType: 'string', maxLength: 60 },
          categoryName: text(60),
          qrHash: { bsonType: 'string', pattern: '^[0-9a-f]{64}$' },
          qrKeyId: { bsonType: 'string', pattern: '^[a-z0-9-]{1,32}$' },
          qrEncrypted: { bsonType: 'binData' },
          issuedAt: date,
          // null finché il biglietto è Emesso; l'ingresso lo rende Utilizzato (UC-ACS-03).
          entry: {
            oneOf: [
              { bsonType: 'null' },
              {
                bsonType: 'object',
                required: ['requestId', 'at', 'staffCode', 'userId'],
                additionalProperties: false,
                properties: { requestId: uuid, at: date, staffCode, userId: accountId },
              },
            ],
          },
        },
      },
    },
    indexes: [
      // Il codice letto dal QR porta a un solo biglietto.
      { name: 'tickets_qr', key: { qrHash: 1 }, options: { unique: true } },
      // Un biglietto per posto di ogni ordine: un messaggio ripetuto non crea doppioni.
      { name: 'tickets_order_seat', key: { orderId: 1, seatId: 1 }, options: { unique: true } },
      // Una richiesta di ingresso registra al massimo un ingresso (richiesta ripetuta: «recuperato»).
      {
        name: 'tickets_entry_request',
        key: { 'entry.requestId': 1 },
        options: {
          unique: true,
          partialFilterExpression: { 'entry.requestId': { $type: 'string' } },
        },
      },
      // I biglietti di un ordine, per il cliente che l'ha comprato (UC-ACQ-05).
      { name: 'tickets_buyer', key: { buyerSubject: 1, orderId: 1 } },
      // Tutti i biglietti di un cliente, dagli acquisti più recenti («I miei biglietti»).
      {
        name: 'tickets_buyer_recent',
        key: {
          buyerSubject: 1,
          issuedAt: -1,
          orderId: 1,
          sectorName: 1,
          row: 1,
          number: 1,
          _id: 1,
        },
      },
      // I biglietti emessi di un evento, per il suo gestore (UC-REP-01).
      {
        name: 'tickets_event',
        key: { organizerId: 1, eventId: 1, sectorName: 1, row: 1, number: 1, _id: 1 },
      },
    ],
  },
  events: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'organizerId', 'title', 'status', 'schedule', 'version', 'updatedAt'],
        properties: {
          _id: uuid,
          organizerId: uuid,
          title: text(160),
          status: { enum: ['BOZZA', 'PUBBLICATO'] },
          schedule: {
            oneOf: [
              { bsonType: 'null' },
              {
                bsonType: 'object',
                required: ['startsAt', 'endsAt', 'timeZone', 'city', 'address'],
                additionalProperties: false,
                properties: {
                  startsAt: date,
                  endsAt: date,
                  timeZone: text(100),
                  city: text(100),
                  address: text(250),
                },
              },
            ],
          },
          version,
          updatedAt: date,
        },
      },
      // Un evento pubblicato ha sempre data e luogo.
      $expr: { $or: [{ $eq: ['$status', 'BOZZA'] }, { $ne: ['$schedule', null] }] },
    },
    indexes: [{ name: 'events_organizer', key: { organizerId: 1, 'schedule.startsAt': 1 } }],
  },
  staff: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: [
          '_id',
          'organizerId',
          'staffCode',
          'email',
          'givenName',
          'familyName',
          'active',
          'version',
          'updatedAt',
        ],
        properties: {
          _id: accountId,
          organizerId: uuid,
          staffCode,
          email: text(254),
          givenName: text(100),
          familyName: text(100),
          active: { bsonType: 'bool' },
          version,
          updatedAt: date,
          touchedAt: date,
        },
      },
    },
    indexes: [{ name: 'staff_organizer', key: { organizerId: 1, familyName: 1, givenName: 1 } }],
  },
  assignments: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: [
          '_id',
          'eventId',
          'organizerId',
          'userId',
          'assignedAt',
          'assignedBy',
          'touchedAt',
        ],
        properties: {
          _id: { bsonType: 'string', maxLength: 200 },
          eventId: uuid,
          organizerId: uuid,
          userId: accountId,
          assignedAt: date,
          assignedBy: accountId,
          touchedAt: date,
        },
      },
      // L'id è «evento:addetto»: la stessa coppia non si assegna due volte.
      $expr: { $eq: ['$_id', { $concat: ['$eventId', ':', '$userId'] }] },
    },
    indexes: [
      { name: 'assignments_event', key: { eventId: 1 } },
      { name: 'assignments_staff', key: { userId: 1, eventId: 1 } },
    ],
  },
  deliveries: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'state', 'attempts', 'nextRunAt', 'lease', 'traceparent', 'createdAt'],
        properties: {
          _id: uuid,
          state: { enum: ['PENDING', 'SENT', 'SKIPPED', 'DEAD'] },
          attempts: { bsonType: 'int', minimum: 0 },
          nextRunAt: date,
          lease: { bsonType: ['string', 'null'] },
          traceparent: { bsonType: ['string', 'null'] },
          createdAt: date,
        },
      },
    },
    indexes: [{ name: 'deliveries_due', key: { state: 1, nextRunAt: 1, _id: 1 } }],
  },
  // Messaggi in uscita (outbox) e già ricevuti (inbox), salvati insieme al dato.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, ticketsSchema);
}
