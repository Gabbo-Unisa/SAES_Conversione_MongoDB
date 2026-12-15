import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { StaffApp } from './staff-app';
import { queryClient } from './api';
import '@eventflow/ui/brand.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing');
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <StaffApp />
    </QueryClientProvider>
  </StrictMode>,
);

// Installabile sul telefono (PWA). Il browser lo permette solo con HTTPS o su localhost.
if ('serviceWorker' in navigator && window.isSecureContext)
  navigator.serviceWorker.register('/organizer/sw.js', { scope: '/organizer/staff' }).catch(() => {
    // Senza service worker la pagina funziona uguale: si perde solo l'installazione.
  });
