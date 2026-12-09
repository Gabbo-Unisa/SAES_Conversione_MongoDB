import { MongoClient, type Db, type MongoClientOptions } from 'mongodb';

const PING_TIMEOUT_MS = 2000;

/**
 * Impostazioni comuni a tutti i microservizi.
 * - Una scrittura vale quando l'ha salvata su disco la maggioranza delle copie (2 su 3): se la
 *   copia principale si guasta subito dopo, il dato non si perde.
 * - Le letture si fanno sulla copia principale e vedono solo dati confermati dalla maggioranza,
 *   cioè dati che un cambio di copia principale non può cancellare.
 * - Il driver ripete da solo, una volta, un'operazione interrotta da un cambio di copia principale.
 */
export const mongoDefaults = {
  writeConcern: { w: 'majority', journal: true },
  readConcern: { level: 'majority' },
  readPreference: 'primary',
  retryWrites: true,
  retryReads: true,
  serverSelectionTimeoutMS: 10_000,
  connectTimeoutMS: 5_000,
  maxPoolSize: 20,
} satisfies MongoClientOptions;

/** Crea il client di un microservizio. Il nome (appName) compare nei log di MongoDB. */
export function createMongoClient(url: string, appName: string, options: MongoClientOptions = {}) {
  return new MongoClient(url, { ...mongoDefaults, appName, ...options });
}

/** Il database scritto nell'indirizzo: mongodb://utente:password@host/<database>?opzioni */
export function databaseName(url: string) {
  const name = /^mongodb(?:\+srv)?:\/\/[^/]*\/([^?]+)/.exec(url)?.[1];
  if (!name) throw new Error("L'indirizzo di MongoDB deve indicare il database del servizio");
  return decodeURIComponent(name);
}

/**
 * Controllo di prontezza: la copia principale risponde entro due secondi. Senza copia principale
 * il servizio non può scrivere, quindi non è pronto a ricevere richieste.
 */
export async function pingMongo(db: Db, timeoutMs = PING_TIMEOUT_MS) {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('MongoDB non risponde')), timeoutMs);
  });
  try {
    await Promise.race([db.command({ ping: 1 }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
