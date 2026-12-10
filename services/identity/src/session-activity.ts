import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware } from 'better-auth/api';

/** UC-ACC-02: la sessione scade dopo 30 minuti senza attività (e comunque dopo 8 ore). */
export const IDLE_SECONDS = 30 * 60;
/** L'ultima attività si salva al massimo una volta al minuto: basta e risparmia scritture. */
const ACTIVITY_PRECISION_MS = 60_000;
/** Il BFF manda questo header quando la richiesta viene da un'azione dell'utente. */
export const ACTIVITY_HEADER = 'x-saes-activity';

/**
 * Scadenza per inattività. Better Auth sa allungare la sessione a ogni uso, ma il cookie lo
 * riceverebbe il BFF e non il browser. Qui la sessione e il cookie durano 8 ore fisse, e in più
 * ogni sessione ricorda l'ultima attività (lastSeenAt).
 *
 * Il BFF chiede la sessione a Identity (/get-session) con l'header ACTIVITY_HEADER solo quando
 * l'utente fa qualcosa: il controllo periodico della pagina aperta non conta come attività.
 * Se sono passati più di 30 minuti dall'ultima attività, la sessione viene cancellata prima di
 * rispondere, e /get-session risponde «nessuna sessione».
 */
export function sessionActivity(): BetterAuthPlugin {
  return {
    id: 'session-activity',
    schema: {
      session: { fields: { lastSeenAt: { type: 'date', required: false, input: false } } },
    },
    hooks: {
      before: [
        {
          matcher: (context) => context.path === '/get-session',
          handler: createAuthMiddleware(async (ctx) => {
            const token = await ctx.getSignedCookie(
              ctx.context.authCookies.sessionToken.name,
              ctx.context.secret,
            );
            if (!token) return;
            const found = await ctx.context.internalAdapter.findSession(token);
            if (!found) return;
            const { lastSeenAt, createdAt } = found.session as {
              lastSeenAt?: Date | string | null;
              createdAt: Date | string;
            };
            const last = new Date(lastSeenAt ?? createdAt).getTime();
            const now = Date.now();
            if (now - last > IDLE_SECONDS * 1000) {
              await ctx.context.internalAdapter.deleteSession(token);
              return;
            }
            if (ctx.headers?.get(ACTIVITY_HEADER) === '1' && now - last > ACTIVITY_PRECISION_MS)
              await ctx.context.internalAdapter.updateSession(token, {
                lastSeenAt: new Date(now),
              });
          }),
        },
      ],
    },
  };
}
