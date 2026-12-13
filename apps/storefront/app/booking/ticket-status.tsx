import type { Schemas } from '@eventflow/api-client';
import { formatEventDateTime } from '../format';

/** UC-ACQ-05: stato del biglietto; se è stato usato, data e ora dell'ingresso. */
export function TicketStatus({
  ticket,
  timeZone,
}: {
  ticket: Pick<Schemas['OrderTicket'], 'usedAt'>;
  timeZone: string | undefined;
}) {
  return (
    <p className={`buyer-ticket-status${ticket.usedAt ? ' used' : ''}`}>
      {ticket.usedAt ? (
        <>
          Utilizzato:{' '}
          <time dateTime={ticket.usedAt}>
            {timeZone
              ? formatEventDateTime(ticket.usedAt, timeZone)
              : new Date(ticket.usedAt).toLocaleString('it')}
          </time>
        </>
      ) : (
        'Emesso'
      )}
    </p>
  );
}
