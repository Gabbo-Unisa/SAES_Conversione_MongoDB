import Link from 'next/link';
import type { Schemas } from '@eventflow/api-client';
import { formatEventDateTime, formatPlace, formatPrice } from './format';

export function EventCard({ event }: { event: Schemas['PublicEvent'] }) {
  return (
    <article className="public-event-card" aria-label={event.title}>
      <Link href={'/events/' + event.id} className="event-link">
        <div className="event-card-art">
          {event.coverId && (
            <img
              src={'/api/v1/covers/' + event.coverId}
              alt={'Locandina: ' + event.title}
              loading="lazy"
              width={640}
              height={400}
            />
          )}
        </div>
        <div className="card-content">
          <p className="event-city">
            {event.category.name}
            {event.state === 'IN_CORSO' && ' · In corso'}
          </p>
          <h3>{event.title}</h3>
          <time dateTime={event.startsAt}>
            {formatEventDateTime(event.startsAt, event.timeZone)}
          </time>
          <p className="event-place">{formatPlace(event)}</p>
          <p className="event-price">da {formatPrice(event.minPriceMinor)}</p>
        </div>
      </Link>
    </article>
  );
}
