import type { Mailpit, SmtpRelay } from '@eventflow/service-runtime';
import type { Collection } from 'mongodb';
import type { DeliveryDocument } from './collections';

/**
 * Indirizzi inventati, nei domini riservati alle prove (RFC 2606 e 6761). Un server vero li
 * accetterebbe per poi rimandarli indietro come non recapitati.
 */
export function isTestAddress(email: string) {
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return /(^|\.)(test|example|invalid|localhost|example\.(com|net|org))$/.test(domain);
}

/**
 * Dove finisce un'email. La casella di prova (Mailpit) le riceve tutte. Il server vero, se è
 * configurato, spedisce quelle agli indirizzi veri, e da lui dipende l'esito dell'invio.
 */
export class MailChannels {
  constructor(
    private readonly testbox: Pick<Mailpit, 'send'>,
    private readonly relay: Pick<SmtpRelay, 'send'> | undefined,
    private readonly deliveries: Collection<DeliveryDocument>,
  ) {}

  async send(id: string, to: string, subject: string, text: string) {
    if (!this.relay || isTestAddress(to)) return this.testbox.send(id, to, subject, text);
    await this.copy(id, to, subject, text);
    return this.relay.send(id, to, subject, text).catch((error: unknown) => {
      logRelayError('mail_relay_failed', error);
      throw error;
    });
  }

  /**
   * La copia nella casella di prova non dipende dal server vero: c'è anche se lui rifiuta l'invio,
   * e le riprove non la ripetono. Se è la casella di prova a non rispondere, l'email parte lo stesso.
   */
  private async copy(id: string, to: string, subject: string, text: string) {
    if (await this.deliveries.findOne({ _id: id, copied: true }, { projection: { _id: 1 } }))
      return;
    try {
      await this.testbox.send(id, to, subject, text);
      await this.deliveries.updateOne({ _id: id }, { $set: { copied: true } });
    } catch {
      console.warn(JSON.stringify({ kind: 'mail_test_copy_failed' }));
    }
  }
}

/** Nel registro vanno il motivo, non l'indirizzo del cliente né le credenziali. */
export function logRelayError(kind: string, error: unknown) {
  const { code, responseCode } = error as { code?: string; responseCode?: number };
  console.warn(JSON.stringify({ kind, code, responseCode }));
}
