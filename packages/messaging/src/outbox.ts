import { randomUUID } from 'node:crypto';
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
 * Dove aspettano i messaggi in uscita: Outbox (PostgreSQL, qui sotto) oppure MongoOutbox
 * (@eventflow/mongo). Il MessageWorker usa solo questi due metodi.
 */
export interface OutboxStore {
  claim(): Promise<ClaimedMessage | null>;
  settle(id: string, lease: string, sent: boolean, attempts: number): Promise<void>;
}

export type SqlExecutor = <T>(sql: string, ...values: unknown[]) => Promise<T>;
export class Outbox implements OutboxStore {
  constructor(private readonly query: SqlExecutor) {}
  async claim(): Promise<ClaimedMessage | null> {
    const lease = randomUUID();
    const rows = await this.query<{ id: string; envelope: EventEnvelope; attempts: number }[]>(
      `UPDATE "Outbox" SET "lease" = $1::uuid, "availableAt" = clock_timestamp() + $2::int * interval '1 second', "attempts" = "attempts" + 1
       WHERE "id" = (SELECT "id" FROM "Outbox" WHERE "sentAt" IS NULL AND "availableAt" <= clock_timestamp()
         ORDER BY "availableAt", "id" FOR UPDATE SKIP LOCKED LIMIT 1)
       RETURNING "id", "envelope", "attempts"`,
      lease,
      outboxLeaseSeconds,
    );
    return rows[0] ? { ...rows[0], lease } : null;
  }
  async settle(id: string, lease: string, sent: boolean, attempts: number) {
    const delay = outboxRetryDelay(attempts);
    await this.query(
      `UPDATE "Outbox" SET "sentAt" = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END,
       "lease" = NULL, "availableAt" = clock_timestamp() + $4 * interval '1 millisecond'
       WHERE "id" = $1::uuid AND "lease" = $2::uuid`,
      id,
      lease,
      sent,
      delay,
    );
  }
}
