import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { mailDelivery, type MailJob, type MailJobs } from '@eventflow/service-runtime';
import { collections } from './collections';

// L'ora la decide MongoDB ($$NOW): più copie di Ticket vedono lo stesso orologio.
const due = { $expr: { $lte: ['$nextRunAt', '$$NOW'] } };

/**
 * Coda delle email con i biglietti, su MongoDB. Stesse regole della coda su PostgreSQL
 * (MailQueue): un invio alla volta per ordine (lease), tentativi ripetuti con attese crescenti,
 * DEAD dopo l'ultimo tentativo.
 */
export class MongoMailQueue implements MailJobs {
  private readonly deliveries;

  constructor(db: Db) {
    this.deliveries = collections(db).deliveries;
  }

  async claim(): Promise<MailJob | undefined> {
    const { maxAttempts, jobLeaseSeconds } = mailDelivery;
    await this.deliveries.updateMany(
      { state: 'PENDING', attempts: { $gte: maxAttempts }, ...due },
      { $set: { state: 'DEAD', lease: null } },
    );
    const lease = randomUUID();
    // Prendere l'invio e segnarlo come «in corso» è un'unica operazione: due copie non lo
    // prendono insieme. Se la copia si ferma, dopo jobLeaseSeconds l'invio torna disponibile.
    const job = await this.deliveries.findOneAndUpdate(
      { state: 'PENDING', attempts: { $lt: maxAttempts }, ...due },
      [
        {
          $set: {
            lease,
            attempts: { $add: ['$attempts', 1] },
            nextRunAt: { $add: ['$$NOW', jobLeaseSeconds * 1000] },
          },
        },
      ],
      { sort: { nextRunAt: 1, _id: 1 }, returnDocument: 'after' },
    );
    return job
      ? { id: job._id, lease, attempts: job.attempts, traceparent: job.traceparent }
      : undefined;
  }

  async settle(job: MailJob, result?: 'SENT' | 'SKIPPED') {
    const delay = mailDelivery.retryDelaysMs[job.attempts - 1];
    const state = result ?? (delay === undefined ? 'DEAD' : 'PENDING');
    await this.deliveries.updateOne({ _id: job.id, lease: job.lease }, [
      { $set: { state, lease: null, nextRunAt: { $add: ['$$NOW', delay ?? 0] } } },
    ]);
  }
}
