import { randomUUID } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { alertOutcomeSchema, message, NOTIFICATION_EVENTS } from '@eventflow/event-contracts';
import { enqueue, runTransaction } from '@eventflow/mongo';
import { mailDelivery, type MailJob, type MailJobs } from '@eventflow/service-runtime';
import { collections, type AlertDocument, type DeliveryDocument } from './collections';

// L'ora la decide MongoDB ($$NOW): più copie di Notification vedono lo stesso orologio.
const due = { $expr: { $lte: ['$nextRunAt', '$$NOW'] } };

/**
 * La preparazione degli avvisi vale per tutti i clienti insieme: se Reservation o Identity non
 * rispondono si insiste più a lungo (circa 40 minuti) prima di dichiarare il fallimento.
 */
export const PREPARE_DELAYS_MS = [5_000, 30_000, 120_000, 600_000, 1_800_000] as const;
const delaysOf = (kind: DeliveryDocument['kind']) =>
  kind === 'PREPARA_AVVISI' ? PREPARE_DELAYS_MS : mailDelivery.retryDelaysMs;

/** Gli invii con ancora tentativi a disposizione (`$lt`) oppure che li hanno finiti (`$gte`). */
const attemptsLeft = (operator: '$lt' | '$gte') => ({
  $or: [
    {
      kind: 'PREPARA_AVVISI' as const,
      attempts: { [operator]: PREPARE_DELAYS_MS.length + 1 },
    },
    {
      kind: { $ne: 'PREPARA_AVVISI' as const },
      attempts: { [operator]: mailDelivery.maxAttempts },
    },
  ],
});

/**
 * Coda delle email su MongoDB: un invio alla volta per documento (lease), tentativi ripetuti con
 * attese crescenti, DEAD dopo l'ultimo tentativo. Per gli avvisi di variazione, quando l'ultimo
 * invio si chiude pubblica l'esito (avvisi.esito) nella stessa transazione.
 */
export class MongoMailQueue implements MailJobs {
  private readonly c;

  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {
    this.c = collections(db);
  }

  async claim(): Promise<MailJob | undefined> {
    const { jobLeaseSeconds } = mailDelivery;
    // Chi si è fermato durante l'ultimo tentativo non lo ripete più: si chiude come gli altri.
    const abandoned = await this.c.deliveries.findOne({
      state: 'PENDING',
      ...attemptsLeft('$gte'),
      ...due,
    });
    if (abandoned) await this.settle(this.job(abandoned, abandoned.lease ?? ''));
    const lease = randomUUID();
    // Prendere l'invio e segnarlo come «in corso» è un'unica operazione: due copie non lo
    // prendono insieme. Se la copia si ferma, dopo jobLeaseSeconds l'invio torna disponibile.
    const job = await this.c.deliveries.findOneAndUpdate(
      { state: 'PENDING', ...attemptsLeft('$lt'), ...due },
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
    return job ? this.job(job, lease) : undefined;
  }

  private job(delivery: DeliveryDocument, lease: string): MailJob {
    const { _id, kind, attempts, traceparent } = delivery;
    return { id: _id, lease, attempts, traceparent, retryDelaysMs: delaysOf(kind) };
  }

  async settle(job: MailJob, result?: 'SENT' | 'SKIPPED') {
    const delay = (job.retryDelaysMs ?? mailDelivery.retryDelaysMs)[job.attempts - 1];
    const state = result ?? (delay === undefined ? 'DEAD' : 'PENDING');
    await runTransaction(this.client, async (session) => {
      const delivery = await this.c.deliveries.findOneAndUpdate(
        { _id: job.id, ...(job.lease ? { lease: job.lease } : { lease: null }) },
        [
          { $set: { state, lease: null, nextRunAt: { $add: ['$$NOW', delay ?? 0] } } },
          // L'indirizzo del cliente serve solo finché c'è da spedire.
          ...(state === 'PENDING' ? [] : [{ $unset: 'email' }]),
        ],
        { session, returnDocument: 'after' },
      );
      if (!delivery?.alertId || state === 'PENDING') return;
      if (delivery.kind === 'AVVISO') await this.count(session, delivery.alertId, state === 'SENT');
      // Non si è riusciti nemmeno a sapere chi avvisare: l'invio è fallito del tutto.
      else if (state === 'DEAD') await this.giveUp(session, delivery.alertId);
    });
  }

  /** Un avviso in più è partito (o no): se era l'ultimo, l'esito va a Event. */
  private async count(session: ClientSession, alertId: string, sent: boolean) {
    // Ogni invio scrive sulla modifica: due chiusure insieme vanno in fila, e l'ultima la vede.
    const alert = await this.c.alerts.findOneAndUpdate(
      { _id: alertId, outcome: null },
      { $inc: sent ? { sent: 1 } : { failed: 1 } },
      { session, returnDocument: 'after' },
    );
    if (alert) await this.closeIfDone(session, alert);
  }

  /**
   * Solo se i destinatari non si conoscono ancora. Se gli avvisi sono già in coda (la copia si è
   * fermata dopo averli preparati) l'esito lo decideranno i loro invii.
   */
  private async giveUp(session: ClientSession, alertId: string) {
    const alert = await this.c.alerts.findOne(
      { _id: alertId, outcome: null, recipients: null },
      { session },
    );
    if (alert) await this.close(session, alert, 'FALLITO', 0);
  }

  /** Chiude la modifica se tutti i destinatari sono stati tentati. */
  async closeIfDone(session: ClientSession, alert: AlertDocument) {
    const { recipients, sent, failed } = alert;
    if (recipients === null || sent + failed < recipients) return;
    const outcome = sent === recipients ? 'INVIATO' : sent === 0 ? 'FALLITO' : 'PARZIALE';
    await this.close(session, alert, outcome, recipients);
  }

  private async close(
    session: ClientSession,
    alert: AlertDocument,
    outcome: NonNullable<AlertDocument['outcome']>,
    recipients: number,
  ) {
    await this.c.alerts.updateOne(
      { _id: alert._id },
      { $set: { outcome, recipients } },
      { session },
    );
    await enqueue(
      this.db,
      session,
      message(
        'notification',
        NOTIFICATION_EVENTS.alerts,
        alert.eventId,
        alert.changeVersion,
        alertOutcomeSchema.parse({
          eventId: alert.eventId,
          organizerId: alert.organizerId,
          changeVersion: alert.changeVersion,
          outcome,
          recipients,
          sent: alert.sent,
        }),
      ),
    );
  }
}
