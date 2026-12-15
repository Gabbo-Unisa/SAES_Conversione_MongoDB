import {
  MAX_COMMISSION_BASIS_POINTS,
  MAX_ORDER_TOTAL_MINOR,
  MAX_SEAT_PRICE_MINOR,
  ORDER_CANCEL_REASONS,
  ORDER_STATES,
  TICKETS_PER_RESERVATION_LIMIT,
} from '@eventflow/event-contracts';
import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';

const uuid = {
  bsonType: 'string',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
};
const text = (maxLength: number, minLength = 1) => ({ bsonType: 'string', minLength, maxLength });
const date = { bsonType: 'date' };
const optionalDate = { bsonType: ['date', 'null'] };
const integer = (minimum: number, maximum?: number) => ({
  bsonType: 'int',
  minimum,
  ...(maximum === undefined ? {} : { maximum }),
});
const sealed = { bsonType: ['binData', 'null'] };
const rate = integer(0, MAX_COMMISSION_BASIS_POINTS);
const provider = { enum: ['fake', 'stripe'] };

/** Oggetto con i soli campi elencati: tutti obbligatori, tranne quelli di `optional`. */
const exact = (properties: Record<string, object>, optional: Record<string, object> = {}) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties: { ...properties, ...optional },
});
const nullable = (schema: object) => ({ oneOf: [{ bsonType: 'null' }, schema] });

/** «Il campo è pieno se, e solo se, l'ordine è in uno di questi stati.» */
const filledOnlyWhen = (states: readonly string[], field: string) => ({
  $eq: [{ $in: ['$state', states] }, { $ne: [`$${field}`, null] }],
});
const PAID = ['PAGATO', 'COMPLETATO'];

/**
 * Raccolte di Order, con le regole (validatori) e gli indici. Le applica lo script di
 * installazione (scripts/mongo-setup.mjs) con l'amministratore: il servizio può solo leggere e
 * scrivere i dati.
 */
export const ordersSchema: SchemaDefinition = {
  orders: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        reservationId: uuid,
        eventId: uuid,
        organizerId: uuid,
        title: text(160),
        buyerSubject: text(255),
        contact: exact({ email: sealed, firstName: sealed, lastName: sealed }),
        requestKey: uuid,
        items: {
          bsonType: 'array',
          minItems: 1,
          maxItems: TICKETS_PER_RESERVATION_LIMIT,
          items: exact(
            {
              seatId: text(64),
              sectorName: text(60, 0),
              row: integer(1),
              number: integer(1),
              categoryId: text(32),
              categoryName: text(60),
              priceMinor: integer(0, MAX_SEAT_PRICE_MINOR),
            },
            { unnumbered: { bsonType: 'bool', enum: [true] } },
          ),
        },
        currency: { enum: ['EUR'] },
        totalMinor: integer(0, MAX_ORDER_TOTAL_MINOR),
        state: { enum: [...ORDER_STATES] },
        createdAt: date,
        paymentDeadline: date,
        paymentStarted: { bsonType: 'bool' },
        payment: nullable(
          exact({
            attemptId: uuid,
            provider,
            providerPaymentId: text(255),
            verifiedAt: date,
          }),
        ),
        commission: nullable(
          exact({
            basisPoints: rate,
            commissionMinor: integer(0),
            netMinor: integer(0),
          }),
        ),
        paidAt: optionalDate,
        completedAt: optionalDate,
        cancelledAt: optionalDate,
        cancelReason: { enum: [null, ...ORDER_CANCEL_REASONS] },
        version: integer(1),
      }),
      $expr: {
        $and: [
          { $eq: ['$totalMinor', { $sum: '$items.priceMinor' }] },
          filledOnlyWhen(PAID, 'paidAt'),
          filledOnlyWhen(PAID, 'payment'),
          filledOnlyWhen(PAID, 'commission'),
          filledOnlyWhen(['COMPLETATO'], 'completedAt'),
          filledOnlyWhen(['ANNULLATO'], 'cancelledAt'),
          filledOnlyWhen(['ANNULLATO'], 'cancelReason'),
          // Commissione più ricavo netto danno sempre l'importo lordo.
          {
            $or: [
              { $eq: ['$commission', null] },
              {
                $eq: [
                  '$totalMinor',
                  { $add: ['$commission.commissionMinor', '$commission.netMinor'] },
                ],
              },
            ],
          },
        ],
      },
    },
    indexes: [
      // Una prenotazione ha al massimo un ordine in attesa o pagato.
      {
        name: 'orders_one_open',
        key: { reservationId: 1 },
        options: {
          unique: true,
          partialFilterExpression: { state: { $in: ['IN_ATTESA', ...PAID] } },
        },
      },
      // Una richiesta ripetuta ha la stessa chiave: non crea un secondo ordine.
      {
        name: 'orders_request',
        key: { buyerSubject: 1, requestKey: 1 },
        options: { unique: true },
      },
      // Gli ordini di un cliente, dal più recente.
      { name: 'orders_buyer', key: { buyerSubject: 1, createdAt: -1, _id: 1 } },
      // Gli ordini completati di un evento (UC-REP-01), dal pagamento più recente.
      { name: 'orders_event', key: { organizerId: 1, eventId: 1, state: 1, paidAt: -1, _id: 1 } },
      // Gli ordini rimasti in attesa oltre il tempo massimo (StaleOrders).
      {
        name: 'orders_waiting',
        key: { paymentDeadline: 1 },
        options: { partialFilterExpression: { state: 'IN_ATTESA' } },
      },
    ],
  },
  late_payments: {
    validator: {
      $jsonSchema: exact({
        _id: uuid,
        orderId: uuid,
        eventId: uuid,
        organizerId: uuid,
        provider,
        providerPaymentId: text(255),
        amountMinor: integer(0, MAX_ORDER_TOTAL_MINOR),
        currency: { enum: ['EUR'] },
        verifiedAt: date,
        recordedAt: date,
      }),
    },
    indexes: [{ name: 'late_payments_order', key: { orderId: 1 } }],
  },
  commission_rates: {
    validator: {
      $jsonSchema: exact({
        _id: integer(1),
        basisPoints: rate,
        previousBasisPoints: { ...rate, bsonType: ['int', 'null'] },
        changedBy: nullable(exact({ id: text(255), name: text(200) })),
        at: date,
      }),
      // Solo la prima voce non ha un valore precedente né un autore, e ogni voce cambia il valore.
      $expr: {
        $and: [
          { $eq: [{ $eq: ['$_id', 1] }, { $eq: ['$previousBasisPoints', null] }] },
          { $eq: [{ $eq: ['$_id', 1] }, { $eq: ['$changedBy', null] }] },
          { $ne: ['$basisPoints', '$previousBasisPoints'] },
        ],
      },
    },
    indexes: [],
  },
  backfills: {
    validator: { $jsonSchema: exact({ _id: text(60), doneAt: date, count: integer(0) }) },
    indexes: [],
  },
  // Messaggi in uscita (outbox) e già ricevuti (inbox), salvati insieme al dato.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, ordersSchema);
}
