import {
  NOTIFICATION_EVENTS,
  organizerEventTypes,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import type { AlertOutcomes } from './events/alert-outcomes';
import type { Organizers } from './organizers/organizers';
import type { SaleConfirmations } from './publication/confirmations';

/**
 * Smista i messaggi ricevuti da Event: organizzatori (Identity), vendite (Reservation) ed esito
 * degli avvisi di variazione (Notification).
 */
export class EventMessages {
  constructor(
    private readonly organizers: Organizers,
    private readonly confirmations: SaleConfirmations,
    private readonly alerts: AlertOutcomes,
  ) {}

  handle(event: EventEnvelope) {
    const types: readonly string[] = organizerEventTypes;
    if (event.producer === 'notification' && event.eventType === NOTIFICATION_EVENTS.alerts)
      return this.alerts.handle(event);
    return event.producer === 'identity' && types.includes(event.eventType)
      ? this.organizers.handle(event)
      : this.confirmations.handle(event);
  }
}
