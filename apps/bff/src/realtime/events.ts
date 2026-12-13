import {
  availabilitySchema,
  ORDER_EVENTS,
  orderCancelledSchema,
  orderCompletedSchema,
  orderPaidSchema,
  PAYMENT_EVENTS,
  paymentOutcomeSchema,
  realtimeHintSchema,
  realtimeScopeOf,
  type EventEnvelope,
  type RealtimeHint,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';

/** I messaggi che riguardano un ordine: chi li pubblica e come devono essere fatti. */
const orderMessages: Record<
  string,
  Pick<EventEnvelope, 'producer'> & {
    schema:
      | typeof orderPaidSchema
      | typeof orderCompletedSchema
      | typeof orderCancelledSchema
      | typeof paymentOutcomeSchema;
  }
> = {
  [ORDER_EVENTS.paid]: { producer: 'orders', schema: orderPaidSchema },
  [ORDER_EVENTS.completed]: { producer: 'orders', schema: orderCompletedSchema },
  [ORDER_EVENTS.cancelled]: { producer: 'orders', schema: orderCancelledSchema },
  [PAYMENT_EVENTS.outcome]: { producer: 'payments', schema: paymentOutcomeSchema },
};

/** Quali pagine aperte nei browser devono ricaricare i dati dopo un messaggio di RabbitMQ. */
export function realtimeHints(event: EventEnvelope): RealtimeHint[] {
  const invalid = () => new PermanentMessageError('Messaggio per il tempo reale non valido');
  const id = event.aggregateId;
  if (event.eventType === 'RealtimeInvalidated.v1') {
    const result = realtimeHintSchema.safeParse(event.data);
    // Ogni servizio avvisa solo delle sue cose: Reservation dei posti, gli altri di un ordine.
    if (!result.success || result.data.id !== id) throw invalid();
    if (result.data.scope !== realtimeScopeOf(event.producer)) throw invalid();
    return [result.data];
  }
  if (event.eventType === 'SaleAvailabilityChanged.v1') {
    if (event.producer !== 'reservations' || !availabilitySchema.safeParse(event.data).success)
      throw invalid();
    return [{ scope: 'sale', id }];
  }
  const known = Object.hasOwn(orderMessages, event.eventType)
    ? orderMessages[event.eventType]
    : undefined;
  const result = known?.schema.safeParse(event.data);
  if (known?.producer !== event.producer || !result?.success || result.data.orderId !== id)
    throw invalid();
  const order: RealtimeHint = { scope: 'order', id };
  // Un ordine completato compare nell'elenco dell'organizzatore (UC-REP-01).
  return event.eventType === ORDER_EVENTS.completed && 'organizerId' in result.data
    ? [
        order,
        {
          scope: 'organizer-orders',
          id: result.data.eventId,
          organizationId: result.data.organizerId,
        },
      ]
    : [order];
}

export const realtimeTopic = (hint: RealtimeHint) =>
  `${hint.scope}:${hint.id}:${'organizationId' in hint ? hint.organizationId : ''}`;
