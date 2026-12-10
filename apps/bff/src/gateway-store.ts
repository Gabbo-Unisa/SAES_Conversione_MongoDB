import { createHash } from 'node:crypto';
import { MongoServerError, type Document } from 'mongodb';
import { createMongoClient, databaseName, pingMongo } from '@eventflow/mongo';
import { ApiError } from '@eventflow/service-runtime';
import type { AuthConfig } from './auth/config';

/** Finestra dei limiti di richieste: si conta per un minuto dalla prima richiesta. */
export const RATE_LIMIT_WINDOW_MS = 60_000;
const DUPLICATE_KEY = 11000;
const SERVER_SELECTION_TIMEOUT_MS = 2_000;

/** Contatore delle richieste di una persona (o di un servizio) nella finestra corrente. */
export type RateCounter = { _id: string; count: number; windowEndsAt: Date };

/** Connessioni del tempo reale aperte da una persona o da un indirizzo, su tutte le copie. */
export type StreamLeases = {
  _id: string;
  leases: { id: string; expiresAt: Date }[];
  expiresAt: Date;
};

/** Chiave dei documenti: impronta SHA-256, così nel database non restano email o indirizzi. */
export const storeKey = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * Il database del BFF su MongoDB (fino al passo 3 della migrazione era Redis). Contiene solo dati
 * di passaggio, che MongoDB cancella da solo alla scadenza (indici TTL):
 * - i contatori dei limiti di richieste;
 * - le connessioni aperte del tempo reale, per il massimo per persona e per indirizzo.
 * Valgono per tutte le copie del BFF, perché stanno nello stesso database. Le sessioni non sono
 * qui: le tiene Identity.
 */
export class GatewayStore {
  readonly client;
  readonly db;
  constructor(config: AuthConfig) {
    this.client = createMongoClient(config.BFF_MONGODB_URL, 'bff', {
      // Se MongoDB non risponde, meglio un 503 subito che una richiesta appesa.
      serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
    });
    this.db = this.client.db(databaseName(config.BFF_MONGODB_URL));
  }
  get rateCounters() {
    return this.db.collection<RateCounter>('rate_limit');
  }
  get streamLeases() {
    return this.db.collection<StreamLeases>('stream_lease');
  }
  /**
   * Il BFF parte anche se MongoDB non risponde ancora: il driver si collega alla prima operazione
   * e intanto il controllo di prontezza (/health/ready) risponde 503.
   */
  async onModuleInit() {
    await this.client.connect().catch(() => {});
  }
  async onModuleDestroy() {
    await this.client.close();
  }
  /** Esegue un'operazione sul database; se MongoDB non risponde, la richiesta riceve un 503. */
  async execute<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        503,
        'GATEWAY_UNAVAILABLE',
        'Il servizio non è disponibile al momento. Riprova tra poco.',
      );
    }
  }
  ping() {
    return pingMongo(this.db);
  }
  /**
   * Al massimo `limit` richieste al minuto per `identity`. Lettura e aumento del contatore sono
   * un'unica operazione sul documento, con l'orologio del database ($$NOW): due copie del BFF
   * che contano nello stesso istante non si sovrascrivono.
   */
  async rateLimit(identity: string, limit: number) {
    const counter = await this.execute(() => this.count(storeKey(identity)));
    if (counter > limit)
      throw new ApiError(429, 'RATE_LIMITED', 'Troppe richieste. Riprova tra un minuto.');
  }
  private async count(_id: string, retry = true): Promise<number> {
    const open = { $gt: ['$windowEndsAt', '$$NOW'] };
    const update: Document[] = [
      {
        $set: {
          // Finestra ancora aperta: +1. Finestra chiusa (o documento nuovo): si riparte da 1.
          count: { $cond: [open, { $add: ['$count', 1] }, 1] },
          windowEndsAt: {
            $cond: [open, '$windowEndsAt', { $add: ['$$NOW', RATE_LIMIT_WINDOW_MS] }],
          },
        },
      },
    ];
    try {
      const counter = await this.rateCounters.findOneAndUpdate({ _id }, update, {
        upsert: true,
        returnDocument: 'after',
      });
      return counter?.count ?? 1;
    } catch (error) {
      // Due prime richieste nello stesso istante: una crea il contatore, l'altra lo ritrova.
      if (retry && error instanceof MongoServerError && error.code === DUPLICATE_KEY)
        return this.count(_id, false);
      throw error;
    }
  }
}
