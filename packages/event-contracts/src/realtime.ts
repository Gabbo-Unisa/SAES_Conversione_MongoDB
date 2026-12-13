import { z } from 'zod';
import type { EventEnvelope } from './index.js';
import { ORDER_EVENTS } from './orders.js';
import { PAYMENT_EVENTS } from './payments.js';
import { message } from './sales.js';

export const realtimeHintSchema = z.discriminatedUnion('scope', [
  z.strictObject({ scope: z.literal('order'), id: z.uuid() }),
  z.strictObject({ scope: z.literal('sale'), id: z.uuid() }),
  z.strictObject({ scope: z.literal('organizer-orders'), id: z.uuid(), organizationId: z.uuid() }),
]);
export type RealtimeHint = z.infer<typeof realtimeHintSchema>;

/** Chi può avvisare di che cosa: Reservation dei posti di un evento, gli altri di un ordine. */
const scopes = {
  reservations: 'sale',
  orders: 'order',
  payments: 'order',
  tickets: 'order',
} as const;
export type RealtimeProducer = keyof typeof scopes;
export const realtimeScopeOf = (producer: EventEnvelope['producer']) =>
  producer in scopes ? scopes[producer as RealtimeProducer] : null;

/** «Ricarica i dati»: i posti di un evento (Reservation) o un ordine (Order, Payment, Ticket). */
export function realtimeInvalidation(producer: RealtimeProducer, id: string) {
  const data = realtimeHintSchema.parse({ scope: scopes[producer], id });
  return message(producer, 'RealtimeInvalidated.v1', id, 1, data);
}

/**
 * Eventi che interessano il tempo reale del BFF. Ogni copia del BFF li riceve su una coda tutta
 * sua (passo 3 della migrazione), che esiste solo finché la copia è collegata.
 */
export const realtimeEventTypes = [
  'RealtimeInvalidated.v1',
  'SaleAvailabilityChanged.v1',
  PAYMENT_EVENTS.outcome,
  ...Object.values(ORDER_EVENTS),
];

/**
 * Eventi che sono solo un avviso per i browser collegati («ricarica i dati»). Se in quel momento
 * nessuna copia del BFF è collegata, l'avviso si può perdere senza danni: quando un browser si
 * ricollega, rilegge comunque i dati. Per questi eventi la pubblicazione non pretende una coda
 * di destinazione.
 */
export const bestEffortEventTypes: readonly string[] = ['RealtimeInvalidated.v1'];
