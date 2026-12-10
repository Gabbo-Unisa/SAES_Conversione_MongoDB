import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';
import { ApiError } from './http';

/** Ruoli dell'account o del servizio, scritti da Identity nel token. */
const rolesSchema = z.object({ roles: z.array(z.string()) });

export type UserIdentity = {
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string;
  /** Nome e cognome dell'account (Identity li prende dalla registrazione o da Google). */
  givenName: string | null;
  familyName: string | null;
  /** Ruoli dell'account (customer, organizer, staff, admin…); vuoto con la password temporanea. */
  roles: string[];
  /** Organizzatore di gestore e addetti (UC-ACC-02); null per clienti e amministratori. */
  organizerId: string | null;
  /** Codice dell'addetto (UC-STF-01); null per gli altri account. */
  staffCode: string | null;
};
/** Testo del token ripulito; null se manca o è vuoto. */
function claimText(value: unknown, max = 255) {
  if (typeof value !== 'string') return null;
  const text = value.trim().slice(0, max);
  return text || null;
}
export class TokenVerifier {
  private readonly keys;
  constructor(
    private readonly issuer: string,
    private readonly audience: string,
  ) {
    const url = new URL(issuer);
    const loopback = ['127.0.0.1', 'localhost'].includes(url.hostname);
    // HTTP fuori da localhost solo se il deploy lo chiede esplicitamente (rete di laboratorio).
    const insecure = process.env['ALLOW_INSECURE_HTTP'] === 'true';
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (loopback || insecure)))
      throw new Error('Invalid issuer transport');
    // Chiavi pubbliche di Identity (Better Auth): con queste si controlla la firma dei token.
    this.keys = createRemoteJWKSet(new URL(`${issuer}/jwks`), {
      timeoutDuration: 2000,
    });
  }
  private async verify(authorization: string | undefined): Promise<JWTPayload> {
    const match = authorization?.match(/^Bearer ([A-Za-z0-9_.-]+)$/);
    if (!match?.[1]) throw new ApiError(401, 'UNAUTHENTICATED', 'Accedi al tuo account.');
    try {
      const { payload } = await jwtVerify(match[1], this.keys, {
        issuer: this.issuer,
        audience: this.audience,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'iat', 'exp'],
      });
      return payload;
    } catch (error) {
      if (error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout))
        throw new ApiError(401, 'UNAUTHENTICATED', 'Token non valido.');
      throw new ApiError(
        503,
        'IDENTITY_UNAVAILABLE',
        'La verifica dell’account non è disponibile al momento.',
      );
    }
  }
  async user(authorization: string | undefined): Promise<UserIdentity> {
    const claims = await this.verify(authorization);
    if (claims.azp !== 'eventflow-bff' || !claims.sub || !z.email().safeParse(claims.email).success)
      throw new ApiError(401, 'UNAUTHENTICATED', 'Serve un account utente.');
    return {
      subject: claims.sub,
      email: String(claims.email).trim().toLowerCase(),
      emailVerified: claims.email_verified === true,
      name: typeof claims.name === 'string' ? claims.name : String(claims.email),
      givenName: claimText(claims.given_name),
      familyName: claimText(claims.family_name),
      roles: rolesSchema.safeParse(claims).data?.roles ?? [],
      organizerId: claimText(claims.organizer_id, 64),
      staffCode: claimText(claims.staff_code, 16),
    };
  }
  async machine(authorization: string | undefined) {
    return this.service(authorization, 'eventflow-policy', 'policy-check');
  }
  async operator(authorization: string | undefined, recover = false) {
    const claims = await this.verify(authorization);
    const roles = rolesSchema.safeParse(claims);
    if (
      claims.azp !== 'eventflow-bff' ||
      !claims.sub ||
      !z.email().safeParse(claims.email).success ||
      claims.email_verified !== true
    )
      throw new ApiError(403, 'FORBIDDEN', 'Serve un account operatore confermato.');
    if (
      !roles.success ||
      !roles.data.roles.includes('ops-view') ||
      (recover && !roles.data.roles.includes('ops-recover'))
    )
      throw new ApiError(403, 'FORBIDDEN', 'Permessi da operatore insufficienti.');
    if (
      typeof claims.iat !== 'number' ||
      Date.now() / 1000 - claims.iat > 300 ||
      claims.iat > Date.now() / 1000 + 5
    )
      throw new ApiError(401, 'UNAUTHENTICATED', 'Aggiorna la sessione da operatore.');
    return { subject: claims.sub, canRecover: roles.data.roles.includes('ops-recover') };
  }
  async service(authorization: string | undefined, clientId: string, role: string) {
    const claims = await this.verify(authorization);
    const roles = rolesSchema.safeParse(claims);
    if (
      !claims.sub ||
      claims.azp !== clientId ||
      !roles.success ||
      !roles.data.roles.includes(role)
    )
      throw new ApiError(403, 'FORBIDDEN', 'Serve un permesso di servizio.');
    return { subject: claims.sub };
  }
}
