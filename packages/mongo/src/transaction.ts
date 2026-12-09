import { setTimeout as sleep } from 'node:timers/promises';
import {
  MongoError,
  MongoServerError,
  type ClientSession,
  type MongoClient,
  type TransactionOptions,
} from 'mongodb';

const DUPLICATE_KEY = 11000;
const MAX_DUPLICATE_KEY_RETRIES = 5;
const RETRY_BASE_DELAY_MS = 4;
const RETRY_MAX_DELAY_MS = 200;
/** Per quanto tempo, al massimo, si aspetta che le altre copie confermino una scrittura. */
const CONFIRMATION_TIMEOUT_MS = 4000;

/** Il tempo massimo della richiesta è scaduto: il servizio risponderà «riprova». */
export class TooLateError extends Error {
  constructor() {
    super('Tempo massimo della richiesta superato');
    this.name = 'TooLateError';
  }
}

/** Un indice unico ha rifiutato un doppione. */
export const isDuplicateKey = (error: unknown) =>
  error instanceof MongoServerError && error.code === DUPLICATE_KEY;

/**
 * Opzioni di ogni transazione.
 * - readConcern «snapshot»: tutte le letture vedono la stessa fotografia dei dati.
 * - writeConcern «majority»: la transazione vale quando l'ha salvata la maggioranza delle copie.
 */
export const transactionOptions: TransactionOptions = {
  readPreference: 'primary',
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority', journal: true, wtimeoutMS: CONFIRMATION_TIMEOUT_MS },
};

export type TransactionSettings = {
  /**
   * Istante, in millisecondi come Date.now(), oltre il quale non si comincia un nuovo tentativo e
   * non si ripete la conferma. Di solito è la scadenza della richiesta HTTP.
   */
  deadline?: number;
};

const backoff = (attempt: number) =>
  Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** Math.min(attempt, 10)) *
  (0.5 + Math.random() / 2);

/**
 * La conferma finale. Se la risposta non arriva (la rete è caduta, o le altre copie non confermano
 * in tempo) l'esito è incerto: la conferma si può ripetere senza rischi, ma solo fino alla
 * scadenza. Dopo, l'errore arriva a chi ha chiamato, che risponderà «riprova».
 */
async function commit(session: ClientSession, late: () => boolean) {
  for (;;) {
    try {
      await session.commitTransaction();
      return;
    } catch (error) {
      const uncertain =
        error instanceof MongoError && error.hasErrorLabel('UnknownTransactionCommitResult');
      if (!uncertain || late()) throw error;
      await sleep(RETRY_BASE_DELAY_MS);
    }
  }
}

/**
 * Esegue `work` in una transazione: tutto o niente.
 *
 * La transazione lavora su una fotografia dei dati presa all'inizio. Se nel frattempo un'altra
 * transazione scrive uno degli stessi documenti, MongoDB interrompe questa: non la mette in fila,
 * come fa PostgreSQL con SELECT … FOR UPDATE. Allora `work` riparte da capo con una fotografia
 * nuova, e vede la scrittura dell'altra. Succede lo stesso quando un indice unico rifiuta un
 * doppione.
 *
 * Quindi `work` può girare più volte. Deve solo leggere e scrivere nel database, sempre con la
 * `session` che riceve, senza altri effetti (niente email, niente chiamate ad altri servizi).
 * Gli errori non vanno catturati dentro `work`: devono interrompere la transazione.
 */
export async function runTransaction<T>(
  client: MongoClient,
  work: (session: ClientSession) => Promise<T>,
  { deadline = Number.POSITIVE_INFINITY }: TransactionSettings = {},
): Promise<T> {
  const late = () => Date.now() >= deadline;
  const session = client.startSession();
  try {
    for (let duplicates = 0; ; duplicates++) {
      try {
        // withTransaction ripete la funzione quando MongoDB segnala un conflitto con un'altra
        // transazione, e tra un tentativo e l'altro aspetta un po' di più.
        return await session.withTransaction(async () => {
          if (late()) throw new TooLateError();
          const result = await work(session);
          await commit(session, late);
          return result;
        }, transactionOptions);
      } catch (error) {
        // Per il driver un doppione rifiutato da un indice unico non è un conflitto da ripetere:
        // si riparte qui, con una transazione nuova che vedrà il documento dell'altra.
        if (!isDuplicateKey(error) || duplicates >= MAX_DUPLICATE_KEY_RETRIES || late())
          throw error;
        await sleep(backoff(duplicates + 1));
      }
    }
  } finally {
    await session.endSession();
  }
}
