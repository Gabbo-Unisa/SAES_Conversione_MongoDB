'use client';
import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  AUTH_SESSION_POLL_INTERVAL_MS,
  createApiClient,
  type Schemas,
} from '@eventflow/api-client';
import { Alert, Button } from '@eventflow/ui';

export type BuyerApi = ReturnType<typeof createApiClient>;

export const reservationLabels = {
  ATTIVA: 'Posti prenotati',
  IN_PAGAMENTO: 'Pagamento in corso',
  CONVERTITA: 'Acquisto completato',
  SCADUTA: 'Prenotazione scaduta',
  ANNULLATA: 'Prenotazione annullata',
} satisfies Record<Schemas['Reservation']['state'], string>;
export const orderLabels = {
  IN_ATTESA: 'In attesa di pagamento',
  PAGATO: 'Pagato',
  COMPLETATO: 'Completato',
  ANNULLATO: 'Annullato',
} satisfies Record<Schemas['Order']['state'], string>;

export function BookingProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
export function useBuyer() {
  const [api] = useState(createApiClient);
  const session = useQuery({
    queryKey: ['buyer-session'],
    queryFn: async () => {
      const result = await api.getSession();
      api.setCsrfToken(result.user ? result.csrfToken : '');
      return result;
    },
    refetchInterval: AUTH_SESSION_POLL_INTERVAL_MS,
  });
  if (session.data) {
    api.setCsrfToken(session.data.user ? session.data.csrfToken : '');
  }
  return { api, session };
}
/**
 * Se un aggiornamento in sottofondo non riesce, i dati già caricati restano in pagina (posti scelti,
 * QR aperto, modulo di pagamento) e compare solo questo avviso.
 */
export function StaleNotice({ query }: { query: { isRefetchError: boolean } }) {
  return query.isRefetchError ? (
    <p className="muted" role="status">
      Aggiornamento non riuscito: i dati possono essere vecchi. Riprovo tra poco.
    </p>
  ) : null;
}
/** Il contenuto serve solo a chi ha un account: finché la sessione non è nota, si aspetta. */
export function BuyerOnly({
  session,
  returnTo,
  label,
  children,
}: {
  session: ReturnType<typeof useBuyer>['session'];
  returnTo: string;
  label: string;
  children: (buyer: string) => ReactNode;
}) {
  if (session.isPending) return <p role="status">Verifico l’account…</p>;
  if (session.isLoadingError)
    return (
      <Alert>
        Impossibile verificare l’account.{' '}
        <Button onClick={() => void session.refetch()}>Riprova</Button>
      </Alert>
    );
  if (!session.data.user) return <SignIn returnTo={returnTo} label={label} />;
  return children(session.data.user.sub);
}
export function SignIn({
  returnTo,
  label = 'Accedi per prenotare i posti',
}: {
  returnTo: string;
  label?: string;
}) {
  return (
    <p className="booking-sign-in">
      <a
        className="site-action"
        href={`/api/v1/auth/login?returnTo=${encodeURIComponent(returnTo)}`}
      >
        {label}
      </a>
    </p>
  );
}
