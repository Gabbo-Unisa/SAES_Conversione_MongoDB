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
 * I servizi che chiamano altri servizi, con il permesso che ricevono e chi lo accetta.
 * Prende il posto dei "client" con service account di Keycloak.
 */
export function serviceClients(config: IdentityConfig): Record<string, ServiceClient> {
  return {
    // booking e tickets chiedono a catalog se un utente può fare un'azione.
    'eventflow-policy': {
      secret: config.POLICY_CLIENT_SECRET,
      roles: ['policy-check'],
      audience: ['eventflow-catalog'],
    },
    // payments comunica a booking l'esito dei pagamenti.
    'eventflow-payments': {
      secret: config.PAYMENTS_CLIENT_SECRET,
      roles: ['booking-payments'],
      audience: ['eventflow-booking'],
    },
    // Script dell'operatore che riallinea un pagamento.
    'eventflow-operator': {
      secret: config.PAYMENTS_OPERATOR_SECRET,
      roles: ['payments-reconcile'],
      audience: ['eventflow-payments'],
    },
    // tickets chiede a booking i dati per consegnare i biglietti.
    'eventflow-ticket-delivery': {
      secret: config.TICKET_DELIVERY_CLIENT_SECRET,
      roles: ['booking-ticket-delivery'],
      audience: ['eventflow-booking'],
    },
    // Script dell'operatore che rispedisce le email fallite.
    'eventflow-mail-operator': {
      secret: config.MAIL_OPERATOR_SECRET,
      roles: ['mail-retry'],
      audience: ['eventflow-catalog', 'eventflow-tickets'],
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
