import { MongoError, type ClientSession, type MongoClient } from 'mongodb';
import { runTransaction, TooLateError } from '@eventflow/mongo';
import { ApiError } from '@eventflow/service-runtime';

/** Quanto può aspettare una richiesta contesa prima di rispondere «riprova». */
const REQUEST_TIMEOUT_MS = 5000;

const isBusy = (error: unknown) =>
  error instanceof TooLateError ||
  (error instanceof MongoError &&
    (error.hasErrorLabel('TransientTransactionError') ||
      error.hasErrorLabel('UnknownTransactionCommitResult')));

/**
 * Una transazione che risponde a una richiesta HTTP. Se il tempo finisce (troppi clienti sugli
 * stessi posti, o MongoDB in difficoltà) la risposta è «riprova»: la richiesta ripetuta ha la
 * stessa chiave, quindi se la prima era andata a buon fine si ritrova il suo risultato.
 */
export async function answering<T>(
  client: MongoClient,
  work: (session: ClientSession) => Promise<T>,
) {
  try {
    return await runTransaction(client, work, { deadline: Date.now() + REQUEST_TIMEOUT_MS });
  } catch (error) {
    if (!isBusy(error)) throw error;
    throw new ApiError(
      503,
      'RESERVATIONS_BUSY',
      'Ci sono troppe richieste in questo momento. Riprova tra qualche secondo.',
    );
  }
}
