import Link from 'next/link';
import type { Schemas } from '@eventflow/api-client';
import { pageLink } from './catalog-api';
import { EventCard } from './event-card';
import type { Search } from './search-api';

export function EventList({ result, search }: { result: Schemas['SearchPage']; search: Search }) {
  return (
    <div id="catalog">
      <div className="results-heading">
        <h2>Prossimi eventi</h2>
        <p>Trovati: {result.total}</p>
      </div>
      {result.events.length === 0 ? (
        <div className="empty">
          <h2>{result.total ? 'Nessun evento in questa pagina' : 'Nessun evento trovato'}</h2>
          <p>Prova a cambiare i filtri o torna più tardi.</p>
          <Link href="/">Azzera i filtri</Link>
        </div>
      ) : (
        <div className="public-event-grid">
          {result.events.map((event) => (
            <EventCard event={event} key={event.id} />
          ))}
        </div>
      )}
      {result.pages > 1 && (
        <nav className="pagination" aria-label="Pagine del catalogo">
          {result.page > 1 && <Link href={pageLink(search, result.page - 1)}>← Precedente</Link>}
          <span aria-current="page">
            Pagina {result.page} di {result.pages}
          </span>
          {result.page < result.pages && (
            <Link href={pageLink(search, result.page + 1)}>Successiva →</Link>
          )}
        </nav>
      )}
    </div>
  );
}
