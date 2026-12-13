import { MAX_ORDER_TOTAL_MINOR } from '@eventflow/event-contracts';
import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';
import { ATTEMPT_STATES } from './collections';

const uuid = {
  bsonType: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const text = (maxLength: number) => ({ bsonType: 'string', minLength: 1, maxLength });
const optionalText = (maxLength: number) => ({ bsonType: ['string', 'null'], maxLength });
const date = { bsonType: 'date' };
const amount = { bsonType: 'int', minimum: 1, maximum: MAX_ORDER_TOTAL_MINOR };
const count = { bsonType: 'int', minimum: 0 };

/** Oggetto con tutti e soli i campi elencati. */
const exact = (properties: Record<string, object>, optional: Record<string, object> = {}) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties: { ...properties, ...optional },
});

/**
 * Raccolte di Payment, con le regole (validatori) e gli indici. Le applica lo script di
 * installazione (scripts/mongo-setup.mjs) con l'amministratore: il servizio può solo leggere e
 * scrivere i dati.
 */
export const paymentsSchema: SchemaDefinition = {
  attempts: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        orderId: uuid,
        buyerSubject: text(255),
        amountMinor: amount,
        currency: { enum: ['EUR'] },
        deadline: date,
        provider: { enum: ['fake', 'stripe'] },
        providerPaymentId: optionalText(255),
        state: { enum: [...ATTEMPT_STATES] },
        reviewCode: optionalText(60),
        closeRequested: { bsonType: 'bool' },
        nextRunAt: date,
        lease: { bsonType: ['string', 'null'] },
        failures: count,
        traceparent: { bsonType: ['string', 'null'] },
        createdAt: date,
        updatedAt: date,
      }),
      $expr: {
        $and: [
          // Accettato o rifiutato: sempre con il pagamento del provider che lo dimostra.
          {
            $or: [
              { $not: [{ $in: ['$state', ['DA_PAGARE', 'ACCETTATO', 'RIFIUTATO']] }] },
              { $ne: ['$providerPaymentId', null] },
            ],
          },
          { $eq: [{ $eq: ['$state', 'DA_VERIFICARE'] }, { $ne: ['$reviewCode', null] }] },
        ],
      },
    },
    indexes: [
      // UC-ACQ-03, eccezione 3a: un ordine ha un solo tentativo di pagamento.
      { name: 'attempts_order', key: { orderId: 1 }, options: { unique: true } },
      // Un pagamento del provider vale per un solo tentativo.
      {
        name: 'attempts_provider',
        key: { providerPaymentId: 1 },
        options: {
          unique: true,
          partialFilterExpression: { providerPaymentId: { $type: 'string' } },
        },
      },
      // I tentativi aperti da ricontrollare.
      { name: 'attempts_due', key: { state: 1, nextRunAt: 1, _id: 1 } },
    ],
  },
  orders: {
    validator: {
      $jsonSchema: exact({ _id: uuid, closed: { bsonType: 'bool' }, updatedAt: date }),
    },
    indexes: [],
  },
  webhooks: {
    validator: {
      $jsonSchema: exact({
        _id: text(255),
        objectId: text(255),
        type: text(100),
        receivedAt: date,
        processedAt: { bsonType: ['date', 'null'] },
        reviewCode: optionalText(60),
        nextRunAt: date,
        failures: count,
        traceparent: { bsonType: ['string', 'null'] },
      }),
    },
    indexes: [{ name: 'webhooks_due', key: { processedAt: 1, nextRunAt: 1, _id: 1 } }],
  },
  fake_payments: {
    validator: {
      $jsonSchema: exact(
        {
          _id: text(255),
          attemptId: uuid,
          orderId: uuid,
          amountMinor: amount,
          currency: text(3),
          status: {
            enum: ['requires_action', 'processing', 'succeeded', 'declined', 'cancelled'],
          },
        },
        { settlesAt: date },
      ),
    },
    indexes: [{ name: 'fake_payments_attempt', key: { attemptId: 1 }, options: { unique: true } }],
  },
  backfills: {
    validator: { $jsonSchema: exact({ _id: text(60), doneAt: date, count }) },
    indexes: [],
  },
  // Messaggi in uscita (outbox) e già ricevuti (inbox), salvati insieme al dato.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, paymentsSchema);
}
