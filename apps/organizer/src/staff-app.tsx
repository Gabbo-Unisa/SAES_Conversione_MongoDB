import { useMutation, useQuery } from '@tanstack/react-query';
import { AUTH_SESSION_POLL_INTERVAL_MS } from '@eventflow/api-client';
import { Button, Loading } from '@eventflow/ui';
import { api, hasRole, loadSession, queryClient, unwrap } from './api';
import { Brand } from './brand';
import { ErrorMessage } from './feedback';
import { StaffArea } from './staff-area';

/**
 * «App Staff»: ingresso separato e installabile sul telefono (PWA). Mostra solo quello che serve a
 * un addetto: gli eventi assegnati e la verifica dei biglietti al varco (UC-ACS-01, 02, 03).
 */
export function StaffApp() {
  const session = useQuery({
    queryKey: ['session'],
    queryFn: loadSession,
    refetchInterval: AUTH_SESSION_POLL_INTERVAL_MS,
  });
  const logout = useMutation({
    mutationFn: async () => {
      const result = unwrap(await api.client.POST('/api/v1/auth/logout'));
      queryClient.clear();
      api.setCsrfToken('');
      location.assign(result.logoutUrl);
    },
  });
  const user = session.data?.user;
  return (
    <main>
      <header className="topbar">
        <Brand href="/organizer/staff" caption="App Staff" />
        <nav aria-label="Account">
          {user && (
            <>
              {user.staffCode && (
                <span className="staff-code" title="Il tuo codice addetto">
                  Codice addetto <strong>{user.staffCode}</strong>
                </span>
              )}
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
          <h1>App Staff</h1>
          <p>Accedi con il tuo account da addetto per vedere gli eventi assegnati.</p>
          <a
            className="ef-button login-link"
            href={`/api/v1/auth/login?returnTo=${encodeURIComponent('/organizer/staff')}`}
          >
            Accedi
          </a>
        </section>
      ) : user.passwordChangeRequired ? (
        // loadSession sta portando l'utente alla pagina del cambio password.
        <Loading />
      ) : hasRole(user, 'staff') ? (
        <StaffArea />
      ) : (
        <section className="panel">
          <h1>App Staff</h1>
          <p role="alert">Questa app è riservata agli addetti degli eventi.</p>
          <a href="/organizer/">All’area organizzatori</a>
        </section>
      )}
      <footer>SAES-OPS</footer>
    </main>
  );
}
