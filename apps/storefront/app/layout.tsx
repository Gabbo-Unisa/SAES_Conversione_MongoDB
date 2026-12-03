import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@eventflow/ui/brand.css';
import './styles.css';
import './theme.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_ORIGIN ?? 'http://127.0.0.1:18000'),
  title: 'SAES-OPS — eventi e biglietti',
  description: 'Trova gli eventi e tieni i tuoi biglietti in un solo posto.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
