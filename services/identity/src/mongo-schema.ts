import { applySchema, messagingSchema, type SchemaDefinition } from '@eventflow/mongo';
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
          mustChangePassword: { bsonType: ['bool', 'null'] },
          organizerId: optionalText(36),
          // Codice dell'addetto: ADD- e 6 caratteri (UC-STF-01).
          staffCode: { bsonType: ['string', 'null'], pattern: '^ADD-[A-Z2-9]{6}$' },
          staffVersion: { bsonType: ['int', 'null'], minimum: 1 },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    indexes: [
      // Un account per email: niente doppioni anche con due registrazioni nello stesso istante.
      { name: 'user_email', key: { email: 1 }, options: { unique: true } },
      // Il codice dell'addetto è univoco tra tutti gli organizzatori.
      {
        name: 'user_staff_code',
        key: { staffCode: 1 },
        options: { unique: true, partialFilterExpression: { staffCode: { $type: 'string' } } },
      },
      // Gli addetti di un organizzatore, in ordine di cognome.
      {
        name: 'user_organizer',
        key: { organizerId: 1, role: 1, familyName: 1 },
        options: { partialFilterExpression: { organizerId: { $type: 'string' } } },
      },
    ],
  },
  // UC-ADM-01: gli organizzatori (tenant), ognuno con il suo gestore.
  organizer: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'name', 'contactEmail', 'managerId', 'version', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string', pattern: '^[0-9a-f-]{36}$' },
          name: { bsonType: 'string', minLength: 2, maxLength: 100 },
          contactEmail: text(254),
          managerId: { bsonType: 'objectId' },
          version: { bsonType: 'int', minimum: 1 },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    indexes: [
      // Denominazione unica senza distinguere maiuscole e minuscole (collation di forza 2):
      // vale anche per due registrazioni nello stesso istante.
      {
        name: 'organizer_name',
        key: { name: 1 },
        options: { unique: true, collation: { locale: 'it', strength: 2 } },
      },
      { name: 'organizer_manager', key: { managerId: 1 }, options: { unique: true } },
    ],
  },
  session: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['token', 'userId', 'expiresAt'],
        properties: {
          token: text(512),
          expiresAt: { bsonType: 'date' },
          // Ultima attività dell'utente: dopo 30 minuti senza attività la sessione scade.
          lastSeenAt: { bsonType: ['date', 'null'] },
        },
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
  // Lavori dell'installazione da fare una volta sola: un documento per lavoro, con la data.
  backfills: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'doneAt'],
        properties: {
          _id: text(100),
          doneAt: { bsonType: 'date' },
          count: { bsonType: ['int', 'long'], minimum: 0 },
        },
      },
    },
    indexes: [],
  },
  // Messaggi in uscita verso RabbitMQ (organizzatori e addetti), salvati insieme al dato.
  ...messagingSchema,
};

export function applyMongoSchema(db: Db) {
  return applySchema(db, identitySchema);
}
