import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { readableTextColor } from '@eventflow/event-contracts';
import { SiteHeader } from '../../site-header';
import { getOrganizerPage } from '../../catalog-api';
import { EventCard } from '../../event-card';
import { searchEvents } from '../../search-api';
import './organizer-page.css';

export const dynamic = 'force-dynamic';
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await getOrganizerPage((await params).id);
  return {
    title: `${page.name} — SAES-OPS`,
    ...(page.description ? { description: page.description.slice(0, 160) } : {}),
    alternates: { canonical: `/organizers/${page.organizerId}` },
  };
}

/** La pagina pubblica dell'organizzatore: aspetto scelto da lui ed eventi Pubblicati e In corso. */
export default async function OrganizerPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { page: rawPage } = await searchParams;
  const page = await getOrganizerPage(id);
  const current = typeof rawPage === 'string' && /^\d{1,3}$/.test(rawPage) ? Number(rawPage) : 1;
  const events = await searchEvents({ organizerId: page.organizerId, page: String(current) });
  const style = {
    '--org-primary': page.primaryColor,
    '--org-primary-text': readableTextColor(page.primaryColor),
    '--org-accent': page.accentColor,
    '--org-accent-text': readableTextColor(page.accentColor),
  } as CSSProperties;
  const link = (target: number) => `/organizers/${page.organizerId}?page=${target}`;
  return (
    <main className="storefront-page organizer-public" style={style}>
      <SiteHeader returnTo={`/organizers/${page.organizerId}`} />
      <div className="page-breadcrumb">
        <Link href="/" className="back-link">
          ← Tutti gli eventi
        </Link>
      </div>
      <header className="organizer-hero">
        {page.headerId && (
          <img
            className="organizer-header-image"
            src={`/api/v1/organizer-images/${page.headerId}`}
            alt=""
            width={1200}
            height={300}
          />
        )}
        <div className="organizer-title">
          {page.logoId && (
            <img
              className="organizer-logo"
              src={`/api/v1/organizer-images/${page.logoId}`}
              alt={`Logo di ${page.name}`}
            />
          )}
          <h1>{page.name}</h1>
        </div>
      </header>
      <section className="organizer-about" aria-label={`Informazioni su ${page.name}`}>
        {page.description && <p className="organizer-description">{page.description}</p>}
        {(page.contactEmail || page.contactPhone || page.website) && (
          <ul className="organizer-contacts">
            {page.contactEmail && (
              <li>
                <a href={`mailto:${page.contactEmail}`}>{page.contactEmail}</a>
              </li>
            )}
            {page.contactPhone && (
              <li>
                <a href={`tel:${page.contactPhone.replace(/[^0-9+]/g, '')}`}>{page.contactPhone}</a>
              </li>
            )}
            {page.website && (
              <li>
                <a href={page.website} rel="noopener noreferrer nofollow">
                  {page.website}
                </a>
              </li>
            )}
          </ul>
        )}
      </section>
      <section aria-labelledby="organizer-events">
        <h2 id="organizer-events" className="organizer-events-title">
          Eventi in programma
        </h2>
        {events.events.length === 0 ? (
          <p role="status">Al momento non ci sono eventi in vendita o in corso.</p>
        ) : (
          <div className="public-event-grid">
            {events.events.map((event) => (
              <EventCard event={event} key={event.id} />
            ))}
          </div>
        )}
        {events.pages > 1 && (
          <nav className="pagination" aria-label="Pagine degli eventi">
            {events.page > 1 && <Link href={link(events.page - 1)}>← Precedente</Link>}
            <span aria-current="page">
              Pagina {events.page} di {events.pages}
            </span>
            {events.page < events.pages && <Link href={link(events.page + 1)}>Successiva →</Link>}
          </nav>
        )}
      </section>
    </main>
  );
}
