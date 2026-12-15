import { resolve } from 'node:path';
import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** L'indirizzo pulito /organizer/staff apre staff.html (l'«App Staff»), anche dietro il gateway. */
function staffEntry(): Plugin {
  const rewrite: Connect.NextHandleFunction = (request, _response, next) => {
    const [path, query] = (request.url ?? '').split('?');
    if (path === '/organizer/staff' || path === '/organizer/staff/')
      request.url = `/organizer/staff.html${query ? `?${query}` : ''}`;
    next();
  };
  return {
    name: 'saes-staff-entry',
    configureServer: (server) => void server.middlewares.use(rewrite),
    configurePreviewServer: (server) => void server.middlewares.use(rewrite),
  };
}

export default defineConfig({
  base: '/organizer/',
  plugins: [react(), staffEntry()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        staff: resolve(import.meta.dirname, 'staff.html'),
      },
    },
  },
  // Dietro il gateway arrivano richieste con il nome del server: vite preview le accetta tutte.
  preview: { allowedHosts: true },
});
