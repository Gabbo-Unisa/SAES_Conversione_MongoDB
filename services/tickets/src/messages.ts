import { PermanentMessageError } from '@eventflow/messaging';
import { ORDER_EVENTS, type EventEnvelope } from '@eventflow/event-contracts';
import type { IssueTickets } from './issue';
import type { Projections } from './projections';

/** Smista i messaggi ricevuti da Ticket: ordini da trasformare in biglietti, eventi e addetti. */
export class TicketMessages {
  constructor(
    private readonly issue: IssueTickets,
    private readonly projections: Projections,
  ) {}

  handle(event: EventEnvelope) {
    if (event.eventType === ORDER_EVENTS.paid) return this.issue.handle(event);
    if (this.projections.handles(event)) return this.projections.handle(event);
    throw new PermanentMessageError('Messaggio non previsto per Ticket');
  }
}
