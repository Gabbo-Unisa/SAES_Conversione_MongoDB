import { z } from 'zod';
import type { EventEnvelope } from './index.js';
import { message } from './sales.js';

export const realtimeHintSchema = z.discriminatedUnion('scope', [
  z.strictObject({ scope: z.literal('order'), id: z.uuid() }),
  z.strictObject({ scope: z.literal('sale'), id: z.uuid() }),
  z.strictObject({ scope: z.literal('organizer-orders'), id: z.uuid(), organizationId: z.uuid() }),
]);
export type RealtimeHint = z.infer<typeof realtimeHintSchema>;

export function realtimeInvalidation(
  producer: Exclude<EventEnvelope['producer'], 'catalog'>,
  hint: RealtimeHint,
) {
  const data = realtimeHintSchema.parse(hint);
  if (producer !== 'booking' && data.scope !== 'order') throw new Error('Invalid realtime scope');
  return message(producer, 'RealtimeInvalidated.v1', data.id, 1, data);
}

/**
 * Eventi che interessano il tempo reale del BFF. Ogni copia del BFF li riceve su una coda tutta
 * sua (passo 3 della migrazione), che esiste solo finché la copia è collegata.
 */
export const realtimeEventTypes = [
  'RealtimeInvalidated.v1',
  'OrderStatisticsChanged.v1',
  'OrderRefunded.v1',
  'SaleAvailabilityChanged.v1',
  'PaymentSucceeded.v1',
  'RefundSucceeded.v1',
  'RefundFailed.v1',
  'RefundReviewRequired.v1',
  'ConfirmedOrderRefundSucceeded.v1',
  'ConfirmedOrderRefundReviewRequired.v1',
];

/**
 * Eventi che sono solo un avviso per i browser collegati («ricarica i dati»). Se in quel momento
 * nessuna copia del BFF è collegata, l'avviso si può perdere senza danni: quando un browser si
 * ricollega, rilegge comunque i dati. Per questi eventi la pubblicazione non pretende una coda
 * di destinazione.
 */
export const bestEffortEventTypes: readonly string[] = ['RealtimeInvalidated.v1'];
