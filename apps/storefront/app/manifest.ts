import type { MetadataRoute } from 'next';

/**
 * «App Cliente»: il sito dei clienti installabile sul telefono (PWA), cioè con la sua icona e a
 * schermo intero, senza app native. Il browser la offre solo con HTTPS (o su localhost).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SAES-OPS — eventi e biglietti',
    short_name: 'SAES-OPS',
    description: 'Trova gli eventi, prenota e tieni i tuoi biglietti sul telefono.',
    lang: 'it',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#251a37',
    theme_color: '#251a37',
    icons: [
      { src: '/icons/app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
