import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ApiError } from '@eventflow/service-runtime';
import type { AuthConfig } from './config';
import { guardedFetch } from '../guarded-fetch';

/** Indirizzo di Better Auth dentro Identity (uguale a quello pubblico dietro al gateway). */
export const IDENTITY_BASE_PATH = '/api/v1/identity';

/** Per quanto il BFF riusa la risposta di Identity prima di richiederla. */
const SESSION_CACHE_MS = 60_000;
/** Un token viene sostituito almeno un minuto prima che scada. */
const TOKEN_MARGIN_MS = 60_000;
const SESSION_CACHE_LIMIT = 10_000;
/**
 * Ogni quanto, al massimo, il BFF dice a Identity che l'utente è attivo (header ACTIVITY_HEADER).
 * Identity chiude la sessione dopo 30 minuti senza attività (UC-ACC-02).
 */
const ACTIVITY_REPORT_MS = 60_000;
const ACTIVITY_HEADER = 'x-saes-activity';

export const identitySchema = z.object({
  sub: z.string().min(1),
  email: z.email(),
  emailVerified: z.boolean(),
  name: z.string(),
  /** False se mancano nome o cognome (per esempio un account Google senza cognome). */
  profileComplete: z.boolean().optional(),
  /** Ruoli dell'account: dicono al sito quale area mostrare (cliente, gestore, staff, admin). */
  roles: z.array(z.string()).optional(),
  /** True con la password temporanea: prima di tutto va scelta una password nuova. */
  passwordChangeRequired: z.boolean().optional(),
  /** Codice dell'addetto, visibile all'addetto nella sua app (UC-STF-01). */
  staffCode: z.string().optional(),
});
export type Identity = z.infer<typeof identitySchema>;

/** La sessione come la vede il resto del BFF: chi è l'utente e il token da girare ai servizi. */
export type Session = { id: string; user: Identity; accessToken: string; csrf: string };

const sessionResponseSchema = z
  .object({
    session: z.object({ id: z.string().min(1), expiresAt: z.coerce.date() }),
    user: z.object({
      id: z.string().min(1),
      email: z.email(),
      emailVerified: z.boolean(),
      name: z.string(),
      givenName: z.string().nullish(),
      familyName: z.string().nullish(),
      role: z.string().nullish(),
      mustChangePassword: z.boolean().nullish(),
      staffCode: z.string().nullish(),
    }),
  })
  .nullable();

const digest = (value: string) => createHash('sha256').update(value).digest('base64url');

/**
 * Token contro il CSRF, legato alla sessione: deriva dal cookie, che uno script di un altro sito non
 * può leggere (è HttpOnly). La pagina lo riceve da /api/v1/auth/session e lo rimanda nelle modifiche.
 */
export const csrfToken = (sessionToken: string) => digest(`saes-csrf:${sessionToken}`);

function tokenExpiry(jwt: string) {
  const payload = z
    .object({ exp: z.number() })
    .parse(JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()));
  return payload.exp * 1000;
}

const unavailable = () =>
  new ApiError(503, 'IDENTITY_UNAVAILABLE', 'L’accesso non è disponibile al momento. Riprova.');

/**
 * Parla con Identity per conto del BFF. Il browser ha il cookie di sessione di Better Auth; il BFF
 * lo gira a Identity e riceve l'utente e un token di 5 minuti (header set-auth-jwt) da mandare ai
 * servizi. La risposta resta in memoria al massimo un minuto.
 */
export class IdentityClient {
  private readonly cache = new Map<
    string,
    { session: Session; until: number; reportedAt: number }
  >();
  constructor(private readonly config: AuthConfig) {}

  /**
   * La sessione del cookie. `activity` vale true quando la richiesta viene da un'azione
   * dell'utente: allora, al massimo una volta al minuto, Identity registra l'attività. Il
   * controllo periodico della pagina aperta passa false e non tiene viva la sessione.
   */
  async session(
    cookieName: string,
    sessionToken: string,
    activity = true,
  ): Promise<Session | null> {
    const key = digest(sessionToken);
    const cached = this.cache.get(key);
    const now = Date.now();
    const report = activity && (!cached || now - cached.reportedAt > ACTIVITY_REPORT_MS);
    if (cached && cached.until > now && !report) return cached.session;
    this.cache.delete(key);
    let response: Response;
    try {
      response = await guardedFetch(
        `${this.config.IDENTITY_URL}${IDENTITY_BASE_PATH}/get-session`,
        {
          headers: {
            cookie: `${cookieName}=${sessionToken}`,
            ...(report ? { [ACTIVITY_HEADER]: '1' } : {}),
          },
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
        },
      );
    } catch {
      throw unavailable();
    }
    if (response.status === 401) return null;
    if (!response.ok) throw unavailable();
    const body = sessionResponseSchema.safeParse(await response.json().catch(() => undefined));
    if (!body.success) throw unavailable();
    if (!body.data) return null;
    const accessToken = response.headers.get('set-auth-jwt');
    if (!accessToken) throw unavailable();
    const session: Session = {
      id: body.data.session.id,
      user: {
        sub: body.data.user.id,
        email: body.data.user.email.toLowerCase(),
        emailVerified: body.data.user.emailVerified,
        name: body.data.user.name,
        profileComplete: Boolean(body.data.user.givenName && body.data.user.familyName),
        roles: (body.data.user.role ?? '')
          .split(',')
          .map((role) => role.trim())
          .filter(Boolean),
        passwordChangeRequired: body.data.user.mustChangePassword === true,
        ...(body.data.user.staffCode ? { staffCode: body.data.user.staffCode } : {}),
      },
      accessToken,
      csrf: csrfToken(sessionToken),
    };
    const until = Math.min(
      Date.now() + SESSION_CACHE_MS,
      tokenExpiry(accessToken) - TOKEN_MARGIN_MS,
      body.data.session.expiresAt.getTime(),
    );
    // Un profilo incompleto o una password temporanea stanno per cambiare: si richiede ogni volta,
    // così i dati nuovi arrivano subito nel token.
    if (!session.user.profileComplete || session.user.passwordChangeRequired) return session;
    if (this.cache.size >= SESSION_CACHE_LIMIT) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, {
      session,
      until,
      reportedAt: report ? now : (cached?.reportedAt ?? 0),
    });
    return session;
  }

  /** Chiude la sessione su Identity. Restituisce i cookie (scaduti) da rimandare al browser. */
  async signOut(
    cookieName: string,
    sessionToken: string,
    // L'origine della richiesta del browser, già controllata dal CSRF: Identity deve fidarsene.
    origin = this.config.PUBLIC_ORIGIN,
  ): Promise<string[]> {
    this.cache.delete(digest(sessionToken));
    try {
      const response = await guardedFetch(
        `${this.config.IDENTITY_URL}${IDENTITY_BASE_PATH}/sign-out`,
        {
          method: 'POST',
          headers: {
            cookie: `${cookieName}=${sessionToken}`,
            origin,
            'content-type': 'application/json',
          },
          body: '{}',
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
        },
      );
      await response.body?.cancel();
      return response.ok ? response.headers.getSetCookie() : [];
    } catch {
      // Anche se Identity non risponde, il browser perde il cookie: l'uscita vale comunque.
      return [];
    }
  }
}
