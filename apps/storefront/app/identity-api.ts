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
  // Un account disattivato non si distingue da credenziali sbagliate (UC-ACC-02, eccezione 3a).
  BANNED_USER: 'Email o password non corretti.',
};

export class IdentityError extends Error {}

async function post(path: string, body: object, overrides: Record<string, string> = {}) {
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
      overrides[code] ??
        messages[code] ??
        'L’accesso non è disponibile al momento. Riprova più tardi.',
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

/** Pagina per scegliere una password nuova al posto di quella temporanea (UC-ACC-02, flusso 4a). */
export const PASSWORD_PAGE = '/cambia-password';
export const passwordPage = (returnTo: string) =>
  `${PASSWORD_PAGE}?returnTo=${encodeURIComponent(returnTo)}`;

/**
 * Cambio della password. Le altre sessioni dell'account si chiudono: chi conosceva la password
 * temporanea non resta dentro.
 */
export function changePassword(currentPassword: string, newPassword: string) {
  return post(
    '/change-password',
    { currentPassword, newPassword, revokeOtherSessions: true },
    {
      INVALID_PASSWORD: 'La password attuale non è corretta.',
      PASSWORD_TOO_SHORT: 'La nuova password deve avere almeno 8 caratteri.',
    },
  );
}

/** Ruoli che lavorano nell'area organizzatori invece che nel sito dei clienti. */
const ORGANIZER_ROLES = ['organizer', 'staff'];

/**
 * Dove andare dopo l'accesso: prima il cambio della password temporanea, poi la pagina richiesta.
 * Chi entra dalla home senza una meta precisa va nella sua area: gestori e addetti nell'area
 * organizzatori, l'amministratore nella sua console.
 */
export function destinationAfterSignIn(
  user: { roles?: string[] | undefined; passwordChangeRequired?: boolean | undefined } | null,
  returnTo: string,
) {
  const roles = user?.roles ?? [];
  const target =
    returnTo !== '/'
      ? returnTo
      : roles.includes('admin')
        ? '/organizer/admin'
        : roles.some((role) => ORGANIZER_ROLES.includes(role))
          ? '/organizer/'
          : '/';
  return user?.passwordChangeRequired ? passwordPage(target) : target;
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

/**
 * Se l'utente ha annullato l'accesso con Google (UC-ACC-03, 3a), Google torna con
 * `error=access_denied`: si riporta alla pagina da cui era partito. Con altri errori resta la
 * schermata di accesso, con l'avviso. Null se non è il caso di un annullamento.
 */
export function googleCancelDestination(query: Record<string, string | string[] | undefined>) {
  return query['errore'] === 'google' && query['error'] === 'access_denied'
    ? safeReturnTo(query['returnTo'])
    : null;
}

/**
 * L'email di Google è già di un account Cliente (UC-ACC-03, 5b): Identity non collega da sola e
 * torna con `error=account_not_linked`. Il cliente entra con la password, poi conferma.
 */
export function googleNotLinked(query: Record<string, string | string[] | undefined>) {
  const error = query['error'];
  return query['errore'] === 'google' && typeof error === 'string' && /not[_ ]linked/i.test(error);
}

/** La pagina che chiede al cliente di confermare il collegamento di Google al suo account. */
export const GOOGLE_LINK_PAGE = '/collega-google';
export const googleLinkPage = (returnTo: string) =>
  `${GOOGLE_LINK_PAGE}?returnTo=${encodeURIComponent(returnTo)}`;

/** Collega Google all'account con cui si è entrati: Identity risponde con l'indirizzo di Google. */
export async function linkGoogle(returnTo: string) {
  const data = await post('/link-social', {
    provider: 'google',
    callbackURL: returnTo,
    errorCallbackURL: `${googleLinkPage(returnTo)}&errore=collegamento`,
  });
  const url = data && typeof data === 'object' && 'url' in data ? String(data.url) : '';
  if (!url) throw new IdentityError('Il collegamento con Google non è disponibile al momento.');
  location.assign(url);
}

/** Solo pagine di questo sito, mai le API: evita i reindirizzamenti verso altri siti. */
export function safeReturnTo(value: unknown) {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value) || value.startsWith('/api/'))
    return '/';
  return value;
}
