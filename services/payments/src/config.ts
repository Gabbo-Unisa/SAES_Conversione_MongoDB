import { z } from 'zod';
import { messageNamespaceSchema, workloadConfig } from '@eventflow/service-runtime';

/** Una variabile lasciata vuota nel file .env vale come assente. */
const optional = (pattern: RegExp) =>
  z.preprocess((value) => (value === '' ? undefined : value), z.string().regex(pattern).optional());

export function readPaymentsConfig(env: NodeJS.ProcessEnv) {
  return z
    .object({
      ...workloadConfig,
      IDENTITY_ISSUER: z.url(),
      PAYMENTS_MONGODB_URL: z.string().startsWith('mongodb'),
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      PAYMENT_PROVIDER: z.enum(['fake', 'stripe']).default('fake'),
      // Solo chiavi di prova: quelle vere di Stripe (sk_live_…) sono rifiutate.
      STRIPE_SECRET_KEY: optional(/^sk_test_[A-Za-z0-9]+$/),
      STRIPE_PUBLISHABLE_KEY: optional(/^pk_test_[A-Za-z0-9]+$/),
      STRIPE_WEBHOOK_SECRET: optional(/^whsec_[A-Za-z0-9]+$/),
    })
    .refine(
      (value) =>
        value.PAYMENT_PROVIDER !== 'stripe' ||
        Boolean(
          value.STRIPE_SECRET_KEY && value.STRIPE_PUBLISHABLE_KEY && value.STRIPE_WEBHOOK_SECRET,
        ),
      'Servono le chiavi di prova di Stripe e il segreto del webhook',
    )
    .parse(env);
}
export type PaymentsConfig = ReturnType<typeof readPaymentsConfig>;
