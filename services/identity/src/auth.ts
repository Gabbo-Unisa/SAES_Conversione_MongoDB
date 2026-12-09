import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { admin, jwt } from 'better-auth/plugins';
import { createAccessControl } from 'better-auth/plugins/access';
import { adminAc, defaultStatements, userAc } from 'better-auth/plugins/admin/access';
import type { JwtOptions } from 'better-auth/plugins/jwt';
import type { Db, MongoClient } from 'mongodb';
import type { IdentityConfig } from './config';
import { serviceClients, serviceTokens } from './service-tokens';

/** Indirizzo sotto cui risponde Better Auth, uguale dietro al gateway e dentro la rete interna. */
export const IDENTITY_BASE_PATH = '/api/v1/identity';

/** I token degli utenti valgono 5 minuti, come quelli di Keycloak. */
export const USER_TOKEN_LIFETIME = '5m';

/** La sessione dura 8 ore dall'accesso (come la durata massima della sessione di Keycloak). */
export const SESSION_SECONDS = 8 * 60 * 60;

/** Il "client" che rappresenta il sito: i servizi accettano token di utenti solo con questo azp. */
export const USER_CLIENT = 'eventflow-bff';

/** I servizi che accettano i token degli utenti (audience). */
export const SERVICE_AUDIENCES = [
  'eventflow-catalog',
  'eventflow-booking',
  'eventflow-payments',
  'eventflow-tickets',
];

/**
 * Ruoli degli account. Un account può averne più di uno, separati da virgola (per esempio
 * "ops-view,ops-recover"): è il formato del plugin admin di Better Auth.
 */
export const ROLES = {
  customer: 'customer',
  admin: 'admin',
  opsView: 'ops-view',
  opsRecover: 'ops-recover',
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
function cleanName(value: unknown) {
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
      // Gli stessi dati che i servizi leggevano dai token di Keycloak.
      definePayload: ({ user }) => ({
        azp: USER_CLIENT,
        email: user.email,
        email_verified: user.emailVerified,
        name: user.name,
        given_name: cleanName(user['givenName']),
        family_name: cleanName(user['familyName']),
        roles: parseRoles(user['role']),
      }),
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
    baseURL: config.PUBLIC_ORIGIN,
    basePath: IDENTITY_BASE_PATH,
    secret: config.BETTER_AUTH_SECRET,
    trustedOrigins: [config.PUBLIC_ORIGIN],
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
      // Chi si è registrato con email e password e poi entra con Google (stessa email, verificata
      // da Google) ritrova il suo account.
      accountLinking: { enabled: true, trustedProviders: ['google'] },
    },
    user: {
      additionalFields: {
        givenName: { type: 'string', required: false, input: true },
        familyName: { type: 'string', required: false, input: true },
      },
    },
    session: {
      expiresIn: SESSION_SECONDS,
      // Durata fissa: la sessione non si allunga con l'uso.
      disableSessionRefresh: true,
    },
    databaseHooks: {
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
          [ROLES.opsView]: userAc,
          [ROLES.opsRecover]: userAc,
        },
      }),
      serviceTokens(serviceClients(config), jwtOptions),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
