import { applySchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';

// Le chiavi sono impronte SHA-256 (storeKey in gateway-store.ts).
const hash = { bsonType: 'string', pattern: '^[a-f0-9]{64}$' };

/**
 * Raccolte del BFF (database «bff»). Le applica lo script di installazione
 * (scripts/mongo-setup.mjs). Gli indici TTL fanno cancellare a MongoDB i documenti scaduti: il
 * controllo gira circa una volta al minuto, quindi il codice non si fida della cancellazione e
 * guarda sempre anche la data di scadenza.
 */
export const bffSchema: SchemaDefinition = {
  rate_limit: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'count', 'windowEndsAt'],
        additionalProperties: false,
        properties: {
          _id: hash,
          count: { bsonType: ['int', 'long'], minimum: 1 },
          windowEndsAt: { bsonType: 'date' },
        },
      },
    },
    indexes: [
      {
        name: 'rate_limit_expiry',
        key: { windowEndsAt: 1 },
        options: { expireAfterSeconds: 0 },
      },
    ],
  },
  stream_lease: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'leases', 'expiresAt'],
        additionalProperties: false,
        properties: {
          _id: hash,
          leases: {
            bsonType: 'array',
            maxItems: 10000,
            items: {
              bsonType: 'object',
              required: ['id', 'expiresAt'],
              additionalProperties: false,
              properties: {
                id: { bsonType: 'string', maxLength: 64 },
                expiresAt: { bsonType: 'date' },
              },
            },
          },
          expiresAt: { bsonType: 'date' },
        },
      },
    },
    indexes: [
      {
        name: 'stream_lease_expiry',
        key: { expiresAt: 1 },
        options: { expireAfterSeconds: 0 },
      },
    ],
  },
};

export async function applyMongoSchema(db: Db) {
  await applySchema(db, bffSchema);
}
