import {
  LIVE_RESERVATION_STATES,
  MAX_CATEGORY_QUANTITY,
  MAX_ORDER_TOTAL_MINOR,
  MAX_SEAT_PRICE_MINOR,
  RESERVATION_STATES,
  SEAT_STATES,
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
const integer = (minimum: number, maximum?: number) => ({
  bsonType: 'int',
  minimum,
  ...(maximum === undefined ? {} : { maximum }),
});
const hash = { bsonType: 'string', pattern: '^[0-9a-f]{64}$' };
const price = integer(0, MAX_SEAT_PRICE_MINOR);

/** Oggetto con i soli campi elencati: tutti obbligatori, tranne quelli di `optional`. */
const exact = (properties: Record<string, object>, optional: Record<string, object> = {}) => ({
  bsonType: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties: { ...properties, ...optional },
});
const eventPlace = { venueName: text(100, 0), city: text(100, 0), address: text(250, 0) };
const nullable = (schema: object) => ({ oneOf: [{ bsonType: 'null' }, schema] });

const place = {
  seatId: text(64),
  sectorName: text(60, 0),
  row: integer(1),
  number: integer(1),
  categoryId: text(32),
};
/** «Se lo stato è uno di questi, allora la condizione è vera; altrimenti è falsa.» */
const exactlyWhen = (states: readonly string[], condition: object) => ({
  $eq: [{ $in: ['$state', states] }, condition],
});

/**
 * Raccolte di Reservation, con le regole (validatori) e gli indici. Le applica lo script di
 * installazione (scripts/mongo-setup.mjs) con l'amministratore: il servizio può solo leggere e
 * scrivere i dati.
 */
export const reservationsSchema: SchemaDefinition = {
  sales: {
    validator: {
      $jsonSchema: exact(
        {
          _id: uuid,
          organizerId: uuid,
          title: text(160),
          currency: { enum: ['EUR'] },
          timeZone: text(100),
          startsAt: date,
          endsAt: date,
          salesStartsAt: date,
          salesEndsAt: date,
          categories: {
            bsonType: 'array',
            minItems: 1,
            items: exact(
              { id: text(32), name: text(60), priceMinor: price },
              {
                description: text(300),
                quantity: integer(1, MAX_CATEGORY_QUANTITY),
                salesStartsAt: date,
                salesEndsAt: date,
              },
            ),
          },
          paused: { bsonType: 'bool' },
          commandVersion: integer(0),
          version: integer(1),
          snapshotHash: hash,
          createdAt: date,
        },
        {
          place: exact(eventPlace),
          changeVersion: integer(1),
          refusedChange: exact({ version: integer(1), refusal: { bsonType: 'object' } }),
        },
      ),
      $expr: {
        $and: [
          { $lt: ['$startsAt', '$endsAt'] },
          { $lt: ['$salesStartsAt', '$salesEndsAt'] },
          { $lte: ['$salesEndsAt', '$startsAt'] },
        ],
      },
    },
    indexes: [],
  },
  seat_maps: {
    validator: { $jsonSchema: exact({ _id: uuid, map: { bsonType: 'object' } }) },
    indexes: [],
  },
  seats: {
    validator: {
      $jsonSchema: exact({
        _id: text(120),
        eventId: uuid,
        ...place,
        state: { enum: [...SEAT_STATES] },
        reservationId: nullable(uuid),
      }),
      // Libero = di nessuno; Riservato e Venduto = di una prenotazione.
      $expr: exactlyWhen(['LIBERO'], { $eq: ['$reservationId', null] }),
    },
    indexes: [
      // La mappa di un evento, già in ordine.
      { name: 'seats_map', key: { eventId: 1, sectorName: 1, row: 1, number: 1 } },
      // I posti liberi di una categoria, per la scelta per quantità: basta l'indice, senza
      // aprire i documenti.
      {
        name: 'seats_free',
        key: {
          eventId: 1,
          categoryId: 1,
          state: 1,
          sectorName: 1,
          row: 1,
          number: 1,
          seatId: 1,
        },
      },
    ],
  },
  stock: {
    validator: {
      $jsonSchema: exact({
        _id: text(120),
        eventId: uuid,
        categoryId: text(32),
        quantity: integer(1, MAX_CATEGORY_QUANTITY),
        held: integer(0),
        sold: integer(0),
      }),
      $expr: { $lte: [{ $add: ['$held', '$sold'] }, '$quantity'] },
    },
    indexes: [{ name: 'stock_event', key: { eventId: 1, categoryId: 1 } }],
  },
  reservations: {
    validator: {
      $jsonSchema: exact(
        {
          _id: uuid,
          eventId: uuid,
          organizerId: uuid,
          title: text(160),
          buyerSubject: text(255),
          requestKey: uuid,
          requestHash: hash,
          state: { enum: [...RESERVATION_STATES] },
          items: {
            bsonType: 'array',
            minItems: 1,
            maxItems: TICKETS_PER_RESERVATION_LIMIT,
            items: exact(
              { ...place, categoryName: text(60), priceMinor: price },
              { unnumbered: { bsonType: 'bool', enum: [true] } },
            ),
          },
          currency: { enum: ['EUR'] },
          totalMinor: integer(0, MAX_ORDER_TOTAL_MINOR),
          createdAt: date,
          expiresAt: date,
          payment: nullable(exact({ orderId: uuid, startedAt: date, deadline: date })),
          closedAt: { bsonType: ['date', 'null'] },
          version: integer(1),
        },
        { confirmed: exact({ ...eventPlace, startsAt: date, timeZone: text(100) }) },
      ),
      $expr: {
        $and: [
          { $lt: ['$createdAt', '$expiresAt'] },
          // Il totale è la somma dei prezzi dei posti.
          { $eq: ['$totalMinor', { $sum: '$items.priceMinor' }] },
          // Chiusa (Convertita, Scaduta, Annullata) esattamente quando c'è la data di chiusura.
          exactlyWhen(LIVE_RESERVATION_STATES, { $eq: ['$closedAt', null] }),
          // In pagamento e Convertita hanno un ordine; Attiva e Annullata no. Scaduta: dipende.
          {
            $or: [
              { $eq: ['$state', 'SCADUTA'] },
              exactlyWhen(['ATTIVA', 'ANNULLATA'], { $eq: ['$payment', null] }),
            ],
          },
        ],
      },
    },
    indexes: [
      // UC-ACQ-01: una sola prenotazione Attiva o In pagamento per cliente ed evento.
      {
        name: 'reservations_one_live',
        key: { eventId: 1, buyerSubject: 1 },
        options: {
          unique: true,
          partialFilterExpression: { state: { $in: [...LIVE_RESERVATION_STATES] } },
        },
      },
      // Una richiesta ripetuta ha la stessa chiave: non crea una seconda prenotazione.
      {
        name: 'reservations_request',
        key: { buyerSubject: 1, requestKey: 1 },
        options: { unique: true },
      },
      // Gli avvisi di variazione (UC-EVT-02): chi ha prenotato o comprato un evento.
      { name: 'reservations_holders', key: { eventId: 1, state: 1, createdAt: 1 } },
      // Il Timer: prenotazioni Attive scadute e pagamenti senza esito.
      { name: 'reservations_expiry', key: { state: 1, expiresAt: 1 } },
      { name: 'reservations_payment_deadline', key: { state: 1, 'payment.deadline': 1 } },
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
  return applySchema(db, reservationsSchema);
}
