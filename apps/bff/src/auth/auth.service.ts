import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { stringifySetCookie } from 'cookie';
import { ApiError } from '@eventflow/service-runtime';
import { GatewayStore } from '../gateway-store';
import { IDLE_HEADER, isBackgroundRequest } from './activity';
import { IdentityClient } from './identity-client';
import type { AuthConfig } from './config';

const SESSION_COOKIE_MAX_LENGTH = 1024;

export class AuthService {
  constructor(
    readonly config: AuthConfig,
    readonly store: GatewayStore,
    readonly identity: IdentityClient,
  ) {}

  /** Nome del cookie di sessione scritto da Better Auth (prefisso "saes", vedi Identity). */
  sessionCookieName() {
    return `${this.config.secure ? '__Secure-' : ''}saes.session_token`;
  }

  /** Valore del cookie così com'è arrivato (non decodificato), per girarlo identico a Identity. */
  readSessionCookie(request: Request) {
    const prefix = `${this.sessionCookieName()}=`;
    const value = (request.headers.cookie ?? '')
      .split(/;\s*/)
      .find((part) => part.startsWith(prefix))
      ?.slice(prefix.length);
    return value && value.length <= SESSION_COOKIE_MAX_LENGTH && /^[\w.%+/=-]+$/.test(value)
      ? value
      : undefined;
  }

  /** Cookie scaduto: il browser cancella quello di sessione. */
  expiredSessionCookie() {
    return stringifySetCookie({
      name: this.sessionCookieName(),
      value: '',
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.secure,
      maxAge: 0,
    });
  }

  /**
   * La sessione dell'utente. Con la password ancora temporanea passa solo chi lo permette
   * esplicitamente (lettura della sessione e uscita): tutto il resto aspetta il cambio della
   * password (UC-ACC-02, flusso 4a).
   */
  async requireSession(request: Request, { activity = true, allowTemporaryPassword = false } = {}) {
    const token = this.readSessionCookie(request);
    if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Accedi al tuo account.');
    // Il client dice da quanto l'utente non fa nulla: un aggiornamento automatico non è attività.
    const counts = activity && !isBackgroundRequest(request.header(IDLE_HEADER), request.method);
    const session = await this.identity.session(this.sessionCookieName(), token, counts);
    if (!session) throw new ApiError(401, 'UNAUTHENTICATED', 'Accedi al tuo account.');
    if (session.user.passwordChangeRequired && !allowTemporaryPassword)
      throw new ApiError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        'Prima di continuare scegli una nuova password.',
      );
    return { id: session.id, session };
  }

  assertCsrf(request: Request, expected: string) {
    const value = request.header('x-csrf-token') ?? '';
    if (
      !this.config.PUBLIC_ORIGINS.includes(request.header('origin') ?? '') ||
      Buffer.byteLength(value) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(value), Buffer.from(expected))
    ) {
      throw new ApiError(403, 'CSRF_FAILED', 'Ricarica la pagina e ripeti l’azione.');
    }
  }
}
