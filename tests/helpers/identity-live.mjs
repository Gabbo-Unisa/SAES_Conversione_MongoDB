/**
 * Aiuti per i test che parlano con il vero Identity (Better Auth) dentro la rete di compose.
 * I test chiamano Identity direttamente (http://identity:4005), con l'Origin del sito come farebbe
 * il browser, e con un indirizzo x-real-ip diverso per ogni prova: i limiti sui tentativi contano
 * per indirizzo.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const IDENTITY_PATH = '/api/v1/identity';
export const identityUrl = () => process.env.IDENTITY_URL;
export const publicOrigin = () => process.env.PUBLIC_ORIGIN;
export const sessionCookieName = () =>
  `${publicOrigin().startsWith('https:') ? '__Secure-' : ''}saes.session_token`;

export const randomIp = () => `10.${randomInt(1, 255)}.${randomInt(1, 255)}.${randomInt(1, 255)}`;

export const uniqueEmail = (label = 'cliente') => `${label}-${randomUUID()}@eventflow.test`;

export const demoUsers = () => JSON.parse(readFileSync(process.env.DEMO_USERS_FILE, 'utf8'));
export const demoUser = (username) => demoUsers().find((user) => user.username === username);

function parseBody(text) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/** Richiesta a Identity. Restituisce stato, corpo, cookie di sessione (se c'è) e header. */
export async function identityRequest(path, { body, cookie, ip = randomIp(), method } = {}) {
  const response = await fetch(`${identityUrl()}${IDENTITY_PATH}${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      origin: publicOrigin(),
      'x-real-ip': ip,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  });
  const text = await response.text();
  const data = parseBody(text);
  const session = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .find((pair) => pair.startsWith(`${sessionCookieName()}=`) && pair.length > 25);
  return { status: response.status, body: data, cookie: session, headers: response.headers };
}

export async function signUp(input, options) {
  return identityRequest('/sign-up/email', {
    body: {
      givenName: 'Maria',
      familyName: 'Rossi',
      name: 'Maria Rossi',
      password: 'password-di-prova',
      ...input,
    },
    ...options,
  });
}

export async function signIn(email, password, options) {
  return identityRequest('/sign-in/email', { body: { email, password }, ...options });
}

/** Token di un servizio, chiesto come fanno i servizi (ClientCredentials). */
export async function serviceToken(clientId, clientSecret) {
  return identityRequest('/service-token', { body: { clientId, clientSecret } });
}
