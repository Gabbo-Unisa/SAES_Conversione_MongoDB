import { lazy, Suspense, useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Loading } from '@eventflow/ui';
import { api, hasRole, loadSession, queryClient, unwrap } from './api';
import { ErrorMessage } from './feedback';
import { Organizations } from './organizations';
import { AUTH_SESSION_POLL_INTERVAL_MS } from '@eventflow/api-client';
import { Brand } from './brand';
const AdminPage = lazy(() => import('./admin'));

const page = location.pathname.replace(/\/$/, '');

export function App() {
  const session = useQuery({
    queryKey: ['session'],
    queryFn: loadSession,
    refetchInterval: AUTH_SESSION_POLL_INTERVAL_MS,
  });
  const [selected, setSelected] = useState(() => new URLSearchParams(location.search).get('org'));
  function select(id: string) {
    history.replaceState(null, '', `/organizer/?org=${encodeURIComponent(id)}`);
    setSelected(id);
  }
  const logout = useMutation({
    mutationFn: async () => {
      const result = unwrap(await api.client.POST('/api/v1/auth/logout'));
      queryClient.clear();
      api.setCsrfToken('');
      location.assign(result.logoutUrl);
    },
  });
  const user = session.data?.user;
  const isAdminPage = page === '/organizer/admin',
    isAdmin = hasRole(user, 'admin'),
    worksForOrganizer = hasRole(user, 'organizer') || hasRole(user, 'staff');
  // L'amministratore della piattaforma non ha un organizzatore: la sua area è la console.
  useEffect(() => {
    if (isAdmin && !worksForOrganizer && page === '/organizer')
      location.replace('/organizer/admin');
  }, [isAdmin, worksForOrganizer]);
  // Un cliente non ha un'area qui: lo si riporta al sito, dove ha i suoi biglietti.
  useEffect(() => {
    if (user && !user.passwordChangeRequired && !isAdmin && !worksForOrganizer)
      location.replace('/');
  }, [user, isAdmin, worksForOrganizer]);
  return (
    <main>
      <header className="topbar">
        <Brand caption={isAdminPage ? 'Area amministratore' : 'Area organizzatori'} />
        <nav aria-label="Account">
          {user && (
            <>
              <span className="account-email">{user.email}</span>
              {user.staffCode && (
                <span className="staff-code" title="Il tuo codice addetto">
                  Codice addetto <strong>{user.staffCode}</strong>
                </span>
              )}
              {isAdmin && !isAdminPage && <a href="/organizer/admin">Area amministratore</a>}
              <Button
                variant="secondary"
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
              >
                Esci
              </Button>
            </>
          )}
        </nav>
      </header>
      <ErrorMessage error={logout.error} />
      <ErrorMessage error={session.error} />
      {session.isPending ? (
        <Loading />
      ) : !user ? (
        <section className="welcome">
          <h1>{isAdminPage ? 'Area amministratore' : 'Area organizzatori'}</h1>
          <p>
            {isAdminPage
              ? 'Accedi con l’account dell’amministratore della piattaforma.'
              : 'Eventi, staff e vendite del tuo organizzatore in un’unica area.'}
          </p>
          <a
            className="ef-button login-link"
            href={`/api/v1/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`}
          >
            Accedi
          </a>
        </section>
      ) : user.passwordChangeRequired ? (
        // loadSession sta portando l'utente alla pagina del cambio password.
        <Loading />
      ) : isAdminPage ? (
        isAdmin ? (
          <Suspense fallback={<Loading />}>
            <AdminPage />
          </Suspense>
        ) : (
          <section className="panel">
            <h1>Area amministratore</h1>
            <p role="alert">Non hai accesso all’area amministratore.</p>
            <a href="/organizer/">All’area organizzatori</a>
          </section>
        )
      ) : (
        <Organizations selected={selected} onSelect={select} />
      )}
      <footer>SAES-OPS</footer>
    </main>
  );
}
