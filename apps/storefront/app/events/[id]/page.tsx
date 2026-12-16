import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteHeader } from '../../site-header';
import { getEvent } from '../../catalog-api';
import { formatEventDateTime, formatPrice, venueAddress } from '../../format';
import { SalePanel } from '../../sale-panel';
import { EventReviews } from '../../booking/event-reviews';
import './event-page.css';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = await getEvent((await params).id);
  return {
    title: `${event.title} — SAES-OPS`,
    description: event.description.slice(0, 160),
    alternates: { canonical: `/events/${event.id}` },
    openGraph: {
      title: event.title,
      description: event.description.slice(0, 160),
      type: 'website',
      ...(event.coverId ? { images: [`/api/v1/covers/${event.coverId}`] } : {}),
    },
  };
}
export default async function EventPage({ params }: Props) {
  const event = await getEvent((await params).id);
  const ended = event.state === 'CONCLUSO';
  const origin = process.env.PUBLIC_ORIGIN ?? 'http://127.0.0.1:18000';
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: event.description,
    startDate: event.startsAt,
    endDate: event.endsAt,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    location: {
      '@type': 'Place',
      name: event.venueName,
      address: {
        '@type': 'PostalAddress',
        addressLocality: event.city,
        streetAddress: event.address,
      },
    },
    organizer: { '@type': 'Organization', name: event.organizer.name },
    ...(event.coverId ? { image: new URL(`/api/v1/covers/${event.coverId}`, origin).href } : {}),
    url: new URL(`/events/${event.id}`, origin).href,
  };
  return (
    <main className="storefront-page event-page">
      <SiteHeader returnTo={`/events/${event.id}`} />
      <div className="page-breadcrumb">
        <Link href="/" className="back-link">
          ← Tutti gli eventi
        </Link>
      </div>
      <section className="event-hero" aria-labelledby="event-title">
        <div className="event-hero-copy">
          <p className="event-hero-location">
            {event.city} · {event.category.name}
            {event.state === 'IN_CORSO' && ' · In corso'}
          </p>
          <h1 id="event-title">{event.title}</h1>
          <dl className="event-info">
            <div>
              <dt>Data e ora</dt>
              <dd>
                <time dateTime={event.startsAt}>
                  {formatEventDateTime(event.startsAt, event.timeZone)}
                </time>
              </dd>
            </div>
            <div>
              <dt>Fine</dt>
              <dd>
                <time dateTime={event.endsAt}>
                  {formatEventDateTime(event.endsAt, event.timeZone)}
                </time>
              </dd>
            </div>
            <div>
              <dt>Luogo</dt>
              <dd>{venueAddress(event)}</dd>
            </div>
            <div>
              <dt>Organizzatore</dt>
              <dd>
                <Link href={`/organizers/${event.organizer.id}`}>{event.organizer.name}</Link>
              </dd>
            </div>
          </dl>
          {!ended && (
            <div className="event-hero-actions">
              <a className="site-action" href="#tickets">
                Vai ai biglietti <span aria-hidden="true">↓</span>
              </a>
              <p>
                da <strong>{formatPrice(event.minPriceMinor)}</strong>
              </p>
            </div>
          )}
        </div>
        {event.coverId && (
          <div className="event-hero-art">
            <img
              className="detail-cover"
              src={`/api/v1/covers/${event.coverId}`}
              alt={`Locandina: ${event.title}`}
              width={1000}
              height={700}
              fetchPriority="high"
            />
          </div>
        )}
      </section>
      <div className="event-content">
        <section className="event-ticket-panel" aria-labelledby="tickets">
          <h2 id="tickets" tabIndex={-1}>
            Biglietti e posti
          </h2>
          {ended ? (
            <p role="status">L’evento è concluso: i biglietti non sono più in vendita.</p>
          ) : (
            <>
              <p className="muted">
                In vendita da {formatEventDateTime(event.salesStartsAt, event.timeZone)} a{' '}
                {formatEventDateTime(event.salesEndsAt, event.timeZone)}
              </p>
              <SalePanel
                id={event.id}
                seen={{
                  startsAt: event.startsAt,
                  timeZone: event.timeZone,
                  venueName: event.venueName,
                  city: event.city,
                  address: event.address,
                }}
              />
            </>
          )}
        </section>
        <section className="event-about-panel" aria-labelledby="about-event">
          <h2 id="about-event">Informazioni sull’evento</h2>
          <p className="event-description">{event.description}</p>
          <p className="muted">Fuso orario: {event.timeZone}</p>
        </section>
        <section className="event-reviews-panel" aria-labelledby="reviews">
          <h2 id="reviews" tabIndex={-1}>
            Valutazioni e recensioni
          </h2>
          <EventReviews id={event.id} />
        </section>
      </div>
      <footer className="site-footer">SAES-OPS</footer>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }}
      />
    </main>
  );
}
