'use client';

import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { AUTH_SESSION_POLL_INTERVAL_MS, createApiClient, unwrap } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';
import { passwordPage, profilePage } from './identity-api';

function AccountControls({ returnTo }: { returnTo: string }) {
  const [api] = useState(createApiClient);
  const session = useQuery({
    queryKey: ['session'],
    queryFn: async () => {
      const data = await api.getSession();
      api.setCsrfToken(data.user ? data.csrfToken : '');
      return data;
    },
    refetchInterval: AUTH_SESSION_POLL_INTERVAL_MS,
  });
  // Senza nome e cognome non si va avanti: servono negli ordini (UC-ACC-03). Con la password
  // temporanea, prima si sceglie una password nuova (UC-ACC-02, flusso 4a).
  const incomplete = session.data?.user?.profileComplete === false;
  const temporary = session.data?.user?.passwordChangeRequired === true;
  useEffect(() => {
    const here = location.pathname + location.search;
    if (temporary) location.replace(passwordPage(here));
    else if (incomplete) location.replace(profilePage(here));
  }, [incomplete, temporary]);
  const logout = useMutation({
    mutationFn: async () => {
      const data = unwrap(await api.client.POST('/api/v1/auth/logout'));
      api.setCsrfToken('');
      location.assign(data.logoutUrl);
    },
  });
  return (
    <nav className="account" aria-label="Account">
      <a href="/organizer/">Area organizzatori ↗</a>
      <div className="account-controls">
        {session.isPending ? (
          <span role="status">Caricamento…</span>
        ) : session.data?.user ? (
          <>
            <span className="account-email" title={session.data.user.email}>
              {session.data.user.email}
            </span>
            <a href="/tickets">I miei biglietti</a>
            <a href="/orders">I miei ordini</a>
            <Button variant="secondary" disabled={logout.isPending} onClick={() => logout.mutate()}>
              Esci
            </Button>
          </>
        ) : (
          <a
            className="account-sign-in"
            href={`/api/v1/auth/login?returnTo=${encodeURIComponent(returnTo)}`}
          >
            Accedi
          </a>
        )}
      </div>
      {(session.error || logout.error) && (
        <Alert>Impossibile verificare l’account. Prova a ricaricare la pagina.</Alert>
      )}
    </nav>
  );
}

export function Account({ returnTo = '/' }: { returnTo?: string } = {}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <AccountControls returnTo={returnTo} />
    </QueryClientProvider>
  );
}
