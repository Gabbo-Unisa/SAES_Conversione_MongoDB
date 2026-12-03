'use client';
import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { AUTH_SESSION_POLL_INTERVAL_MS, createApiClient } from '@eventflow/api-client';

export const orderLabels = {
  HELD: 'Posti prenotati',
  EXPIRED: 'Prenotazione scaduta',
  CANCELLED: 'Prenotazione annullata',
  CONFIRMED: 'Ordine confermato',
  REFUNDED: 'Pagamento rimborsato',
};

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
