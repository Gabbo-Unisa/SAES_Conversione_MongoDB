import { organizerEventTypes, type EventEnvelope } from '@eventflow/event-contracts';
import type { Organizers } from './organizers/organizers';
import type { SaleConfirmations } from './publication/confirmations';

/** Smista i messaggi ricevuti da Event: organizzatori (Identity) e vendite (Reservation). */
export class EventMessages {
  constructor(
    private readonly organizers: Organizers,
    private readonly confirmations: SaleConfirmations,
  ) {}

  handle(event: EventEnvelope) {
    const types: readonly string[] = organizerEventTypes;
    return event.producer === 'identity' && types.includes(event.eventType)
      ? this.organizers.handle(event)
      : this.confirmations.handle(event);
  }
}
