'use client';
import { SiteHeader } from './site-header';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="storefront-page">
      <SiteHeader />
      <section className="site-message">
        <h1>Impossibile caricare la pagina</h1>
        <p>Riprova tra qualche secondo.</p>
        <div className="site-message-actions">
          <button className="site-action" type="button" onClick={reset}>
            Riprova
          </button>
          <a className="back-link" href="/">
            Torna al catalogo
          </a>
        </div>
      </section>
    </main>
  );
}
