// Service worker minimo dell'App Staff. Serve a due cose: far installare il sito sul telefono e
// dire «sei offline» al posto della pagina di errore del browser. Non salva né pagine né dati:
// i biglietti passano sempre dalla rete e non restano in memoria sul dispositivo.
const CACHE = 'saes-ops-staff-offline-v1';
const OFFLINE_URL = '/organizer/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(OFFLINE_URL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  // Solo l'apertura delle pagine: le richieste dei dati non si toccano.
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()),
  );
});
