/**
 * Chiamate del browser a Identity (Better Auth), attraverso il gateway.
 * Better Auth scrive da solo il cookie di sessione; il BFF lo legge nelle richieste successive.
 */
const IDENTITY = '/api/v1/identity';

/** Messaggi in italiano per i codici d'errore di Better Auth. */
const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'Email o password non corretti.',
  INVALID_EMAIL: 'Scrivi un indirizzo email valido.',
  INVALID_PASSWORD: 'Email o password non corretti.',
  PASSWORD_TOO_SHORT: 'La password deve avere almeno 8 caratteri.',
  PASSWORD_TOO_LONG: 'La password può avere al massimo 128 caratteri.',
  USER_ALREADY_EXISTS: 'Esiste già un account con questa email. Accedi.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Esiste già un account con questa email. Accedi.',
  BANNED_USER: 'Questo account è disattivato.',
};

export class IdentityError extends Error {}

async function post(path: string, body: object) {
  let response: Response;
  try {
    response = await fetch(`${IDENTITY}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body),
    });
  } catch {
    throw new IdentityError('Connessione non riuscita. Controlla la rete e riprova.');
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.status === 429)
    throw new IdentityError('Troppi tentativi. Aspetta un minuto e riprova.');
  if (!response.ok) {
    const code = data && typeof data === 'object' && 'code' in data ? String(data.code) : 'UNKNOWN';
    throw new IdentityError(
      messages[code] ?? 'L’accesso non è disponibile al momento. Riprova più tardi.',
    );
  }
  return data;
}

export function signIn(email: string, password: string) {
  return post('/sign-in/email', { email, password });
}

export function signUp(input: {
  givenName: string;
  familyName: string;
  email: string;
  password: string;
}) {
  return post('/sign-up/email', {
    ...input,
    name: `${input.givenName} ${input.familyName}`.trim(),
  });
}

/** Pagina che chiede nome e cognome quando mancano (account Google senza cognome). */
export const PROFILE_PAGE = '/completa-profilo';
export const profilePage = (returnTo: string) =>
  `${PROFILE_PAGE}?returnTo=${encodeURIComponent(returnTo)}`;

/** Salva nome e cognome; Identity ricompone il nome completo. */
export function completeProfile(givenName: string, familyName: string) {
  return post('/update-user', { givenName, familyName });
}

/**
 * Accesso con Google: Identity risponde con l'indirizzo della pagina di Google. Al ritorno si passa
 * dalla pagina del profilo, che prosegue subito se Google ha dato nome e cognome.
 */
export async function signInWithGoogle(returnTo: string) {
  const data = await post('/sign-in/social', {
    provider: 'google',
    callbackURL: profilePage(returnTo),
    errorCallbackURL: `/accedi?errore=google&returnTo=${encodeURIComponent(returnTo)}`,
  });
  const url = data && typeof data === 'object' && 'url' in data ? String(data.url) : '';
  if (!url) throw new IdentityError('L’accesso con Google non è disponibile al momento.');
  location.assign(url);
}

/** Solo pagine di questo sito, mai le API: evita i reindirizzamenti verso altri siti. */
export function safeReturnTo(value: unknown) {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value) || value.startsWith('/api/'))
    return '/';
  return value;
}
