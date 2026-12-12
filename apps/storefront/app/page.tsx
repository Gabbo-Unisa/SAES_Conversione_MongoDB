import type { Metadata } from 'next';
import { ApiRequestError, type Schemas } from '@eventflow/api-client';
import { EventList } from './event-list';
import { searchEvents, SearchInputError, type Search } from './search-api';
import { SearchBox } from './search-box';
import { SiteHeader } from './site-header';
import { FeaturedEvents } from './featured-events';
import './catalog.css';

const FEATURED_EVENT_LIMIT = 4;

export const dynamic = 'force-dynamic';
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Search>;
}): Promise<Metadata> {
  const search = await searchParams;
  return {
    title: 'SAES-OPS — eventi e biglietti',
    alternates: { canonical: '/' },
    robots: Object.values(search).some(Boolean)
      ? { index: false, follow: true }
      : { index: true, follow: true },
  };
}

export default async function Home({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  let result: Schemas['SearchPage'] | undefined;
  let error = '';
  try {
    result = await searchEvents(search);
  } catch (cause) {
    error =
      cause instanceof SearchInputError ||
      (cause instanceof ApiRequestError && !cause.problem.retryable)
        ? cause.message
        : 'Il catalogo non è disponibile al momento. Prova a ricaricare la pagina.';
  }
  const facets = result?.facets;
  const value = (key: string) => (typeof search[key] === 'string' ? search[key] : '');
  const featured = Object.values(search).some(Boolean)
    ? []
    : (result?.events.slice(0, FEATURED_EVENT_LIMIT) ?? []);
  return (
    <main className="storefront-page catalog-page">
      <SiteHeader />
      <section className="catalog-hero" aria-labelledby="headline">
        <div className="catalog-hero-copy">
          <h1 id="headline">Eventi in programma</h1>
          {featured.length > 0 && (
            <a className="site-action" href="#catalog-filters">
              Vai alla ricerca <span aria-hidden="true">↓</span>
            </a>
          )}
        </div>
        {featured.length > 0 && <FeaturedEvents events={featured} />}
      </section>
      <section className="catalog-filter-panel" aria-labelledby="catalog-filters">
        <h2 id="catalog-filters" tabIndex={-1}>
          Cerca eventi
        </h2>
        <form
          action="/"
          method="get"
          className="catalog-filters enhanced-filters"
          aria-label="Filtri degli eventi"
        >
          <SearchBox initialValue={value('q')} key={value('q')} />
          <label>
            Città
            <input
              name="city"
              maxLength={100}
              defaultValue={value('city')}
              placeholder="Tutte le città"
              list="search-cities"
            />
            {facets && (
              <datalist id="search-cities">
                {facets.cities.map((city) => (
                  <option key={city.value} value={city.value}>
                    {city.count} eventi
                  </option>
                ))}
              </datalist>
            )}
          </label>
          <FacetSelect
            label="Categoria"
            name="categoryId"
            all="Tutte le categorie"
            value={value('categoryId')}
            options={facets?.categories}
          />
          <FacetSelect
            label="Organizzatore"
            name="organizerId"
            all="Tutti gli organizzatori"
            value={value('organizerId')}
            options={facets?.organizers}
          />
          <label>
            Dal giorno
            <input name="from" type="date" defaultValue={value('from')} />
          </label>
          <label>
            Al giorno
            <input name="to" type="date" defaultValue={value('to')} />
          </label>
          <label>
            Prezzo da, €
            <input
              name="minPrice"
              type="number"
              min="0"
              max="1000000"
              step="0.01"
              defaultValue={value('minPrice')}
              placeholder="Qualsiasi"
            />
          </label>
          <label>
            Prezzo fino a, €
            <input
              name="maxPrice"
              type="number"
              min="0"
              max="1000000"
              step="0.01"
              defaultValue={value('maxPrice')}
              placeholder="Qualsiasi"
            />
          </label>
          <label>
            Ordina per
            <select name="sort" defaultValue={value('sort') || (value('q') ? 'relevance' : 'date')}>
              <option value="relevance">Pertinenza</option>
              <option value="date">Data</option>
              <option value="price_asc">Prezzo crescente</option>
              <option value="price_desc">Prezzo decrescente</option>
            </select>
          </label>
          <button type="submit" className="site-action">
            Cerca
          </button>
        </form>
        <p className="filter-hint">Le date sono nell’ora locale dell’evento.</p>
      </section>
      <div className="catalog-results">
        {error && (
          <div role="alert" className="empty">
            {error} <a href="/">Azzera i filtri</a>
          </div>
        )}
        {result && <EventList result={result} search={search} />}
      </div>
      <footer className="site-footer">SAES-OPS</footer>
    </main>
  );
}

/** Un filtro a scelta, con quanti eventi ci sono per ogni voce. */
function FacetSelect({
  label,
  name,
  all,
  value,
  options = [],
}: {
  label: string;
  name: string;
  all: string;
  value: string;
  options: Schemas['SearchPage']['facets']['categories'] | undefined;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value} key={value}>
        <option value="">{all}</option>
        {/* La voce scelta può non avere più eventi con gli altri filtri: resta selezionata. */}
        {value && !options.some(({ id }) => id === value) && (
          <option value={value}>Scelta attuale (0)</option>
        )}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name} ({option.count})
          </option>
        ))}
      </select>
    </label>
  );
}
