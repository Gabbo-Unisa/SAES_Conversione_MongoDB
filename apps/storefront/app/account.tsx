'use client';

import { useState } from 'react';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { AUTH_SESSION_POLL_INTERVAL_MS, createApiClient, unwrap } from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';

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
