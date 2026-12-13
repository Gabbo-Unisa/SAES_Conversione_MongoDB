import { formatMoney } from '@eventflow/ui/format';
import type { Schemas } from './api';
import { formatInZone } from './zone-time';

type Place = Pick<Schemas['SavedConfiguration'], 'venueName' | 'address' | 'city'>;

/** Il nome del luogo può coincidere con l'inizio dell'indirizzo: in quel caso non si ripete. */
export function placeText({ venueName, address, city }: Place) {
  const parts = address.startsWith(venueName) ? [address, city] : [venueName, address, city];
  return parts.join(', ');
}

type Facts = Place &
  Pick<
    Schemas['SavedConfiguration'],
    'startsAt' | 'endsAt' | 'salesStartsAt' | 'salesEndsAt' | 'timeZone' | 'currency'
  > & {
    organizerName?: string;
    categoryName: string;
    ticketCategories: Schemas['TicketCategory'][];
  };

/** I dati di un evento, con le date nel fuso orario del luogo. */
export function EventFacts({ event }: { event: Facts }) {
  const at = (instant: string) => formatInZone(instant, event.timeZone);
  return (
    <dl className="event-facts">
      {event.organizerName && (
        <>
          <dt>Organizzatore</dt>
          <dd>{event.organizerName}</dd>
        </>
      )}
      <dt>Categoria</dt>
      <dd>{event.categoryName}</dd>
      <dt>Luogo</dt>
      <dd>{placeText(event)}</dd>
      <dt>Inizio</dt>
      <dd>{at(event.startsAt)}</dd>
      <dt>Fine</dt>
      <dd>{at(event.endsAt)}</dd>
      <dt>Vendita</dt>
      <dd>
        da {at(event.salesStartsAt)} a {at(event.salesEndsAt)}
      </dd>
      <dt>Biglietti</dt>
      <dd>
        {event.ticketCategories.map((category) => (
          <div key={category.id}>
            {category.name}: {formatMoney(category.priceMinor, event.currency)} · posti{' '}
            {category.seats.toLocaleString('it-IT')}
            {category.description && <> · {category.description}</>}
            {category.salesStartsAt && <> · in vendita da {at(category.salesStartsAt)}</>}
            {category.salesEndsAt && <> · in vendita fino a {at(category.salesEndsAt)}</>}
          </div>
        ))}
      </dd>
    </dl>
  );
}
