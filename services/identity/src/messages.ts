import type { ClientSession, Db } from 'mongodb';
import { message, type EventEnvelope } from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';

/**
 * Mette un messaggio di Identity nell'outbox, nella stessa transazione del dato: se il dato viene
 * salvato, il messaggio partirà di sicuro verso RabbitMQ (lo pubblica il MessageWorker).
 */
export function publish(
  db: Db,
  session: ClientSession,
  eventType: string,
  aggregateId: string,
  version: number,
  data: EventEnvelope['data'],
) {
  return enqueue(db, session, message('identity', eventType, aggregateId, version, data));
}
