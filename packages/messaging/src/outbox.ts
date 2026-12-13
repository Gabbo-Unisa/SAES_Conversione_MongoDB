import type { EventEnvelope } from '@eventflow/event-contracts';

/** Per quanti secondi chi prende un messaggio dall'outbox lo tiene per sé (prenotazione). */
export const outboxLeaseSeconds = 30;
const retryBaseMs = 500;
const retryCapMs = 60_000;
const retryMaxExponent = 7;
const retryJitterMs = 500;

/** Attesa prima di riprovare a pubblicare: raddoppia a ogni tentativo, fino a un minuto. */
export function outboxRetryDelay(attempts: number) {
  return (
    Math.min(retryCapMs, retryBaseMs * 2 ** Math.min(attempts, retryMaxExponent)) +
    Math.floor(Math.random() * retryJitterMs)
  );
}

export type ClaimedMessage = {
  id: string;
  envelope: EventEnvelope;
  attempts: number;
  lease: string;
};

/**
 * Dove aspettano i messaggi in uscita: MongoOutbox (@eventflow/mongo). Il MessageWorker usa solo
 * questi due metodi, quindi non sa quale database c'è sotto.
 */
export interface OutboxStore {
  claim(): Promise<ClaimedMessage | null>;
  settle(id: string, lease: string, sent: boolean, attempts: number): Promise<void>;
}
