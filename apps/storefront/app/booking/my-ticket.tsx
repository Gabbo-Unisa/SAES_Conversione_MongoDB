import type { Schemas } from '@eventflow/api-client';
import { seatLabel } from '@eventflow/event-contracts';
import { EventFacts } from './event-facts';
import { TicketStatus } from './ticket-status';

/** Una riga di «I miei biglietti»: il QR e il codice si vedono solo aprendo il biglietto. */
export function MyTicket({
  ticket,
  event,
  eventFailed = false,
  concluded = false,
}: {
  ticket: Schemas['MyTicket'];
  event: (Schemas['EventFacts'] & { title: string }) | undefined;
  eventFailed?: boolean;
  /** L'evento è Concluso: se il biglietto è stato usato, il cliente può recensirlo (UC-CAT-02). */
  concluded?: boolean;
}) {
  const seat = seatLabel(ticket);
  const title = event?.title ?? (eventFailed ? 'Dati dell’evento non disponibili' : 'Carico…');
  return (
    <li className="buyer-ticket my-ticket">
      <h2>{title}</h2>
      <EventFacts event={event} />
      <p>
        {seat} · {ticket.categoryName}
      </p>
      <TicketStatus ticket={ticket} timeZone={event?.timeZone} />
      <a
        className="ef-button ef-button--secondary ticket-print-link"
        href={`/orders/${ticket.orderId}/tickets/${ticket.id}`}
        aria-label={`Apri il biglietto: ${event ? `${event.title}, ` : ''}${seat}`}
      >
        Apri il biglietto
      </a>
      {ticket.usedAt && concluded && (
        <a className="ef-button ef-button--secondary" href={`/events/${ticket.eventId}#reviews`}>
          Recensisci l’evento
        </a>
      )}
    </li>
  );
}
