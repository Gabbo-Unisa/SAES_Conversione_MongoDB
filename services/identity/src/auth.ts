import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { admin, jwt } from 'better-auth/plugins';
import { createAccessControl } from 'better-auth/plugins/access';
import { adminAc, defaultStatements, userAc } from 'better-auth/plugins/admin/access';
import type { JwtOptions } from 'better-auth/plugins/jwt';
import type { Db, MongoClient } from 'mongodb';
import type { IdentityConfig } from './config';
import { serviceClients, serviceTokens } from './service-tokens';
import { sessionActivity } from './session-activity';
import { temporaryPassword } from './temporary-password';

/** Indirizzo sotto cui risponde Better Auth, uguale dietro al gateway e dentro la rete interna. */
export const IDENTITY_BASE_PATH = '/api/v1/identity';

/** I token degli utenti valgono 5 minuti, come quelli di Keycloak. */
export const USER_TOKEN_LIFETIME = '5m';

/**
 * La sessione dura al massimo 8 ore dall'accesso (come in Keycloak). Prima, se l'utente non fa
 * niente per 30 minuti, la chiude sessionActivity.
 */
export const SESSION_SECONDS = 8 * 60 * 60;

/** Il "client" che rappresenta il sito: i servizi accettano token di utenti solo con questo azp. */
export const USER_CLIENT = 'eventflow-bff';

/** I servizi che accettano i token degli utenti (audience). */
export const SERVICE_AUDIENCES = [
  'eventflow-identity',
  'eventflow-events',
  'eventflow-reservations',
  'eventflow-orders',
  'eventflow-payments',
  'eventflow-tickets',
  'eventflow-analytics',
  'eventflow-reviews',
];

/**
 * Ruoli degli account. Un account può averne più di uno, separati da virgola: è il formato del
 * plugin admin di Better Auth.
 */
export const ROLES = {
  customer: 'customer',
  admin: 'admin',
  /** Gestore di un organizzatore (UC-ADM-01). */
  organizer: 'organizer',
  /** Addetto di un organizzatore (UC-STF-01). */
  staff: 'staff',
} as const;

export function parseRoles(role: unknown): string[] {
  return typeof role === 'string' && role
    ? role
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
    : [];
}

/** Nome o cognome ripulito: spazi tolti, al massimo 100 caratteri, null se vuoto. */
export function cleanName(value: unknown) {
  if (typeof value !== 'string') return null;
  const text = value.trim().slice(0, 100);
  return text || null;
}

const accessControl = createAccessControl(defaultStatements);

export function issuer(config: IdentityConfig) {
  return `${config.PUBLIC_ORIGIN}${IDENTITY_BASE_PATH}`;
}

export function createAuth(config: IdentityConfig, db: Db, client: MongoClient) {
  const jwtOptions: JwtOptions = {
    // RS256 come Keycloak: i servizi controllano la firma con la chiave pubblica (/jwks).
    jwks: { keyPairConfig: { alg: 'RS256', modulusLength: 2048 } },
    jwt: {
      issuer: issuer(config),
      audience: SERVICE_AUDIENCES,
      expirationTime: USER_TOKEN_LIFETIME,
      // Gli stessi dati che i servizi leggevano dai token di Keycloak, più l'organizzatore
      // (UC-ACC-02: la sessione di gestore e staff è associata al loro organizzatore) e il codice
      // dell'addetto. Con la password ancora temporanea il token non ha ruoli.
      definePayload: ({ user }) => {
        const temporary = user['mustChangePassword'] === true;
        return {
          azp: USER_CLIENT,
          email: user.email,
          email_verified: user.emailVerified,
          name: user.name,
          given_name: cleanName(user['givenName']),
          family_name: cleanName(user['familyName']),
          roles: temporary ? [] : parseRoles(user['role']),
          organizer_id: typeof user['organizerId'] === 'string' ? user['organizerId'] : null,
          staff_code: typeof user['staffCode'] === 'string' ? user['staffCode'] : null,
          ...(temporary ? { password_change_required: true } : {}),
        };
      },
    },
  };
  const google =
    config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: config.GOOGLE_CLIENT_ID,
            clientSecret: config.GOOGLE_CLIENT_SECRET,
            // Google chiede sempre quale account usare, anche se nel browser ce n'è uno solo.
            prompt: 'select_account' as const,
            mapProfileToUser: (profile: { given_name?: string; family_name?: string }) => ({
              givenName: cleanName(profile.given_name),
              familyName: cleanName(profile.family_name),
            }),
          },
        }
      : {};
  return betterAuth({
    appName: 'SAES-OPS',
    // Un nome per macchina (DC-22, DC-59): l'indirizzo di Better Auth, compreso il ritorno da Google,
    // segue il nome con cui arriva la richiesta, purché sia tra quelli ammessi. Le chiamate interne
    // del gateway arrivano con il nome del servizio e usano il nome principale.
    baseURL: {
      allowedHosts: config.PUBLIC_ORIGINS.map((origin) => new URL(origin).host),
      protocol: config.secure ? 'https' : 'http',
      fallback: config.PUBLIC_ORIGIN,
    },
    basePath: IDENTITY_BASE_PATH,
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: config.PUBLIC_ORIGINS,
    // Con il client le operazioni di più documenti (account + utente) sono in una transazione.
    database: mongodbAdapter(db, { client }),
    // UC-ACC-01: email e password, almeno 8 caratteri; dopo la registrazione si è già dentro.
    // Senza conferma dell'email e senza reset della password (esclusi dalla traccia).
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      requireEmailVerification: false,
    },
    socialProviders: google,
    account: {
      // UC-ACC-03, flusso 5b: Google non si collega da solo a un account che esiste già (stessa
      // email). Il cliente prima entra con la password di quell'account, poi conferma il
      // collegamento (/link-social, dalla pagina «Collega Google»).
      accountLinking: {
        enabled: true,
        trustedProviders: ['google'],
        disableImplicitLinking: true,
      },
    },
    user: {
      additionalFields: {
        givenName: { type: 'string', required: false, input: true },
        familyName: { type: 'string', required: false, input: true },
        // Scritti solo da Identity (input: false): nessuno li cambia da /update-user.
        organizerId: { type: 'string', required: false, input: false },
        staffCode: { type: 'string', required: false, input: false },
      },
    },
    session: {
      expiresIn: SESSION_SECONDS,
      // Durata massima fissa: la sessione non si allunga con l'uso (l'inattività la gestisce
      // sessionActivity).
      disableSessionRefresh: true,
    },
    databaseHooks: {
      account: {
        create: {
          // UC-ACC-02, flusso 2a: con Google accede solo il cliente. Gestori, addetti e
          // amministratori entrano con email e password (e la password temporanea va cambiata).
          before: async (account, ctx) => {
            if (account.providerId === 'credential' || !ctx) return;
            const owner = (await ctx.context.internalAdapter.findUserById(account.userId)) as {
              role?: unknown;
            } | null;
            const roles = parseRoles(owner?.role);
            if (owner && roles.some((role) => role !== ROLES.customer)) return false;
          },
        },
      },
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              givenName: cleanName(user['givenName']),
              familyName: cleanName(user['familyName']),
            },
          }),
        },
        update: {
          // Pagina «Completa il profilo» (/update-user): nomi ripuliti, e il nome completo segue
          // sempre nome e cognome.
          before: async (user) => {
            const data: Record<string, unknown> = { ...user };
            if ('givenName' in data) data['givenName'] = cleanName(data['givenName']);
            if ('familyName' in data) data['familyName'] = cleanName(data['familyName']);
            if (data['givenName'] && data['familyName'])
              data['name'] = `${String(data['givenName'])} ${String(data['familyName'])}`;
            return { data };
          },
        },
      },
    },
    rateLimit: {
      enabled: true,
      // Contatori su MongoDB: valgono per tutte le copie di Identity.
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 60, max: 5 },
        '/change-password': { window: 60, max: 10 },
        // Le chiamate interne (il BFF che legge le sessioni, i servizi che leggono le chiavi o
        // chiedono il loro token) non passano dal gateway e non hanno x-real-ip: Better Auth le
        // conterebbe tutte insieme, con 100 richieste al minuto per l'intero sito. Dall'esterno
        // x-real-ip c'è sempre (lo scrive il gateway) e il limite per indirizzo resta.
        ...Object.fromEntries(
          ['/get-session', '/jwks', '/token', '/service-token'].map((path) => [
            path,
            (request: Request, current: { window: number; max: number }) =>
              request.headers.get('x-real-ip') ? current : false,
          ]),
        ),
      },
    },
    advanced: {
      cookiePrefix: 'saes',
      useSecureCookies: config.secure,
      // Il gateway scrive l'indirizzo vero di chi chiama in x-real-ip (serve ai limiti di richieste).
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
    },
    plugins: [
      jwt(jwtOptions),
      admin({
        defaultRole: ROLES.customer,
        adminRoles: [ROLES.admin],
        ac: accessControl,
        roles: {
          [ROLES.admin]: adminAc,
          [ROLES.customer]: userAc,
          [ROLES.organizer]: userAc,
          [ROLES.staff]: userAc,
        },
      }),
      serviceTokens(serviceClients(config), jwtOptions),
      sessionActivity(),
      temporaryPassword(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
