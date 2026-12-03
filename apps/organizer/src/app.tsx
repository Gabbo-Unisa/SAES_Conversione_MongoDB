import { lazy, Suspense, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Loading } from '@eventflow/ui';
import { api, loadSession, queryClient, unwrap } from './api';
import { ErrorMessage } from './feedback';
import { Organizations } from './organizations';
import { useOperatorAccess } from './ops/access';
import { clearOperatorRequests } from './ops/pending';
import { AUTH_SESSION_POLL_INTERVAL_MS } from '@eventflow/api-client';
import { Brand } from './brand';
const OperatorPage = lazy(() => import('./ops/page'));

export function App() {
  const session = useQuery({
    queryKey: ['session'],
    queryFn: loadSession,
    refetchInterval: AUTH_SESSION_POLL_INTERVAL_MS,
  });
  const [invite, setInvite] = useState(() => new URLSearchParams(location.search).get('invite'));
  const [selected, setSelected] = useState(() => new URLSearchParams(location.search).get('org'));
  function select(id: string) {
    history.replaceState(null, '', `/organizer/?org=${encodeURIComponent(id)}`);
    setSelected(id);
  }
  const accept = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.POST('/api/v1/invitations/accept', { body: { token: invite ?? '' } }),
      ),
    onSuccess: async (result) => {
      setInvite(null);
      select(result.organizationId);
      await queryClient.invalidateQueries();
    },
  });
  const logout = useMutation({
    mutationFn: async () => {
      const result = unwrap(await api.client.POST('/api/v1/auth/logout'));
      queryClient.clear();
      clearOperatorRequests();
      api.setCsrfToken('');
      location.assign(result.logoutUrl);
    },
  });
  const user = session.data?.user;
  const operator = useOperatorAccess(user?.sub),
    isOperatorPage = location.pathname.replace(/\/$/, '') === '/organizer/ops';
  return (
    <main>
      <header className="topbar">
        <Brand caption={isOperatorPage ? 'Area operatore' : 'Area organizzatori'} />
        <nav aria-label="Account">
          {user && (
            <>
              <span className="account-email">{user.email}</span>
              {operator.data && <a href="/organizer/ops">Area operatore</a>}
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
          {isOperatorPage ? <h1>Area operatore</h1> : <h1>Area organizzatori</h1>}
          <p>
            {isOperatorPage
              ? 'Accedi con l’account di assistenza.'
              : 'Organizzazioni, membri ed eventi in un’unica area.'}
          </p>
          <a
            className="ef-button login-link"
            href={`/api/v1/auth/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`}
          >
            Accedi
          </a>
        </section>
      ) : isOperatorPage ? (
        operator.isPending ? (
          <Loading />
        ) : operator.isError ? (
          <>
            <ErrorMessage error={operator.error} />
            <Button onClick={() => void operator.refetch()}>Ripeti la verifica dell’accesso</Button>
          </>
        ) : operator.data ? (
          <Suspense fallback={<Loading />}>
            <OperatorPage actor={user.sub} canRecover={operator.data.canRecover} />
          </Suspense>
        ) : (
          <section className="panel">
            <h1>Area operatore</h1>
            <p role="alert">Non hai accesso all’area operatore.</p>
            <a href="/organizer/">Alle organizzazioni</a>
          </section>
        )
      ) : (
        <>
          {invite && (
            <section className="panel invitation">
              <h2>Hai ricevuto un invito a unirti a un’organizzazione</h2>
              <p>
                Accetta l’invito con l’account dell’email a cui è stato inviato. Hai fatto l’accesso
                come {user.email}.
              </p>
              <ErrorMessage error={accept.error} />
              <Button disabled={accept.isPending} onClick={() => accept.mutate()}>
                Accetta l’invito
              </Button>
            </section>
          )}
          <Organizations selected={selected} onSelect={select} />
        </>
      )}
      <footer>SAES-OPS</footer>
    </main>
  );
}
