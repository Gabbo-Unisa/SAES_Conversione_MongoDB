# Fonti del codice

Da dove viene ogni parte del codice e cosa abbiamo cambiato. All'esame il codice va spiegato:
questo file dice cosa è nostro e cosa è adattato da progetti open source.

## Base: EventFlow

- Progetto: **EventFlow** di galtsevEgor — https://github.com/galtsevEgor/EventFlow
- Versione copiata: commit `04d1f7f` del 12/11/2026.
- Commit di copia nella nostra repo: `e886b8e` ("copia lo scheletro da EventFlow"). È una copia
  fedele: confrontando quel commit con l'ultimo si vede esattamente cosa abbiamo cambiato.

| Cartella | Da EventFlow | Note |
|---|---|---|
| `apps/bff` | `apps/bff` | API Gateway dell'architettura (BFF: backend for frontend) |
| `apps/storefront` | `apps/storefront` | Sito dei clienti, Next.js |
| `apps/organizer` | `apps/organizer` | Area organizzatori e staff, React + Vite |
| `services/catalog` | `services/catalog` | Diventerà event-service (più identity e analytics) |
| `services/booking` | `services/booking` | Diventerà reservation-service (più order-service) |
| `services/payments` | `services/payments` | Diventerà payment-service |
| `services/tickets` | `services/tickets` | Diventerà ticket-service (più notification) |
| `packages/*` | `packages/*` | Librerie comuni (runtime dei servizi, messaggi, interfaccia) |
| `infra/compose`, `infra/keycloak` | stesse cartelle | Infrastruttura per lo sviluppo e realm di Keycloak |
| `scripts/*` | `scripts/*` | Sviluppo locale, migrazioni, seed di Keycloak, gateway |
| `tests/*` | `tests/*` | Test di integrazione (richiedono tutti i servizi avviati) |

## Parti tolte (Fase 0)

Una funzione per commit, sistemando ogni volta i riferimenti rimasti:

| Commit | Cosa abbiamo tolto | Perché |
|---|---|---|
| `6905e5b` | regole del `.gitignore` su `docs/` e `*.md`, `repository-policy.mjs` | nascondevano la nostra documentazione |
| `25d05f4` | GitHub Actions, osservabilità, test di carico, Helm, Storybook, script di rilascio | useremo Jenkins e manifest scritti da noi |
| `fccf7cd` | `services/analytics` con ClickHouse | registrava clic e visite, non i dati di vendita |
| `479ddb9` | lista d'attesa con Temporal | non richiesta dalla traccia |
| `abcbf11` | raccomandazioni (servizio Python con pgvector) | non richieste dalla traccia |
| `d61b8a1` | `services/search` con OpenSearch | resta la ricerca su PostgreSQL di catalog |
| `9ae5e4e` | check-in offline e app `gate/` | esclusi dalla traccia |
| `1228d80` | modifica collaborativa delle bozze (Yjs, WebSocket) | non richiesta dalla traccia |

Ancora da togliere: console "operatore" (`ops`) e rimborsi (esclusi dalla traccia).

## Modifiche nostre ai file di EventFlow

### Deploy con Docker Compose (sito multiutente)

| File | Origine | Cosa fa |
|---|---|---|
| `Dockerfile` | da `infra/release/Dockerfile` di EventFlow, semplificato | un'immagine con tutto il codice compilato |
| `compose.yaml` | nuovo; immagini e impostazioni da `infra/compose/compose.yaml` | 16 container (14 restano accesi), solo il gateway è esposto; più `test-concorrenza`, che si lancia a mano |
| `scripts/deploy/secrets.mjs` | nuovo | genera password e chiavi e scrive la configurazione |
| `scripts/deploy/gateway.mjs` | nuovo, usa `scripts/gateway.mjs` di EventFlow | punto d'ingresso del sito |
| `packages/service-runtime/src/identity-routing.ts` | nuovo | dentro i container manda le chiamate a Keycloak sulla rete interna |
| `scripts/gateway.mjs` | EventFlow, modificato | rotte `/auth` (Keycloak) e `/mail` (Mailpit); rimanda a `SITE_URL` le pagine aperte da un altro indirizzo |
| `scripts/keycloak-seed.mjs` | EventFlow, modificato | funziona anche con Keycloak sotto `/auth`, dentro compose |
| `apps/bff/src/auth/config.ts`, `packages/service-runtime/src/identity.ts` | EventFlow, modificati | HTTP permesso fuori da localhost solo con `ALLOW_INSECURE_HTTP=true` |
| `apps/organizer/vite.config.ts` | EventFlow, modificato | il server di anteprima accetta qualsiasi nome host |

Istruzioni: `docs/DEPLOY.md`. Cosa funziona e cosa manca rispetto alla traccia: `docs/STATO.md`.

### Regole della traccia

- **Registrazione senza verifica dell'email** (UC-ACC-01): tolti tutti i controlli
  `emailVerified` / `EMAIL_UNVERIFIED` nei servizi, nel BFF e nel sito; in Keycloak
  `verifyEmail: false`, password di almeno 8 caratteri.
- **Niente reset delle credenziali** (esclusione della traccia): `resetPasswordAllowed: false`.
- **Massimo 4 biglietti per prenotazione:** `MAX_SEATS_PER_ORDER` da 6 a 4 in
  `packages/event-contracts/src/purchase.ts` e nei file OpenAPI di booking e del BFF. Il sito dei
  clienti usa la stessa costante (`seat-picker.tsx`, `sale-seats.tsx`): prima il limite era
  scritto a mano. Per questo `packages/event-contracts/src/browser.ts` la esporta anche al browser.
- Già come chiede la traccia in EventFlow: prenotazione di 10 minuti (anche come vincolo `CHECK`
  nel database), una sola prenotazione attiva per cliente ed evento, richiesta ripetuta senza
  doppioni (chiave di idempotenza), riserva dei posti in un'unica transazione.

### Mappa a settori (UC-EVT-05, UC-ACQ-02)

Scritta da noi sopra l'editor della sala di EventFlow, che aveva una sola griglia da al massimo
1.000 posti.

- `packages/event-contracts/src/seat-map.ts`: settori nella mappa (`sectors`), codice del posto
  con il settore (`A-r3-s12`), riquadro di ogni settore ricavato dai suoi posti, controllo delle
  sovrapposizioni con una griglia di celle (veloce anche con 20.000 posti). Limiti: 20.000 posti
  per sala, 40 settori, 50 file da 50 posti per settore. Le sale senza settori restano a 1.000.
- `packages/seat-map`: funzioni per creare, aggiungere, rifare, rinominare ed eliminare i settori
  (`geometry.ts`); vista generale con un riquadro per settore e vista del singolo settore
  (`draw.ts`, `renderer.ts`, `interactions.ts`, `view.tsx`, `presentation.ts`).
- Organizzatore: `apps/organizer/src/venue/sectors.tsx` (nuovo), `editor.tsx`, `model.ts`,
  `features.tsx`, `seat-grid.tsx` (pulsante "Passa alla mappa a settori"),
  `event-configuration.tsx` (un evento nuovo parte con il settore A).
- Cliente: `apps/storefront/app/booking/sale-seats.tsx` (prima il settore, poi il posto),
  `order-details.tsx`, `tickets-panel.tsx` (nome del settore accanto a fila e posto).
- Servizi: catalog (`events/configuration.ts`, `publication/publication.service.ts`), booking
  (colonna `sectorName` nei posti e nelle righe d'ordine, migrazione `202612040001_venue_sectors`),
  tickets (colonna `sectorName`, migrazione `202612040001_ticket_sector`), file OpenAPI.
- `packages/service-runtime/src/bootstrap.ts`: corpo JSON fino a 8 MB (variabile
  `EVENTFLOW_JSON_BODY_LIMIT`), perché una mappa da 20.000 posti supera il limite di Express
  (100 KB).
- `packages/messaging/src/broker.ts`: messaggi RabbitMQ fino a 8 MB (erano 1 MB). La richiesta di
  messa in vendita di una sala da 20.000 posti pesa circa 4 MB e veniva scartata.
- Migrazione `202612040001_public_capacity` del catalogo: il vincolo `CHECK` sulla capienza degli
  eventi pubblici passa da 1.000 a 20.000 posti.

### Lingua e nome

- Testi dell'interfaccia e messaggi d'errore tradotti dal russo all'italiano: sito dei clienti,
  area organizzatori, BFF, servizi, librerie comuni, pagine di Keycloak (`defaultLocale: 'it'`).
- Formato di date e prezzi in italiano (`DISPLAY_LOCALE = 'it'`). Fuso orario predefinito degli
  eventi: `Europe/Rome` (era `Europe/Chisinau`).
- Test unitari: messaggi attesi, formati e dati di esempio in italiano. I test end-to-end
  (`tests/e2e`) sono ancora da tradurre.
- Nome visibile "SAES-OPS" al posto di "EventFlow". I nomi tecnici (`@eventflow/...`, realm
  `eventflow`) cambiano più avanti, nel passo dei nomi nuovi.
