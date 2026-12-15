import { createApiClient, newId, unwrap, ApiRequestError } from '@eventflow/api-client';
import { QueryClient } from '@tanstack/react-query';

export const api = createApiClient();
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } },
});
export { newId, unwrap, ApiRequestError };
export type { Schemas } from '@eventflow/api-client';

export async function loadSession() {
  const session = await api.getSession();
  api.setCsrfToken(session.user ? session.csrfToken : '');
  const here = encodeURIComponent(location.pathname + location.search);
  // Password temporanea (gestori, addetti, primo amministratore): prima se ne sceglie una nuova
  // nel sito. Account Google senza cognome: il sito chiede nome e cognome. Poi si torna qui.
  if (session.user?.passwordChangeRequired) location.replace(`/cambia-password?returnTo=${here}`);
  else if (session.user?.profileComplete === false)
    location.replace(`/completa-profilo?returnTo=${here}`);
  if (!session.user)
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
  return session;
}

export const roles = { OWNER: 'Gestore', STAFF: 'Addetto' } as const;

/** Ruoli dell'account (dal token di Identity). */
export const hasRole = (user: { roles?: string[] | undefined } | null | undefined, role: string) =>
  user?.roles?.includes(role) === true;
