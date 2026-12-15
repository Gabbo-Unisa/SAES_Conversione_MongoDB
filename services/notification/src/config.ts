import { z } from 'zod';
import { mailConfig, messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

/** Compose passa le variabili non impostate come testo vuoto: valgono come assenti. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema);

export function readNotificationConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      ...mailConfig,
      NOTIFICATION_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      // I servizi a cui Notification chiede, con il suo token, a chi scrivere.
      ORDERS_URL: z.url(),
      RESERVATIONS_URL: z.url(),
      IDENTITY_URL: z.url(),
      NOTIFICATION_CLIENT_SECRET: z.string().min(32),
      // Email vere, facoltative (docs/EMAIL.md). Senza, resta solo la casella di prova.
      SMTP_HOST: optional(z.string().optional()),
      SMTP_PORT: optional(z.coerce.number().int().min(1).max(65535).default(587)),
      SMTP_USER: optional(z.string().optional()),
      SMTP_PASSWORD: optional(z.string().optional()),
      SMTP_FROM: optional(z.email().optional()),
    })
    .superRefine((config, context) => {
      const given = [config.SMTP_HOST, config.SMTP_USER, config.SMTP_PASSWORD].filter(Boolean);
      if (given.length !== 0 && given.length !== 3)
        context.addIssue({
          code: 'custom',
          message: 'Per le email vere servono SMTP_HOST, SMTP_USER e SMTP_PASSWORD insieme',
        });
      else if (given.length && !z.email().safeParse(config.SMTP_FROM ?? config.SMTP_USER).success)
        context.addIssue({
          code: 'custom',
          message: 'SMTP_USER non è un indirizzo email: imposta il mittente in SMTP_FROM',
        });
    })
    .parse(env);
}
export type NotificationConfig = ReturnType<typeof readNotificationConfig>;
