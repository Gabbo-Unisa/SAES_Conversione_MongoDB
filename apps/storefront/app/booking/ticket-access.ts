import { useQuery } from '@tanstack/react-query';
import { unwrap } from '@eventflow/api-client';
import type { BuyerApi } from './client';

/** Il QR di un biglietto: lo stesso a schermo e sul biglietto stampato (UC-ACQ-05, 4a). */
export function ticketQrPath(orderId: string, ticketId: string) {
  return `/api/v1/orders/${orderId}/tickets/${ticketId}/qr`;
}

/** Il codice in chiaro di un biglietto: si chiede solo quando serve e non resta in memoria. */
export function useTicketCode(
  api: BuyerApi,
  buyer: string,
  orderId: string,
  ticketId: string,
  enabled = true,
) {
  return useQuery({
    enabled,
    queryKey: ['ticket-code', buyer, orderId, ticketId],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/orders/{id}/tickets/{ticketId}/code', {
          params: { path: { id: orderId, ticketId } },
          cache: 'no-store',
          signal,
        }),
      ).code,
    gcTime: 0,
    staleTime: Infinity,
  });
}
