import Link from 'next/link';
import { SiteHeader } from './site-header';

export default function NotFound() {
  return (
    <main className="storefront-page">
      <SiteHeader />
      <section className="site-message">
        <h1>Pagina non trovata</h1>
        <Link className="site-action" href="/">
          Torna al catalogo
        </Link>
      </section>
    </main>
  );
}
