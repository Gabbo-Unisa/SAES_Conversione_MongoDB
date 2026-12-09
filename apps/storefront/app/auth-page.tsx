import type { ReactNode } from 'react';
import Link from 'next/link';
import './auth-page.css';

/** Cornice comune delle pagine di accesso e registrazione. */
export function AuthPage({ children }: { children: ReactNode }) {
  return (
    <main className="storefront-page">
      <header className="site-header">
        <Link href="/" className="site-brand">
          <span className="ef-brand-mark" aria-hidden="true" />
          SAES-OPS
        </Link>
      </header>
      <div className="auth-page-content">{children}</div>
      <footer className="site-footer">SAES-OPS</footer>
    </main>
  );
}
