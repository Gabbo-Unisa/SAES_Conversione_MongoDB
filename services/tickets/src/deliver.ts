import { ClientCredentials, Mailpit } from '@eventflow/service-runtime';
import { z } from 'zod';
import type { TicketsConfig } from './config';

const contact = z.strictObject({ email: z.email().nullable() });

export class DeliverTickets {
  private readonly identity: ClientCredentials;
  private readonly mail: Mailpit;

  constructor(private readonly config: TicketsConfig) {
    this.identity = new ClientCredentials(
      config.IDENTITY_ISSUER,
      'eventflow-ticket-delivery',
      config.TICKET_DELIVERY_CLIENT_SECRET,
    );
    this.mail = new Mailpit(config.MAILPIT_SMTP_PORT, 'tickets', config.MAILPIT_SMTP_HOST);
  }

  async send(id: string) {
    const email = await this.email(id);
    if (!email) return 'SKIPPED' as const;
    return this.mail.send(
      id,
      email,
      'I tuoi biglietti SAES-OPS sono pronti',
      [
        'I tuoi biglietti sono pronti. Accedi al tuo account SAES-OPS per vedere il QR del tuo posto.',
        new URL(`/orders/${id}`, this.config.PUBLIC_ORIGIN).href,
      ].join('\n\n'),
    );
  }

  /** L'email del cliente la conosce Booking (servizio Order): Ticket non salva l'email dei clienti. */
  private async email(id: string) {
    const response = await fetch(
      new URL(`/internal/orders/${id}/delivery-context`, this.config.BOOKING_URL),
      {
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
        headers: { authorization: `Bearer ${await this.identity.token()}` },
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Email del cliente non disponibile');
    }
    const { email } = contact.parse(await response.json());
    return email;
  }
}
