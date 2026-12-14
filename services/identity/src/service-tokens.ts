import { timingSafeEqual, createHash } from 'node:crypto';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { signJWT, type JwtOptions } from 'better-auth/plugins/jwt';
import { z } from 'zod';
import type { IdentityConfig } from './config';

/** Durata dei token dei servizi: come quelli degli utenti, 5 minuti. */
export const SERVICE_TOKEN_SECONDS = 300;

type ServiceClient = { secret: string; roles: string[]; audience: string[] };

/**
 * I servizi che chiamano altri servizi, con i permessi che ricevono e chi li accetta.
 * Prende il posto dei "client" con service account di Keycloak.
 */
export function serviceClients(config: IdentityConfig): Record<string, ServiceClient> {
  return {
    // Order fa la regia dell'acquisto: blocca la prenotazione e apre il pagamento.
    'eventflow-orders': {
      secret: config.ORDERS_CLIENT_SECRET,
      roles: ['reservations-payment', 'payments-start'],
      audience: ['eventflow-reservations', 'eventflow-payments'],
    },
    // Notification chiede a chi scrivere: a Order per la conferma d'acquisto, a Reservation e a
    // Identity per gli avvisi di variazione.
    'eventflow-notification': {
      secret: config.NOTIFICATION_CLIENT_SECRET,
      roles: ['orders-delivery', 'event-holders', 'users-contacts'],
      audience: ['eventflow-orders', 'eventflow-reservations', 'eventflow-identity'],
    },
  };
}

/** Confronto a tempo costante: la risposta non rivela quanti caratteri del segreto sono giusti. */
function sameSecret(given: string, expected: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Plugin di Better Auth: un servizio presenta il suo nome e il suo segreto e riceve un token firmato
 * con le stesse chiavi dei token degli utenti. Il gateway non espone questo indirizzo: lo
 * raggiungono solo i container della rete interna.
 */
export function serviceTokens(clients: Record<string, ServiceClient>, jwtOptions: JwtOptions) {
  return {
    id: 'service-tokens',
    endpoints: {
      serviceToken: createAuthEndpoint(
        '/service-token',
        {
          method: 'POST',
          body: z.object({
            clientId: z.string().min(1).max(64),
            clientSecret: z.string().min(1).max(256),
          }),
        },
        async (ctx) => {
          const client = Object.hasOwn(clients, ctx.body.clientId)
            ? clients[ctx.body.clientId]
            : undefined;
          if (!client || !sameSecret(ctx.body.clientSecret, client.secret))
            throw new APIError('UNAUTHORIZED', { message: 'Credenziali del servizio non valide.' });
          const now = Math.floor(Date.now() / 1000);
          const token = await signJWT(ctx, {
            options: jwtOptions,
            payload: {
              sub: ctx.body.clientId,
              azp: ctx.body.clientId,
              aud: client.audience,
              roles: client.roles,
              iat: now,
              exp: now + SERVICE_TOKEN_SECONDS,
            },
          });
          return ctx.json({ access_token: token, expires_in: SERVICE_TOKEN_SECONDS });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
