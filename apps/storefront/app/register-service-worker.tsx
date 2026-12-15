'use client';
import { useEffect } from 'react';

/** Registra il service worker dell'App Cliente. Il browser lo permette solo con HTTPS o su localhost. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Senza service worker il sito funziona uguale: si perde solo l'installazione.
    });
  }, []);
  return null;
}
