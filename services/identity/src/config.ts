import { z } from 'zod';
import { messageNamespaceSchema } from '@eventflow/service-runtime';

const secret = z.string().min(32);

/** Configurazione di Identity: database, segreto di Better Auth, Google e segreti dei servizi. */
export function readIdentityConfig(env: NodeJS.ProcessEnv) {
  const values = z
    .object({
      PUBLIC_ORIGIN: z.url(),
      IDENTITY_MONGODB_URL: z.string().startsWith('mongodb'),
      // Emittente dei token: Identity controlla i token degli utenti come gli altri servizi.
      IDENTITY_ISSUER: z.url(),
      // Messaggi su RabbitMQ (organizzatori e addetti).
      AMQP_URL: z.url().startsWith('amqp'),
      MESSAGE_NAMESPACE: messageNamespaceSchema,
      // Primo amministratore, creato all'installazione (seed.ts).
      ADMIN_EMAIL: z.email().default('admin@saes-ops.test'),
      // Cifra le chiavi private dei token e firma i cookie di sessione.
      BETTER_AUTH_SECRET: secret,
      GOOGLE_CLIENT_ID: z.string().min(1).optional(),
      GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
      POLICY_CLIENT_SECRET: secret,
      PAYMENTS_CLIENT_SECRET: secret,
      PAYMENTS_OPERATOR_SECRET: secret,
      TICKET_DELIVERY_CLIENT_SECRET: secret,
      MAIL_OPERATOR_SECRET: secret,
    })
    .parse(env);
  const origin = new URL(values.PUBLIC_ORIGIN);
  if (origin.pathname !== '/' || origin.search || origin.hash || origin.username)
    throw new Error('PUBLIC_ORIGIN deve contenere solo un indirizzo, senza percorso');
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname);
  // Con ALLOW_INSECURE_HTTP=true il sito funziona in HTTP su un server di prova (rete di laboratorio).
  if (origin.protocol !== 'https:' && !loopback && env['ALLOW_INSECURE_HTTP'] !== 'true')
    throw new Error('Fuori da localhost serve HTTPS');
  return { ...values, PUBLIC_ORIGIN: origin.origin, secure: origin.protocol === 'https:' };
}

export type IdentityConfig = ReturnType<typeof readIdentityConfig>;
