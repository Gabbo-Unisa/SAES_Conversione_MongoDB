import { z } from 'zod';
import { DEFAULT_MESSAGE_NAMESPACE, localServiceOrigin } from '@eventflow/service-runtime';

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');
const httpUrl = z.url().refine((value) => ['http:', 'https:'].includes(new URL(value).protocol));
const schema = z.object({
  PUBLIC_ORIGIN: httpUrl,
  // Emittente dei token (indirizzo pubblico di Identity) e indirizzo interno di Identity.
  IDENTITY_ISSUER: httpUrl,
  IDENTITY_URL: httpUrl.default(localServiceOrigin('identity')),
  // Database del BFF su MongoDB: limiti di richieste e connessioni del tempo reale.
  BFF_MONGODB_URL: z.string().startsWith('mongodb'),
  EVENTS_URL: httpUrl,
  RESERVATIONS_URL: httpUrl.default(localServiceOrigin('reservations')),
  ORDERS_URL: httpUrl.default(localServiceOrigin('orders')),
  PAYMENTS_URL: httpUrl.default(localServiceOrigin('payments')),
  TICKETS_URL: httpUrl.default(localServiceOrigin('tickets')),
  ANALYTICS_URL: httpUrl.default(localServiceOrigin('analytics')),
  REVIEWS_URL: httpUrl.default(localServiceOrigin('reviews')),
  OBSERVABILITY_PUBLIC_ORIGIN: httpUrl
    .refine((value) => {
      const url = new URL(value);
      return (
        url.href === url.origin + '/' &&
        !url.username &&
        !url.password &&
        (url.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(url.hostname))
      );
    })
    .default('http://127.0.0.1:13000'),
  AMQP_URL: z.string().startsWith('amqp').optional(),
  MESSAGE_NAMESPACE: z
    .string()
    .regex(/^[a-zA-Z0-9:_-]+$/)
    .default(DEFAULT_MESSAGE_NAMESPACE),
  REALTIME_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(10000).default(256),
  REALTIME_USER_CONNECTIONS: z.coerce.number().int().min(1).max(100).default(4),
  REALTIME_IP_CONNECTIONS: z.coerce.number().int().min(1).max(10000).default(128),
  REALTIME_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(10000).default(5000),
});
export type AuthConfig = ReturnType<typeof readAuthConfig>;
export function readAuthConfig(env: NodeJS.ProcessEnv) {
  const values = schema.parse(env);
  const origin = new URL(values.PUBLIC_ORIGIN);
  const issuer = new URL(values.IDENTITY_ISSUER);
  if (
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    origin.username ||
    origin.password
  ) {
    throw new Error('PUBLIC_ORIGIN must contain only an origin');
  }
  const local = (url: URL) => ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  // Con ALLOW_INSECURE_HTTP=true il sito funziona anche in HTTP su un server di prova
  // (i cookie perdono l'attributo Secure). Da usare solo in una rete di laboratorio.
  const insecure = env['ALLOW_INSECURE_HTTP'] === 'true';
  if (!insecure && [origin, issuer].some((url) => url.protocol !== 'https:' && !local(url)))
    throw new Error('HTTPS is required outside loopback development');
  if (
    !insecure &&
    env.NODE_ENV === 'production' &&
    [origin, issuer].some((url) => url.protocol !== 'https:')
  )
    throw new Error('Production identity endpoints require HTTPS');
  return { ...values, PUBLIC_ORIGIN: origin.origin, secure: origin.protocol === 'https:' };
}

function unsafeCharacters(value: string) {
  return (
    value.includes('\\') ||
    [...value].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  );
}

export function safeReturnTo(value: unknown) {
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    !/^\/(?!\/)/.test(value) ||
    unsafeCharacters(value)
  )
    return '/organizer/';
  try {
    const decoded = decodeURIComponent(value);
    if (unsafeCharacters(decoded) || decoded.startsWith('//') || decoded.startsWith('/api/'))
      return '/organizer/';
    const url = new URL(value, 'https://eventflow.invalid');
    return url.origin === 'https://eventflow.invalid' && !url.pathname.startsWith('/api/')
      ? url.pathname + url.search
      : '/organizer/';
  } catch {
    return '/organizer/';
  }
}
