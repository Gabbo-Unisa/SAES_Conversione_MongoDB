import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@eventflow/ui/brand.css';
import './styles.css';
import './theme.css';
import { RegisterServiceWorker } from './register-service-worker';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_ORIGIN ?? 'http://127.0.0.1:18000'),
  title: 'SAES-OPS — eventi e biglietti',
  description: 'Trova gli eventi e tieni i tuoi biglietti in un solo posto.',
  // App Cliente installabile sul telefono (PWA): su iPhone servono queste due righe.
  appleWebApp: { capable: true, title: 'SAES-OPS', statusBarStyle: 'default' },
  icons: { apple: '/icons/app-180.png' },
};

export const viewport: Viewport = { themeColor: '#251a37' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it">
      <body>
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
