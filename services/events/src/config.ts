import { z } from 'zod';
import { MAX_SEAT_PRICE_MINOR } from '@eventflow/event-contracts';
import { messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

/** Prezzo massimo di un biglietto: 100.000 euro, modificabile con MAXIMUM_PRICE_MINOR. */
export const DEFAULT_MAXIMUM_PRICE_MINOR = 10_000_000;

export function readEventsConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      EVENTS_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      MAXIMUM_PRICE_MINOR: z.coerce
        .number()
        .int()
        .positive()
        .max(MAX_SEAT_PRICE_MINOR)
        .default(DEFAULT_MAXIMUM_PRICE_MINOR),
      S3_ENDPOINT: z.url(),
      S3_ACCESS_KEY: z.string().min(1),
      S3_SECRET_KEY: z.string().min(1),
      S3_COVERS_BUCKET: z
        .string()
        .regex(/^eventflow-[a-z0-9-]{1,50}$/)
        .default('eventflow-covers'),
    })
    .parse(env);
}
export type EventsConfig = ReturnType<typeof readEventsConfig>;
