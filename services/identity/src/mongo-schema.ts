import { applySchema, type SchemaDefinition } from '@eventflow/mongo';
import type { Db } from 'mongodb';

const text = (maxLength: number) => ({ bsonType: 'string', maxLength });
const optionalText = (maxLength: number) => ({ bsonType: ['string', 'null'], maxLength });

/**
 * Raccolte di Better Auth nel database di Identity, con le regole e gli indici che l'adattatore
 * per MongoDB non crea da solo. Le applica lo script di installazione (scripts/mongo-setup.mjs).
 */
export const identitySchema: SchemaDefinition = {
  user: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['email', 'name', 'emailVerified', 'createdAt', 'updatedAt'],
        properties: {
          email: text(254),
          name: text(200),
          emailVerified: { bsonType: 'bool' },
          givenName: optionalText(100),
          familyName: optionalText(100),
          role: optionalText(200),
          banned: { bsonType: ['bool', 'null'] },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    // Un account per email: niente doppioni anche con due registrazioni nello stesso istante.
    indexes: [{ name: 'user_email', key: { email: 1 }, options: { unique: true } }],
  },
  session: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['token', 'userId', 'expiresAt'],
        properties: { token: text(512), expiresAt: { bsonType: 'date' } },
      },
    },
    indexes: [
      { name: 'session_token', key: { token: 1 }, options: { unique: true } },
      { name: 'session_user', key: { userId: 1 } },
      // Le sessioni scadute spariscono da sole.
      { name: 'session_expiry', key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
    ],
  },
  account: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['accountId', 'providerId', 'userId'],
        properties: { accountId: text(255), providerId: text(64) },
      },
    },
    indexes: [
      // Un account Google (o un'email con password) appartiene a un solo utente.
      {
        name: 'account_provider',
        key: { providerId: 1, accountId: 1 },
        options: { unique: true },
      },
      { name: 'account_user', key: { userId: 1 } },
    ],
  },
  verification: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['identifier', 'value', 'expiresAt'],
        properties: { identifier: text(512), expiresAt: { bsonType: 'date' } },
      },
    },
    indexes: [
      { name: 'verification_identifier', key: { identifier: 1 } },
      { name: 'verification_expiry', key: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
    ],
  },
  jwks: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['publicKey', 'privateKey', 'createdAt'],
        properties: { publicKey: { bsonType: 'string' }, privateKey: { bsonType: 'string' } },
      },
    },
    indexes: [],
  },
  rateLimit: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['key', 'count', 'lastRequest'],
        properties: { key: text(512) },
      },
    },
    indexes: [{ name: 'rate_limit_key', key: { key: 1 }, options: { unique: true } }],
  },
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, identitySchema);
}
