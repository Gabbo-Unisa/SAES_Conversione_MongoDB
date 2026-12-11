import { z } from 'zod';
import { mailConfig, messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

/** Anticipo di apertura dei varchi rispetto all'inizio dell'evento: valore iniziale della traccia. */
export const DEFAULT_ADMISSION_LEAD_MINUTES = 120;

export function readTicketsConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      ...mailConfig,
      BOOKING_URL: z.url(),
      TICKET_DELIVERY_CLIENT_SECRET: z.string().min(32),
      TICKETS_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      TICKET_QR_KEYS: z.string(),
      // Parametro di sistema: minuti di apertura dei varchi prima dell'inizio (da 0 a 24 ore).
      ADMISSION_LEAD_MINUTES: z.coerce
        .number()
        .int()
        .min(0)
        .max(1440)
        .default(DEFAULT_ADMISSION_LEAD_MINUTES),
    })
    .parse(env);
}

export type TicketsConfig = ReturnType<typeof readTicketsConfig>;
