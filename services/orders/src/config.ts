import { z } from 'zod';
import { MAX_COMMISSION_BASIS_POINTS } from '@eventflow/event-contracts';
import { messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

/**
 * Aliquota iniziale della commissione della piattaforma (traccia): 5%. Serve solo al primo avvio,
 * poi decide l'amministratore (UC-ADM-03).
 */
export const DEFAULT_COMMISSION_PERCENT = '5';

/** Da 0% a 99%, con al massimo due decimali; nel codice in centesimi di punto (500 = 5%). */
export const commissionPercent = z
  .string()
  .regex(/^\d{1,2}(?:\.\d{1,2})?$/)
  .default(DEFAULT_COMMISSION_PERCENT)
  .transform((percent) => Math.round(Number(percent) * 100))
  .refine((basisPoints) => basisPoints <= MAX_COMMISSION_BASIS_POINTS, 'Al massimo il 99%');

export function readOrdersConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      ORDERS_MONGODB_URL: z.string().startsWith('mongodb'),
      IDENTITY_ISSUER: z.url(),
      RESERVATIONS_URL: z.url(),
      PAYMENTS_URL: z.url(),
      ORDERS_CLIENT_SECRET: z.string().min(32),
      // Chiave con cui si cifrano nome, cognome ed email di chi compra.
      ORDERS_CONTACT_KEY: z.string().regex(/^[a-f0-9]{64}$/),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      COMMISSION_PERCENT: commissionPercent,
    })
    .parse(env);
}
export type OrdersConfig = ReturnType<typeof readOrdersConfig>;
