import type { Db, MongoClient } from 'mongodb';
import { runTransaction } from '@eventflow/mongo';
import type { MailChannels } from './channels';
import type { Recipients } from './clients';
import { collections, newJob, type DeliveryDocument } from './collections';
import { changeEmail, confirmationEmail } from './emails';
import type { MongoMailQueue } from './queue';

/** Esegue un lavoro della coda: spedisce un'email, o prepara gli avvisi di una modifica. */
export class Deliver {
  private readonly c;

  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly queue: MongoMailQueue,
    private readonly recipients: Recipients,
    private readonly mail: Pick<MailChannels, 'send'>,
    private readonly origin: string,
  ) {
    this.c = collections(db);
  }

  async send(id: string) {
    const delivery = await this.c.deliveries.findOne({ _id: id });
    if (!delivery) return 'SKIPPED' as const;
    if (delivery.kind === 'CONFERMA') return this.confirmation(delivery);
    if (delivery.kind === 'PREPARA_AVVISI') return this.prepare(delivery);
    return this.alert(delivery);
  }

  private async confirmation({ _id: orderId }: DeliveryDocument) {
    const email = await this.recipients.orderEmail(orderId);
    if (!email) return 'SKIPPED' as const;
    const { subject, text } = confirmationEmail(this.origin, orderId);
    return this.mail.send(orderId, email, subject, text);
  }

  private async alert(delivery: DeliveryDocument) {
    const alert = await this.c.alerts.findOne({ _id: delivery.alertId ?? '' });
    if (!alert || !delivery.email) return 'SKIPPED' as const;
    // Un avviso in ritardo (riprove, messaggi fuori ordine) può partire dopo quello di una modifica
    // successiva: «adesso» è quindi sempre l'ultima versione conosciuta, mai quella superata.
    const latest = await this.c.alerts.findOne(
      { eventId: alert.eventId },
      { sort: { changeVersion: -1 } },
    );
    const { title, current } = latest ?? alert;
    const { subject, text } = changeEmail(this.origin, { ...alert, title, current });
    return this.mail.send(delivery._id, delivery.email, subject, text);
  }

  /**
   * Chiede a Reservation chi va avvisato e a Identity le email, poi mette in coda un avviso per
   * cliente. Chi non ha più un account si conta tra gli avvisi non riusciti.
   */
  private async prepare({ alertId, traceparent }: DeliveryDocument) {
    const known = await this.c.alerts.findOne({ _id: alertId ?? '' });
    if (!known || known.recipients !== null || known.outcome) return 'SENT' as const;
    const subjects = await this.recipients.holders(known.eventId, known.changedAt);
    const contacts = subjects.length ? await this.recipients.contacts(subjects) : [];
    await runTransaction(this.client, async (session) => {
      const alert = await this.c.alerts.findOneAndUpdate(
        { _id: known._id, recipients: null, outcome: null },
        { $set: { recipients: subjects.length, failed: subjects.length - contacts.length } },
        { session, returnDocument: 'after' },
      );
      if (!alert) return;
      if (contacts.length)
        await this.c.deliveries.insertMany(
          contacts.map(({ subject, email }) =>
            newJob(`${alert._id}:${subject}`, 'AVVISO', traceparent, {
              alertId: alert._id,
              email,
            }),
          ),
          { session },
        );
      // Nessuno da avvisare, o nessuno raggiungibile: l'esito è già questo.
      await this.queue.closeIfDone(session, alert);
    });
    return 'SENT' as const;
  }
}
