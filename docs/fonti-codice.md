# Fonti del codice: da dove prendere ogni microservizio

Ogni funzione elencata qui è stata verificata leggendo il codice dei repository (fine novembre - inizio dicembre 2026).

## Base principale: EventFlow di galtsevEgor

https://github.com/galtsevEgor/EventFlow — analizzato al commit `04d1f7f` (12/11/2026).

Com'è fatto:
- Monorepo pnpm (`apps/*`, `services/*`, `packages/*`) con Turborepo, ESLint (typescript-eslint) e Prettier.
- Microservizi NestJS in `services/`, ognuno con il suo database PostgreSQL e Prisma (`prisma/schema.prisma`).
- RabbitMQ con exchange di tipo topic, durable (`packages/messaging/src/broker.ts`). Outbox e inbox in ogni servizio.
- Login con Keycloak (`infra/keycloak/config.mjs`, seed con `scripts/keycloak-seed.mjs`).
- Kubernetes con un chart Helm in `infra/kubernetes/eventflow` (Chart.yaml, templates, values).
- Infrastruttura locale con Docker Compose in `infra/compose/compose.yaml` (PostgreSQL, RabbitMQ, Keycloak, Mailpit, ClickHouse, SeaweedFS).
- Test: unitari con `node --test` in ogni servizio, di integrazione in `tests/`, end-to-end con Playwright.
- Librerie comuni in `packages/`: `messaging` (RabbitMQ), `service-runtime` (verifica token, errori, email), `event-contracts` (formati dei messaggi e costanti), `telemetry`, `seat-map`, `api-client`, `ui`, `collaboration`.

Attenzione:
- Nessun README né documentazione.
- Testi dell'interfaccia e messaggi d'errore in russo: vanno tradotti in italiano.
- La CI è su GitHub Actions (`.github/`): per noi va riscritta in un Jenkinsfile.

### Da togliere

- `services/recommendations` (è in Python e la relazione non lo chiede).
- `services/waitlist` e tutto ciò che riguarda la lista d'attesa.
- Check-in offline: `services/tickets/src/offline-*.ts` e i modelli `OfflineSession` e campi offline in `CheckIn`.
- Rimborsi: `services/tickets/src/refunds.ts`, modello `RefundGate`, `apps/organizer/src/order-refunds.tsx`, modelli `OrderRefund` e `RefundRequest` in booking.
- Modifica collaborativa: `packages/collaboration`, `services/catalog/src/collaboration`.
- Da valutare se servono: `infra/observability`, test di carico in `tests/load`, `spikes/`, ClickHouse (si può sostituire con PostgreSQL), SeaweedFS (archivio delle immagini di copertina).

## Mappa: nostro microservizio → codice da prendere

| Nostro servizio | Da EventFlow | Da altri progetti | Cosa resta da scrivere |
|---|---|---|---|
| api-gateway | `apps/bff` (NestJS: rotte per dominio, verifica del token, Swagger) | — | ruolo amministratore; rotte per i nuovi servizi |
| identity-service | Keycloak (`infra/keycloak`) per registrazione, login, cambio password obbligatorio, blocco dopo troppi tentativi, accesso con Google. Organizzazioni con ruoli OWNER/MANAGER/STAFF e inviti: `services/catalog/src/organizations` (da spostare qui) | alternativa tutta in codice: nestjs/example-multi-tenant-saas; inviti dello staff con link monouso: Delivery Plus `services/auth-service` | l'admin registra l'organizzatore e il suo gestore con password temporanea (UC-ADM-01); account dello staff creati dall'organizzatore, con codice identificativo immutabile, disattivabili e riattivabili (UC-STF-01); messaggi `organizzatore.*` e `addetto.*` |
| event-service | `services/catalog`: `events/` (bozze e configurazione), `publication/`, `covers/` (immagine di copertina), `public-catalog/` (catalogo pubblico), `search/`; più `services/search` | categorie gestite dall'admin: BetterBasket `apps/product-service/src/categories` | categorie di evento dell'admin (UC-ADM-02); passaggi automatici In corso e Concluso; ricerca admin su tutti gli organizzatori (UC-ADM-04); mappa dei posti (Could: `packages/seat-map`, `apps/organizer/src/venue`) |
| reservation-service | `services/booking`: `orders/reserve.ts`, `orders/release.ts`, `orders/sweeper.ts` (fa scadere le prenotazioni), `availability.ts`. Nel database: `SeatInventory`, `BuyerSaleSlot` (una prenotazione attiva per cliente ed evento), `ReservationRequest` (richieste ripetute senza doppioni) | categorie a quantità: Eventa `services/event-service` (tipi di biglietto con capienza, riservati e venduti; prenotazioni con scadenza e job di scadenza) | EventFlow ragiona a posti: per le categorie senza posti numerati usare "posti virtuali" oppure la logica di Eventa; periodo di vendita per categoria (in EventFlow è per evento); limite a 4 (in EventFlow `MAX_SEATS_PER_ORDER = 6` in `packages/event-contracts/src/purchase.ts`); stato In pagamento con attesa massima di 2 minuti |
| order-service | `services/booking/src/orders` (`lifecycle.ts`, `statistics.ts`, `view.ts`) e `services/booking/src/payments` (`authorization.ts`, `confirm.ts`) | commissione: BetterBasket `apps/payment-service` (`PLATFORM_FEE_BPS` e registro contabile con voce "commission"); storico non modificabile: Delivery Plus `services/audit-service` (trigger che blocca UPDATE, DELETE e TRUNCATE) | dividere order da booking; campi lordo, aliquota, commissione e netto sull'ordine; storico delle aliquote (UC-ADM-03); vista ordini per organizzatore (UC-REP-01) |
| payment-service | `services/payments`: `providers/fake.ts` (pagamento simulato) e `providers/stripe.ts`, scelta con `PAYMENT_PROVIDER`; `inbox.ts` (esiti elaborati una sola volta); `ops/reconcile.ts` | — | quasi niente |
| ticket-service | `services/tickets`: `issue.ts`, `qr-credentials.ts`, `check-in.ts`, `check-in.controller.ts`, `controller.ts`, `deliver.ts`. Assegnazioni dello staff: modello `StaffAssignment` e `services/catalog/src/policy/policy.service.ts` (da spostare qui) | versione stampabile: Tadkira/boarding-pass-service `src/boarding/boarding.service.ts` (librerie `qrcode` e `pdfkit`) | copia locale di date e orari degli eventi per la finestra di 120 minuti; assegnazione dello staff (UC-STF-02) gestita qui; esempio completo in `docs/esempio-ticket-service.md` |
| notification-service | invio email dei biglietti: `services/tickets/src/deliver.ts` (SMTP, Mailpit in locale) | Delivery Plus `services/notification-service` | servizio separato; email di conferma su `ordine.completato`; avvisi di variazione su `evento.modificato`; resoconto all'organizzatore (`avvisi.esito`) |
| analytics-service | `services/analytics` (`ingest.ts`, `projection.ts`, `report.ts`; usa ClickHouse) e la pagina `apps/organizer/src/sales-statistics.tsx` | — | cruscotti dell'admin per organizzatore e commissioni (UC-REP-03, UC-REP-04); valutare PostgreSQL al posto di ClickHouse |
| review-service | — | nessun microservizio valido trovato | tutto (Could, servizio piccolo) |
| frontend | `apps/storefront` (Next.js: catalogo, evento, ordini, biglietti con QR, pagamento simulato); `apps/organizer` (React + Vite: eventi, team, inviti, statistiche, check-in con fotocamera per lo staff) | admin: BetterBasket `apps/admin-portal` è quasi vuoto | interfaccia web dell'amministratore; traduzione dal russo; versione mobile per cliente e staff (pagine responsive) |

## Altri progetti usati come fonte

- **Delivery Plus** — https://github.com/Delivery-Plus0/delivery-plus — 12 servizi NestJS dietro un API Gateway, Kafka, outbox, 231 commit, 138 file di test, documentazione ampia. Utile per: audit non modificabile (`services/audit-service`), inviti dello staff con link monouso (`services/auth-service`), notifiche (`services/notification-service`).
- **BetterBasket** — https://github.com/hasnaintypes/betterbasket-web — marketplace multi-tenant: 9 servizi NestJS e 3 frontend Next.js (cliente, venditore, admin), Kafka, 78 file di test. Utile per: commissione e registro contabile (`apps/payment-service`), categorie (`apps/product-service`).
- **nestjs/example-multi-tenant-saas** — https://github.com/nestjs/example-multi-tenant-saas — esempio ufficiale del team NestJS, con tutorial nella documentazione di NestJS: organizzazioni, ruoli, inviti, dati separati per tenant, audit. Alternativa a Keycloak se si vuole l'Identity tutta in codice.
- **Tadkira/boarding-pass-service** — https://github.com/Tadkira/boarding-pass-service — microservizio NestJS che ascolta RabbitMQ e genera un PDF con QR firmato.
- **Eventa** — https://github.com/Rahmannugar/Eventa — servizi NestJS (identity, event, commerce, api-gateway) e servizi in Go (da non usare: Go non è a oggetti). Utile per le categorie di biglietto a quantità (`services/event-service`).
- Alternative valutate in precedenza: distributed-event-ticketing-system (ZineddineBk09), EventFlow di MinaSamirSaad, sleepr (mguay22, chart Helm per Kubernetes).

## Materiale del professore

- Repository del corso: https://github.com/niccap/architectures (laboratori in Python/Flask con Docker, Kubernetes e RabbitMQ; documento di architettura "Adventure Builder" con i modelli delle viste, utile per l'Architecture Document).
- PDF di laboratori e slide: nel progetto claude.ai "SAES-OPS".
