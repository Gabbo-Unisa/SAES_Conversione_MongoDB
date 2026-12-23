import { z } from 'zod';
import { messageNamespaceSchema } from '@eventflow/service-runtime';

const secret = z.string().min(32);

/** Configurazione di Identity: database, segreto di Better Auth, Google e segreti dei servizi. */
export function readIdentityConfig(env: NodeJS.ProcessEnv) {
  const values = z
    .object({
      PUBLIC_ORIGIN: z.url(),
      // Tutti i nomi pubblici, separati da virgole (DC-22, DC-59); se manca, solo PUBLIC_ORIGIN.
      PUBLIC_ORIGINS: z.string().optional(),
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
      ORDERS_CLIENT_SECRET: secret,
      NOTIFICATION_CLIENT_SECRET: secret,
    })
    .parse(env);
  const origin = new URL(values.PUBLIC_ORIGIN);
  const others = (values.PUBLIC_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      try {
        return new URL(item);
      } catch {
        throw new Error('PUBLIC_ORIGINS deve elencare indirizzi');
      }
    });
  const origins = [origin, ...others];
  for (const url of origins) {
    if (url.pathname !== '/' || url.search || url.hash || url.username)
      throw new Error(
        'PUBLIC_ORIGIN e PUBLIC_ORIGINS devono contenere solo indirizzi, senza percorso',
      );
    if (url.protocol !== origin.protocol)
      throw new Error('PUBLIC_ORIGINS deve usare lo stesso protocollo di PUBLIC_ORIGIN');
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    // Con ALLOW_INSECURE_HTTP=true il sito funziona in HTTP su un server di prova (rete di laboratorio).
    if (url.protocol !== 'https:' && !loopback && env['ALLOW_INSECURE_HTTP'] !== 'true')
      throw new Error('Fuori da localhost serve HTTPS');
  }
  return {
    ...values,
    PUBLIC_ORIGIN: origin.origin,
    PUBLIC_ORIGINS: [...new Set(origins.map((url) => url.origin))],
    secure: origin.protocol === 'https:',
  };
}

export type IdentityConfig = ReturnType<typeof readIdentityConfig>;
