import { createTransport } from 'nodemailer';
import { z } from 'zod';
import { operation } from '@eventflow/telemetry';

const defaultSmtpHost = '127.0.0.1';
const defaultSmtpPort = 11025;
const smtpConnectionTimeoutMs = 3_000;
const smtpGreetingTimeoutMs = 3_000;
const smtpSocketTimeoutMs = 5_000;
const messageDomain = 'saes-ops.test';

export const mailConfig = {
  PUBLIC_ORIGIN: z.url().refine((value) => {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.href === url.origin + '/';
  }),
  MAILPIT_SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(defaultSmtpPort),
  MAILPIT_SMTP_HOST: z.enum([defaultSmtpHost, 'mailpit']).default(defaultSmtpHost),
  MAIL_DELIVERY_DISABLED: z.enum(['false', 'true']).default('false'),
};

export class Mailpit {
  private readonly transport;

  constructor(
    port: number,
    private readonly source: 'notification',
    host: string = defaultSmtpHost,
  ) {
    this.transport = createTransport({
      host,
      port,
      ignoreTLS: true,
      connectionTimeout: smtpConnectionTimeoutMs,
      greetingTimeout: smtpGreetingTimeoutMs,
      socketTimeout: smtpSocketTimeoutMs,
    });
  }

  async send(id: string, to: string, subject: string, text: string) {
    const result = await operation('mail.smtp', () =>
      this.transport.sendMail({
        from: `SAES-OPS <notifiche@${messageDomain}>`,
        to: { name: '', address: to },
        subject,
        text,
        // Nell'identificativo del messaggio non tutti i caratteri sono ammessi (RFC 5322).
        messageId: `<${this.source}-${id.replace(/[^A-Za-z0-9-]/g, '.')}@${messageDomain}>`,
      }),
    );
    if (result.accepted.length !== 1) throw new Error('Message was not accepted');
    return 'SENT' as const;
  }
}

export type SmtpRelayOptions = {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  /** Solo le prove, con un server finto senza cifratura, la mettono a `false`. */
  requireTls?: boolean;
};

/**
 * Un server di posta vero (per esempio Gmail): le email arrivano ai destinatari. La connessione è
 * sempre cifrata: subito sulla porta 465, con STARTTLS obbligatorio sulle altre.
 */
export class SmtpRelay {
  private readonly transport;
  private readonly from;

  constructor({ host, port, user, password, from, requireTls = true }: SmtpRelayOptions) {
    const secure = port === 465;
    this.from = from;
    this.transport = createTransport({
      host,
      port,
      secure,
      requireTLS: !secure && requireTls,
      auth: { user, pass: password },
      // Un server su Internet è più lento della casella di prova.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }

  /** Controlla indirizzo e credenziali senza spedire nulla. */
  async verify() {
    await this.transport.verify();
  }

  async send(id: string, to: string, subject: string, text: string) {
    const result = await operation('mail.smtp', () =>
      this.transport.sendMail({
        from: { name: 'SAES-OPS', address: this.from },
        to: { name: '', address: to },
        subject,
        text,
        messageId: `<notification-${id.replace(/[^A-Za-z0-9-]/g, '.')}@${this.from.split('@')[1]}>`,
      }),
    );
    if (result.accepted.length !== 1) throw new Error('Message was not accepted');
    return 'SENT' as const;
  }
}
