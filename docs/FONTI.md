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
| `services/events` | `services/catalog` | Servizio Event (dal passo 4b) |
| `services/analytics` | `services/catalog/src/statistics` | Servizio Analytics (dal passo 6a). Non è l’`analytics` di EventFlow, tolto in Fase 0 |
| `services/reservations`, `services/orders` | `services/booking` | Servizi Reservation e Order (dal passo 4c: Booking diviso in due) |
| `services/payments` | `services/payments` | Servizio Payment (dal passo 4c su MongoDB, senza rimborsi) |
| `services/tickets` | `services/tickets` | Diventerà ticket-service (più notification) |
| `packages/*` | `packages/*` | Librerie comuni (runtime dei servizi, messaggi, interfaccia) |
| `infra/compose`, `infra/keycloak` | stesse cartelle | Infrastruttura per lo sviluppo e realm di Keycloak |
| `apps/gateway` | `scripts/gateway.mjs`, `scripts/gateway-limits.mjs` | Gateway del sito: pacchetto a sé dal passo 8a, per avere la sua immagine |
| `scripts/*` | `scripts/*` | Sviluppo locale, migrazioni, seed di Keycloak |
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

Tolti più avanti: la console "operatore" (`ops`) e gli inviti con il passo 4b, i rimborsi automatici
con il passo 4c.

## Modifiche nostre ai file di EventFlow

### Deploy con Docker Compose (sito multiutente)

| File | Origine | Cosa fa |
|---|---|---|
| `Dockerfile` | da `infra/release/Dockerfile` di EventFlow, semplificato | un'immagine con tutto il codice compilato (dal passo 8a solo per segreti, setup, test e pipeline) |
| `compose.yaml` | nuovo; immagini e impostazioni da `infra/compose/compose.yaml` | 18 container, solo il gateway è esposto; più `test-concorrenza`, che si lancia a mano |
| `scripts/deploy/secrets.mjs` | nuovo | genera password e chiavi e scrive la configurazione; passa ai servizi le credenziali di Google e Stripe, se ci sono |
| `scripts/deploy/gateway.mjs` (dal passo 8a `apps/gateway/src/main.mjs`) | nuovo, usa `scripts/gateway.mjs` di EventFlow | punto d'ingresso del sito |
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
  `features.tsx`, `seat-grid.tsx` (pulsanti "Passa alla mappa a settori" e "Usa la sala ad
  anfiteatro"), `event-configuration.tsx` (un evento nuovo parte dalla sala ad anfiteatro).
- Cliente: `apps/storefront/app/booking/sale-seats.tsx` (prima il settore, poi il posto),
  `order-details.tsx`, `tickets-panel.tsx` (nome del settore accanto a fila e posto).

### Sala ad anfiteatro come nella slide (UC-EVT-05, UC-ACQ-02)

Scritta da noi, a partire dalla slide del corso: palco curvo in alto, settori 100, 200 e 300
curvi attorno al palco, posti colorati per categoria.

- `packages/event-contracts/src/seat-map.ts`: settore curvo (`shape`: centro, raggio della prima
  fila, angolo iniziale e finale) con file di lunghezza diversa (`rowSeats`); forma di ogni
  settore (`sectorOutlines`: spicchio di corona circolare per i settori curvi, rettangolo per
  quelli a griglia); sovrapposizioni tra forme (`outlinesOverlap`); controllo che ogni posto
  stia dentro la forma del suo settore; palco curvo (`shape: 'curved'`, mezza ellisse).
- `packages/seat-map/src/geometry.ts`: `createTheaterMap` (la sala della slide), `arcSector`,
  `addArcSector`, `nextArcShape` (una galleria dietro i settori esistenti), `moveSector`,
  `rotateSector` (il settore curvo gira attorno al palco).
- `packages/seat-map/src/draw.ts`, `interactions.ts`, `view.tsx`, `presentation.ts`: forme dei
  settori nella mappa generale; la forma sotto il mouse si illumina; posti come pallini colorati
  per categoria (uno sprite per posto, con una sola texture); etichette con il nome del settore
  e, al passaggio del mouse, i posti liberi; legenda con gli stessi colori. Zoom solo con Ctrl +
  rotellina (o due dita): la rotellina da sola fa scorrere la pagina e sotto la piantina compare
  come ingrandire.
- `scripts/demo-events.mjs` (nostro) e servizio `demo-events` in `compose.yaml`: due eventi di
  esempio con sale a settori quadrati (auditorium e arena con il campo al centro), creati con le
  API del sito; la locandina è la piantina stessa, disegnata con sharp.
- Organizzatore: `apps/organizer/src/venue/theater.ts` (nuovo: sala e categorie Premium,
  Standard, Economica, Accessibile), `sectors.tsx` (settori curvi: distanza dal palco e angoli).
- Cliente: `apps/storefront/app/booking/seat-grid.tsx` (nuovo: griglia dei posti del settore
  scelto, con «PALCO» e «Fila N»; le file curve sono centrate e la griglia si apre al centro).
- Catalog: `events/configuration.ts` crea i posti fila per fila (`seatsInRow`), anche quando le
  file hanno lunghezze diverse.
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

### Accesso con Google e pagamenti con Stripe (UC-ACC-03, UC-ACQ-03)

EventFlow aveva già il pagamento con Stripe (provider in `services/payments`, modulo di pagamento
nel sito dei clienti, webhook firmati nel BFF), ma lo usava solo con la carta e senza un modo per
ricevere i webhook in locale. Il nostro compose lo teneva spento (`PAYMENT_PROVIDER=fake`).

- `infra/keycloak/config.mjs`: provider di identità `google` di Keycloak (OpenID Connect), creato
  solo se ci sono `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`; `prompt=select_account` fa
  scegliere ogni volta l'account Google. Testi italiani della pagina di accesso che Keycloak non
  traduce ("oppure", "Accedi con Google").
- `scripts/keycloak-seed.mjs`: crea o aggiorna il provider `google` e i testi italiani; se le
  credenziali spariscono, lo disattiva senza cancellarlo (gli utenti restano collegati).
- `scripts/deploy/secrets.mjs`: con le chiavi di test di Stripe (`sk_test_`, `pk_test_`) e il
  segreto dei webhook passa a `PAYMENT_PROVIDER=stripe`, altrimenti resta sul pagamento simulato.
  Le chiavi "live" sono rifiutate.
- `compose.yaml`: container `stripe-secret` (chiede a Stripe il segreto dei webhook con
  `stripe listen --print-secret`) e `stripe` (Stripe CLI, `stripe listen --forward-to`, gira gli
  eventi al gateway). Immagine ufficiale `stripe/stripe-cli`.
- `services/payments/src/providers/stripe.ts`: il PaymentIntent ammette carta e PayPal
  (`allowed_payment_method_types`) e rifiuta risposte con altri metodi.
- `apps/storefront/app/booking/stripe-payment.tsx`: scritta del modulo di pagamento.
- Test: `scripts/keycloak-config.test.mjs` (pulsante Google solo con le due credenziali),
  `tests/payments/stripe-contract.integration.mjs` (carta e PayPal sì, altri metodi no).

### Nome, cognome ed email del cliente negli ordini (UC-REP-01)

EventFlow salvava nell'ordine solo l'email del cliente (cifrata), per mandargli i biglietti.
UC-REP-01 vuole che l'organizzatore veda nome, cognome ed email di chi ha comprato, e soltanto
questi dati.

- `packages/service-runtime/src/identity.ts`: legge dal token dell'utente nome (`given_name`) e
  cognome (`family_name`). Keycloak li mette nel token con lo scope `profile`, sia per chi si
  registra con email e password sia per chi entra con Google.
- `services/booking/src/orders/reserve.ts` e `controller.ts`: alla prenotazione salvano nome e
  cognome cifrati (AES-GCM, la stessa chiave `BOOKING_CONTACT_KEY` dell'email), ognuno con il suo
  contesto, così un valore cifrato non si può spostare su un altro ordine o in un'altra colonna.
- Migrazione `202612040002_order_contact_name` di booking: colonne `contactFirstName` e
  `contactLastName`.
- `services/booking/src/refunds/organizer.ts`: la lista ordini dell'organizzatore aggiunge
  `customer` con nome, cognome ed email; tradotto in italiano il messaggio «Evento non trovato».
- `services/booking/openapi.json` (e, rigenerati, `apps/bff/openapi.json` e
  `packages/api-client/src/schema.ts`): campo `customer` della lista ordini.
- `apps/organizer/src/order-refunds.tsx`: riga «Cliente: nome cognome · email» in ogni ordine.
- Test: `tests/booking/refunds.integration.mjs`, due casi UC-REP-01 (dati visibili e cifrati nel
  database; account senza nome e cognome).

### Lingua e nome

- Testi dell'interfaccia e messaggi d'errore tradotti dal russo all'italiano: sito dei clienti,
  area organizzatori, BFF, servizi, librerie comuni, pagine di Keycloak (`defaultLocale: 'it'`).
- Formato di date e prezzi in italiano (`DISPLAY_LOCALE = 'it'`). Fuso orario predefinito degli
  eventi: `Europe/Rome` (era `Europe/Chisinau`).
- Test unitari: messaggi attesi, formati e dati di esempio in italiano. I test end-to-end
  (`tests/e2e`) sono ancora da tradurre.
- Nome visibile "SAES-OPS" al posto di "EventFlow". I nomi tecnici (`@eventflow/...`, realm
  `eventflow`) cambiano più avanti, nel passo dei nomi nuovi.

## Migrazione a MongoDB (ramo `migrazione-mongodb`)

Il piano e le decisioni sono in `docs/MIGRAZIONE-MONGODB.md`. Il codice per MongoDB è nostro:
parte dalla simulazione dell'ultimo posto (cartella `simulazioni/ultimo-posto-mongodb` di
`brutta_SAES`, non ancora nel repository) e riscrive per MongoDB alcune parti di EventFlow.

### Passo 1: fondamenta

| File | Origine | Note |
|---|---|---|
| `packages/mongo/src/transaction.ts` | nostro, da `reserve.mjs` della simulazione | Transazione con nuovi tentativi, conferma incerta ripetuta fino alla scadenza, doppioni degli indici unici |
| `packages/mongo/src/messaging.ts` | nostro, riscrive `packages/messaging/src/outbox.ts` di EventFlow | Outbox con prenotazione indivisibile (`findOneAndUpdate` al posto di `FOR UPDATE SKIP LOCKED`), inbox |
| `packages/mongo/src/schema.ts` | nostro | Raccolte con validatori (al posto dei vincoli CHECK) e indici (al posto di UNIQUE) |
| `packages/mongo/src/client.ts`, `module.ts` | nostri | Impostazioni comuni del driver e modulo NestJS per la dependency injection |
| `packages/messaging/src/outbox.ts`, `worker.ts` | EventFlow | Aggiunta l'interfaccia `OutboxStore`, così il `MessageWorker` accetta i due outbox; stesso comportamento |
| `scripts/mongo-setup.mjs` | nostro, da `setup.mjs` della simulazione | Replica set, un utente per servizio, schemi dei servizi |
| `scripts/deploy/secrets.mjs` | nostro (Fase 0) | Password di MongoDB e chiave comune delle copie |
| `compose.yaml` | nostro (Fase 0) | Servizi `mongo1`, `mongo2`, `mongo3` e `test-mongo`; nome dell'immagine da `SAES_IMAGE` |
| `infra/tests/mongodb.integration.mjs` | nostro, sul modello di `infra/tests/dependencies.test.mjs` di EventFlow | Replica set, accesso con credenziali, isolamento dei database |
| `packages/mongo/tests/*` | nostri | Transazioni in conflitto, outbox, inbox, `MessageWorker` con RabbitMQ, modulo NestJS |

### Passo 2a: Identity con Better Auth al posto di Keycloak

Better Auth 1.7.30 (<https://github.com/better-auth/better-auth>, licenza MIT) è una libreria: il
servizio che la usa è nostro. Le righe sopra su Keycloak (`infra/keycloak`, `keycloak-seed.mjs`,
pagine sotto `/auth`) descrivono la Fase 0 e valgono solo per `brutta_SAES`: in questa copia quei
file non ci sono più.

| File | Origine | Note |
|---|---|---|
| `services/identity/src/auth.ts` | nostro, configura Better Auth | Email e password, Google, sessioni su MongoDB, token RS256 con gli stessi dati di quelli di Keycloak, ruoli (plugin `admin`), limiti sui tentativi |
| `services/identity/src/service-tokens.ts` | nostro, plugin di Better Auth | Token dei servizi (prende il posto dei service account di Keycloak) |
| `services/identity/src/mongo-schema.ts` | nostro | Validatori e indici delle raccolte di Better Auth (email unica, scadenza delle sessioni) |
| `services/identity/src/seed.ts` | nostro, riscrive la parte utenti di `scripts/keycloak-seed.mjs` di EventFlow | Stessi account di prova, stesso file delle password |
| `services/identity/src/main.ts`, `app.module.ts`, `config.ts` | nostri, sul modello degli altri servizi di EventFlow | Better Auth montato prima del parser JSON di Express |
| `apps/bff/src/auth/identity-client.ts` | nostro | Il BFF chiede a Identity utente e token della sessione; token CSRF derivato dal cookie |
| `apps/bff/src/auth/auth.service.ts`, `auth.controller.ts`, `session-store.ts` | EventFlow, riscritti | Via il giro OpenID Connect e le sessioni su Redis; Redis restava per i limiti e il tempo reale (tolto nel passo 3, `session-store.ts` diventa `gateway-store.ts`) |
| `apps/storefront/app/accedi`, `registrati`, `auth-form.tsx`, `identity-api.ts` | nostri | Pagine di accesso e registrazione in React, pulsante Google sotto email e password |
| `apps/storefront/app/completa-profilo`, `profile-form.tsx` | nostri | Chiede nome e cognome se Google non li manda (prima lo faceva Keycloak) |
| `packages/service-runtime/src/identity.ts`, `client-credentials.ts`, `identity-routing.ts`, `health.module.ts` | EventFlow, modificati | Chiavi pubbliche da `/jwks`, ruoli nel campo `roles`, token dei servizi da `/service-token` |
| `scripts/gateway.mjs` | EventFlow, modificato | `/api/v1/identity` va a Identity con l'indirizzo vero di chi chiama; `/service-token` non è raggiungibile da fuori |
| `services/identity/tests/*`, `apps/bff/tests/auth.*`, `tests/helpers/identity-live.mjs` | nostri; `auth.*` riscrivono i test di EventFlow | Registrazione, doppioni, limiti, Origin, ruoli, token dei servizi, CSRF, uscita, inoltro del token |

### Passo 2b: organizzatori e staff

| File | Origine | Note |
|---|---|---|
| `packages/event-contracts/src/identity.ts` | nostro, sul modello degli altri contratti di EventFlow | Messaggi di Identity con chiavi in italiano, codice dell'addetto |
| `packages/event-contracts/src/index.ts`, `payments.ts` | EventFlow, modificati | Produttore `identity`, chiavi `<entità>.<evento>` in italiano, il catalogo riceve i messaggi di Identity |
| `services/identity/src/session-activity.ts` | nostro, plugin di Better Auth | Sessione chiusa dopo 30 minuti senza uso |
| `services/identity/src/temporary-password.ts` | nostro, plugin di Better Auth | Password temporanea da cambiare al primo accesso |
| `services/identity/src/accounts.ts`, `messages.ts`, `access.ts`, `inputs.ts` | nostri | Account con password temporanea, codice dell'addetto, outbox, controllo dei ruoli |
| `services/identity/src/organizers/*` | nostri | UC-ADM-01: registrazione, ricerca e modifica degli organizzatori |
| `services/identity/src/staff/*` | nostri | UC-STF-01: creazione, modifica, disattivazione e riattivazione degli addetti |
| `services/identity/src/auth.ts`, `mongo-schema.ts`, `config.ts`, `app.module.ts`, `seed.ts` | nostri (passo 2a), modificati | Ruoli organizer e staff, dati nel token, Google solo per i clienti, primo amministratore, outbox, limiti delle chiamate interne |
| `services/identity/openapi.json` | nostro | Contratto delle API di organizzatori e staff |
| `services/catalog/src/organizations/identity-consumer.ts` | nostro, sul modello dei consumatori di EventFlow | Organizzatori e addetti dai messaggi di Identity, con inbox e versioni |
| `services/catalog/src/organizations/*`, `publication/consumer.ts`, `access.ts`, `policy.service.ts` | EventFlow, modificati | Tolti creazione, inviti e cambi di ruolo; addetti disattivati senza accesso; eventi pubblicati per l'amministratore |
| `services/catalog/src/organizations/invitation.service.ts`, `apps/organizer/src/invitations.tsx` | EventFlow, tolti | Gli inviti non servono più: gli account li crea Identity |
| `services/catalog/prisma/migrations/202612100001_identity_organizers` | nostro | Versione dell'organizzazione; nome, cognome, codice, stato e versione degli addetti |
| `apps/bff/src/identity.controller.ts`, `identity.routes.ts` | nostri, sul modello di `catalog.controller.ts` di EventFlow | Il BFF inoltra a Identity solo le API di organizzatori e staff |
| `apps/bff/src/auth/*`, `realtime/access.ts` | nostri (passo 2a), modificati | Uso della sessione segnalato una volta al minuto; blocco con la password temporanea |
| `scripts/gateway.mjs`, `scripts/generate-api.mjs` | EventFlow, modificati | API di amministrazione di Better Auth chiuse da fuori; contratto di Identity nel client |
| `apps/storefront/app/cambia-password/*`, `identity-api.ts`, `auth-form.tsx`, `account.tsx` | nostri | Cambio della password e pagina giusta dopo l'accesso per ogni ruolo |
| `apps/organizer/src/admin.tsx`, `credentials.tsx` | nostri | Area amministratore e finestra delle credenziali temporanee |
| `apps/organizer/src/team.tsx`, `app.tsx`, `organizations.tsx`, `api.ts` | EventFlow, riscritti | Scheda «Staff» con gli account di Identity, codice dell'addetto in alto, niente inviti |
| `services/identity/tests/accounts.integration.mjs`, `services/catalog/tests/organizations.*`, `members.*` | nostri; i test del catalogo riscrivono quelli di EventFlow | Concorrenza, isolamento, disattivazione, password temporanea, messaggi in ritardo |

### Passo 3: gateway senza Redis

| File | Origine | Note |
|---|---|---|
| `apps/bff/src/gateway-store.ts` | nostro, prende il posto di `session-store.ts` di EventFlow | Database `bff` su MongoDB; limiti di richieste con un aggiornamento atomico e l'ora del database; nuovo client se il primo collegamento fallisce |
| `apps/bff/src/mongo-schema.ts` | nostro | Validatori e indici TTL di contatori e connessioni |
| `apps/bff/src/realtime/quota.ts` | EventFlow, riscritto | Massimo di connessioni per persona e per indirizzo su MongoDB invece che su Redis |
| `apps/bff/src/realtime/bus.ts` | EventFlow, riscritto | Una coda RabbitMQ temporanea per ogni copia del BFF, al posto della coda comune ripetuta con Redis |
| `apps/bff/src/auth/*`, `app.module.ts`, `main.ts` | EventFlow e passo 2a, modificati | `BFF_MONGODB_URL` al posto di `REDIS_URL`; prontezza legata a MongoDB |
| `packages/event-contracts/src/realtime.ts`, `payments.ts`, `packages/messaging/src/broker.ts` | EventFlow, modificati | Gli avvisi del tempo reale non hanno più una coda durevole e si pubblicano senza `mandatory` |
| `compose.yaml`, `infra/compose/compose.yaml`, `scripts/deploy/secrets.mjs`, `scripts/mongo-setup.mjs`, `scripts/local-env.mjs`, `.env.example` | EventFlow e passi precedenti, modificati | Via Redis; utente e schema del database `bff`; servizio `test-realtime` |
| `tests/helpers/identity-sandbox.mjs` | nostro | Identity di prova con database, utenti e code temporanei, cancellati alla fine |
| `tests/helpers/realtime.mjs`, `tests/realtime/*`, `apps/bff/tests/auth.*` | EventFlow, riscritti | Sessioni vere dell'Identity di prova, più copie del BFF, limiti e connessioni contati su MongoDB |

### Passo 4a: Ticket su MongoDB, staff degli eventi e ingressi

| File | Origine | Note |
|---|---|---|
| `services/tickets/src/collections.ts`, `mongo-schema.ts` | nostri | Raccolte di Ticket (biglietti, copie di eventi e addetti, assegnazioni, email) con validatori e indici; prendono il posto di `prisma/` |
| `services/tickets/src/check-in.ts`, `check-in.controller.ts` | EventFlow, riscritti su MongoDB | Verifica e ingresso in una transazione, esito «recuperato» con `requestId`, controlli nell'ordine della traccia |
| `services/tickets/src/admission.ts` | nostro, prende il posto di `admission-policy.ts` di EventFlow | Finestra di ingresso dal parametro `ADMISSION_LEAD_MINUTES`; stati In corso e Concluso |
| `services/tickets/src/assignments.ts`, `event-staff.controller.ts`, `assigned-events.ts`, `access.ts` | nostri; prendono il posto delle assegnazioni del catalogo di EventFlow | UC-STF-02 e UC-ACS-01, isolamento dei tenant |
| `services/tickets/src/projections.ts`, `messages.ts` | nostri, sul modello dei consumatori di EventFlow | Copie locali di eventi e addetti dai messaggi, con inbox e versioni; uscita dagli eventi non conclusi alla disattivazione |
| `services/tickets/src/mail-queue.ts` | nostro, stesse regole della coda su PostgreSQL di EventFlow | Coda delle email con i biglietti su MongoDB |
| `services/tickets/src/issue.ts`, `deliver.ts`, `controller.ts`, `qr-credentials.ts`, `config.ts`, `app.module.ts`, `main.ts`, `worker-providers.ts`, `openapi.json`, `package.json` | EventFlow, modificati | MongoDB al posto di Prisma; via rimborsi, verifica senza connessione e pagine della console operatore |
| `services/tickets/src/refunds.ts`, `ops.controller.ts`, `ops/detail.ts`, `database.ts`, `prisma/` | EventFlow, tolti | Rimborsi e console esclusi dalla traccia; Prisma non serve più a Ticket |
| `packages/event-contracts/src/events.ts` | nostro | Messaggi `evento.creato`, `evento.modificato`, `evento.pubblicato` con lo stato completo dell'evento |
| `packages/event-contracts/src/check-in.ts`, `identity.ts`, `payments.ts`, `refunds.ts`, `index.ts` | EventFlow e passi precedenti, modificati | Richieste ed esiti del varco; messaggi ricevuti da Ticket; via `ticket-refunds` |
| `packages/messaging/src/broker.ts` | EventFlow, modificato | Consumatori dismessi (`retired`): le loro code si cancellano a ogni collegamento |
| `packages/service-runtime/src/mail.ts`, `index.ts`, `packages/telemetry/src/metrics.ts` | EventFlow, modificati | La coda delle email accetta anche la versione su MongoDB; via la metrica di `ticket-refunds` |
| `services/catalog/src/events/announce.ts`, `prisma/migrations/202612110001_event_announcements` | nostri | Annuncio degli eventi agli altri servizi nella stessa transazione, più l'annuncio una tantum di quelli già esistenti |
| `services/catalog/src/events/draft.service.ts`, `publication/consumer.ts`, `worker-providers.ts`, `organizations/*`, `policy/*`, `prisma/schema.prisma`, `openapi.json` | EventFlow e passo 2b, modificati | Annunci degli eventi; via assegnazioni dello staff e regole di ingresso del catalogo |
| `services/identity/src/seed.ts`, `mongo-schema.ts` | nostri (passi 2a e 2b), modificati | Annuncio una tantum degli addetti esistenti, segnato nella raccolta `backfills` |
| `services/booking/src/refunds/controller.ts`, `openapi.json` | EventFlow, modificati | Via la richiesta di rimborso dell'organizzatore |
| `apps/bff/src/catalog.routes.ts`, `catalog.controller.ts`, `check-in.controller.ts`, `ops.controller.ts`, `openapi.json`, `ops.openapi.json` | EventFlow, modificati | Staff degli eventi e varco verso Ticket; via le pagine di Ticket nella console |
| `apps/organizer/src/staff-area.tsx`, `event-staff.tsx`, `zone-time.ts` | nostri | Area dello staff con gli eventi assegnati; pannello «Staff dell'evento»; orari nel fuso dell'evento |
| `apps/organizer/src/check-in.tsx` | EventFlow, riscritto | Verifica, ingresso, «Ripeti la richiesta» con lo stesso `requestId`, «Esito recuperato» |
| `apps/organizer/src/organizer-orders.tsx` (era `order-refunds.tsx`), `events.tsx`, `organizations.tsx`, `team.tsx`, `ops/*`, `styles.css` | EventFlow e passo 2b, modificati | Ordini senza rimborsi; staff dall'evento; l'addetto vede solo la sua area |
| `apps/storefront/app/booking/tickets-panel.tsx`, `styles.css` | EventFlow, modificati | Biglietto «Emesso» o «Utilizzato» con data e ora |
| `compose.yaml`, `scripts/migrate.mjs` | EventFlow e passi precedenti, modificati | Servizio `test-tickets`; parametro `ADMISSION_LEAD_MINUTES`; Ticket fuori dalle migrazioni di PostgreSQL |
| `tests/helpers/tickets-world.mjs`, `tests/tickets/assignments.integration.mjs`, `http.integration.mjs` | nostri | Mondo di prova di Ticket; staff degli eventi; il servizio intero con messaggi e token |
| `tests/helpers/tickets-database.mjs`, `tickets-service.mjs`, `tests/tickets/check-in.integration.mjs`, `issue.integration.mjs` | EventFlow, riscritti su MongoDB | Database temporaneo; concorrenza degli ingressi; emissione dei biglietti e coda delle email |
| test dei rimborsi e del vecchio varco (`tests/tickets/refunds.*`, `realtime.*`, `tests/e2e/refunds.*`, `check-in.*`, `camera.mjs`, `tests/payments/confirmed-refund.*`, `tests/operators/ticket-mail.*`, helper collegati) | EventFlow, tolti | Coprivano parti escluse dalla traccia o tolte |

### Passo 4b: Event su MongoDB

I percorsi `services/catalog/...` scritti nelle tabelle qui sopra ora sono in `services/events/...`.

| File | Origine | Note |
|---|---|---|
| `services/events/src/collections.ts`, `mongo-schema.ts` | nostri | Raccolte di Event con validatori e indici; prendono il posto di `prisma/` |
| `services/events/src/categories/*` | nostri | UC-ADM-02: categorie di evento, nome unico, disattivazione, eliminazione solo se non usate |
| `services/events/src/admin/*` | nostri | UC-ADM-04: ricerca e dettaglio degli eventi di tutti gli organizzatori; numero di eventi pubblicati |
| `services/events/src/organizers/*` | nostri (passo 2b), riscritti | Copia della denominazione degli organizzatori dai messaggi di Identity |
| `services/events/src/events/*` | EventFlow, riscritti su MongoDB | Bozze incomplete, nome del luogo e luoghi riusati, modifiche permesse in ogni stato; posti e prezzi come in EventFlow |
| `services/events/src/publication/*` | EventFlow, riscritti su MongoDB | Controllo con l'elenco dei problemi e riepilogo (UC-EVT-04); `confirmations.ts` prende il posto di `consumer.ts` |
| `services/events/src/catalog/*` | EventFlow, riscritti su MongoDB | Catalogo pubblico con filtri per categoria e organizzatore; eventi conclusi fuori dall'elenco ma leggibili |
| `services/events/src/statistics/*`, `covers/*` | EventFlow, adattati a MongoDB | Stesse regole di prima |
| `services/events/src/seed.ts`, `import-catalog.ts` | nostri | Categorie iniziali; trasferimento una tantum del vecchio catalogo da PostgreSQL |
| `services/events/src/access.ts`, `messages.ts`, `app.module.ts`, `worker-providers.ts`, `config.ts`, `openapi.json` | EventFlow, modificati | Permessi dal solo token di Identity; via inviti, membri, registro, policy e console |
| `packages/event-contracts/src/events.ts`, `search.ts`, `sales.ts`, `index.ts` | nostri ed EventFlow, modificati | Stati dell'evento calcolati (`eventState`), categoria e organizzatore nella ricerca, via gli orari dei varchi, produttore `events` |
| `packages/service-runtime/src/identity.ts`, `operator-page.ts` (tolto), `local-services.json` | EventFlow, modificati | Via i token e le pagine della console operatore |
| `services/booking/src/refunds/access.ts`, `provision.ts`, `availability.ts`, `config.ts` | EventFlow, modificati | Permessi dell'organizzatore letti dal token, senza chiedere al catalogo; via gli orari dei varchi |
| `services/identity/src/service-tokens.ts`, `seed.ts`, `auth.ts`, `config.ts` | nostri, modificati | Via i servizi e gli account della console operatore |
| `apps/bff/src/events.controller.ts`, `events.routes.ts` (erano `catalog.*`), `openapi.json`, `search.openapi.json` | EventFlow, modificati | Le chiamate sugli eventi vanno a Event; via la console |
| `apps/organizer/src/event-form.tsx`, `event-summary.tsx`, `admin.tsx`, `admin-events.tsx`, `admin-categories.tsx` | nostri | Scheda dell'evento, dettaglio in sola lettura, area dell'amministratore con tre schede |
| `apps/organizer/src/events.tsx`, `event-publication.tsx` | EventFlow, riscritti | Stati dell'evento; problemi, riepilogo e conferma prima di pubblicare |
| `apps/organizer/src/event-configuration.tsx`, `event-schedule.tsx`, `team.tsx`, `organizations.tsx`, `api.ts`, `app.tsx`, `admin-organizers.tsx` (era `admin.tsx`) | EventFlow e passo 2b, modificati | Nome del luogo e luoghi riusati, via gli orari dei varchi, eventi di un organizzatore |
| `apps/storefront/app/page.tsx`, `catalog-api.ts`, `search-api.ts`, `event-*.tsx`, `events/[id]/page.tsx`, `sale-panel.tsx`, `format.ts` | EventFlow, modificati | Filtri per categoria e organizzatore, nome del luogo, posti liberi per categoria |
| `tests/helpers/events-service.mjs`, `mongo-database.mjs`, `tests/events/{categories,organizers,drafts,publication,catalog,setup}.integration.mjs` | nostri | Servizio Event vero su un database temporaneo; casi d'uso, concorrenza, isolamento |
| `tests/events/{covers,statistics}.integration.mjs`, `tests/publication*.integration.mjs`, `tests/venue-map.integration.mjs` | EventFlow, riscritti | Stessi casi di prima, con Event su MongoDB e Booking su PostgreSQL |
| `scripts/demo-events.mjs`, `scripts/mongo-setup.mjs`, `scripts/migrate.mjs`, `scripts/deploy/secrets.mjs`, `compose.yaml` | nostri ed EventFlow, modificati | Servizio `events`, utente e database `events`, servizi `test-events` e `test-pubblicazione` |
| console operatore (`apps/organizer/src/ops/*`, `ops.controller.ts` e simili), inviti, membri, registro, policy, `prisma/` del catalogo | EventFlow, tolti | Non chiesti dalla traccia o sostituiti da Identity e MongoDB |

### Passo 4c, parti 1 e 2: Reservation, Order e Payment su MongoDB

I percorsi `services/booking/...` scritti nelle tabelle qui sopra non esistono più: il codice è in
`services/reservations/...` (posti e prenotazioni) e in `services/orders/...` (ordini).

| File | Origine | Note |
|---|---|---|
| `services/{reservations,orders,payments}/src/collections.ts`, `mongo-schema.ts` | nostri | Raccolte con validatori e indici; prendono il posto di `prisma/` |
| `services/reservations/src/reservations/{reserve,release,timer}.ts` | EventFlow (`booking/src/orders`), riscritti | Riserva dei posti in un'unica transazione, rilascio una volta sola, Timer. Da EventFlow viene l'idea della chiave di idempotenza |
| `services/reservations/src/reservations/{choice,lifecycle,state,transaction,payment.controller}.ts` | nostri | Scelta per quantità, stati della traccia, blocco e chiusura della prenotazione chiesti da Order |
| `services/reservations/src/sales/*` | EventFlow (`booking/src/sales`), riscritti | Messa in vendita, posti liberi, sospensione |
| `services/orders/src/purchase/*` | nostri | Regia dell'acquisto: chiamate a Reservation e Payment, passaggi di stato, commissione, pagamenti tardivi |
| `services/orders/src/reading/*`, `controllers.ts`, `messages.ts` | EventFlow (`booking/src/orders`, `refunds/organizer.ts`), riscritti | Ordini del cliente e dell'organizzatore, email per Ticket |
| `services/orders/src/contact.ts` | EventFlow e nostro (UC-REP-01), adattato | Nome, cognome ed email del cliente cifrati |
| `services/payments/src/attempts/*`, `webhooks/*`, `reconciler.ts` | EventFlow, riscritti su MongoDB | Un tentativo per ordine, esito riletto dal provider, chiusura quando l'ordine si annulla; via rimborsi e console |
| `services/payments/src/providers/*` | EventFlow, modificati | Stripe senza rimborsi e con la chiusura del pagamento; provider simulato su MongoDB |
| `services/{reservations,orders}/src/import-booking.ts`, `services/payments/src/import-payments.ts` | nostri | Trasferimento una tantum da PostgreSQL; si tolgono nel passo 5 |
| `packages/event-contracts/src/{reservations,orders,payments,tickets,purchase,realtime,sales,statistics}.ts`, `index.ts` | nostri ed EventFlow, modificati | Stati e messaggi in italiano (`ordine.pagato`, `ordine.completato`, `pagamento.esito`…), produttori `reservations` e `orders`; via `refunds.ts` |
| `packages/service-runtime/src/*`, `packages/telemetry/src/*`, `packages/mongo/src/messaging.ts`, `packages/messaging/src/outbox.ts` | EventFlow e nostri, modificati | Servizi e permessi nuovi; via le parti usate solo da Prisma |
| `services/events/src/statistics/*`, `publication/confirmations.ts` | EventFlow, modificati | Statistiche dai soli ordini Completati |
| `services/tickets/src/{issue,deliver,messages,check-in,config}.ts` | nostri (passo 4a), modificati | Emissione da `ordine.pagato`, avviso `biglietti.emessi`, email chiesta a Order |
| `services/identity/src/{auth,config,service-tokens}.ts` | nostri, modificati | Permessi del servizio Order verso Reservation e Payment |
| `apps/bff/src/orders.controller.ts`, `orders.routes.ts`, `events.controller.ts`, `realtime/*`, `openapi.json` | EventFlow, modificati | Rotte `/reservations` e `/orders`, aggiornamenti in tempo reale dei due servizi; via i rimborsi |
| `apps/storefront/app/reservations/*`, `booking/{countdown,event-facts,purchase-items,reservation-details,ticket-quantities}.tsx` | nostri | Pagina della prenotazione, conto alla rovescia, scelta per quantità |
| `apps/storefront/app/booking/*` (gli altri), `sale-panel.tsx`, `styles.css` | EventFlow, modificati | Stati della traccia nell'ordine e nel pagamento; via il pannello dei rimborsi |
| `apps/organizer/src/organizer-orders.tsx`, `sales-statistics.tsx`, `venue/model.ts` | EventFlow e nostri, modificati | Stati della traccia, commissione e ricavo netto |
| `scripts/gateway.mjs`, `gateway.test.mjs` | EventFlow, modificati | Collegamenti fermi chiusi prima del servizio (niente 503 casuali), errori scritti nei log e in italiano, indirizzo vero del visitatore anche per il tempo reale |
| `compose.yaml`, `scripts/{mongo-setup,local-env,smoke,generate-api,boundaries,help}.mjs`, `scripts/deploy/secrets.mjs` | nostri ed EventFlow, modificati | Servizi `reservations` e `orders`, parametri di sistema, `test-acquisto` |
| `tests/reservations/*`, `tests/orders/*`, `tests/purchase/*`, `tests/helpers/{reservations,orders,payments}-service.mjs` | nostri; alcuni casi da `tests/booking/*` di EventFlow | Regole della traccia, concorrenza, percorso completo |
| `tests/payments/{attempt,stripe-contract}.integration.mjs`, `tests/helpers/stripe-contract.mjs` | EventFlow, riscritti | Un tentativo per ordine, contratto con un finto Stripe |
| `services/booking/*`, `prisma/` di Payments, rimborsi e console (`refunds.ts`, `refund-panel.tsx`, `tests/booking/*`, parte di `tests/payments/*`), `scripts/{migrate,reconcile-payment}.mjs`, `database-metrics.ts`, `database-policy.ts`, `operation-version.ts` | EventFlow, tolti | Esclusi dalla traccia o sostituiti da MongoDB |

### Passo 4c, parte 3: commissione, ricerca degli ordini, modifiche dopo la pubblicazione

| File | Origine | Note |
|---|---|---|
| `packages/event-contracts/src/{sales,purchase,orders,reservations}.ts` | nostri ed EventFlow, modificati | Messaggi `SaleChangeRequested`, `SaleChanged`, `SaleChangeRefused`; dati dell'evento confermati dal cliente; prezzo 0 |
| `packages/event-contracts/src/seat-states.ts` | nostro | Stati del posto condivisi tra servizi e sito |
| `services/events/src/publication/{change,stale-changes}.ts` | nostri | Richiesta di modifica a Reservation, una alla volta, ripetuta se la risposta si perde (UC-EVT-02, UC-EVT-03) |
| `services/events/src/publication/confirmations.ts`, `events/{draft.service,configuration,view}.ts` | EventFlow, modificati | Modifica applicata o rifiutata; campi bloccati secondo lo stato dell'evento |
| `services/reservations/src/sales/{change,state}.ts` | nostri | Modifica dei posti in vendita tutto o niente; stato della vendita per categoria |
| `services/reservations/src/reservations/{reserve,lifecycle}.ts` | EventFlow e nostri, modificati | Data, luogo e totale confermati dal cliente (UC-ACQ-01 5d, UC-ACQ-03 4b) |
| `services/orders/src/commission/{rates,controller}.ts` | nostri | Aliquota in vigore e storico (UC-ADM-03) |
| `services/orders/src/reading/*` | EventFlow, riscritti nel passo 4c, modificati | Ricerca per codice, nome o email (UC-REP-01) |
| `services/payments/src/attempts/outcome.ts` | nostro | Esito di un tentativo; ordini gratuiti accettati senza provider |
| `services/tickets/src/event-tickets.controller.ts` | nostro | Biglietti emessi visti dall'organizzatore (UC-REP-01, 1a) |
| `apps/bff/src/events.{routes,controller}.ts` | EventFlow, modificati | Scelta del servizio per le rotte del gestore; rotta della commissione |
| `apps/organizer/src/{admin-commission,event-tickets,sale-change}.tsx`, `percent.ts` | nostri | Pagina della commissione, biglietti emessi, esito di una modifica |
| `apps/organizer/src/{event-configuration,event-form,event-schedule,organizer-orders}.tsx` | EventFlow e nostri, modificati | Modifica di un evento in vendita con conferma, conteggi per categoria, ricerca degli ordini |
| `apps/storefront/app/booking/event-changes.tsx` | nostro | Prima e adesso, per i dati cambiati dopo la scelta del cliente |
| `apps/storefront/app/booking/{seat-picker,reservation-details,payment-panel}.tsx` | EventFlow e nostri, modificati | Conferma delle variazioni, biglietti gratuiti |
| `tests/{reservations/change,events/changes,orders/commission,tickets/event-tickets}.integration.mjs` | nostri | Un file per ogni funzione nuova |

### Stampa del biglietto (UC-ACQ-05, 4a)

| File | Origine | Note |
|---|---|---|
| `apps/storefront/app/booking/{ticket-print,ticket-sheet}.tsx`, `booking/ticket-access.ts`, `app/orders/[id]/tickets/[ticketId]/page.tsx` | nostri | Versione stampabile: dati, QR e codice in chiaro |
| `apps/storefront/app/booking/tickets-panel.tsx`, `styles.css` | EventFlow, modificati | Collegamento «Stampa il biglietto» e regole per la stampa |
| `apps/storefront/tests/ticket-sheet.test.mjs`, `tests/tickets/http.integration.mjs` | nostri | Contenuto del foglio; un altro cliente non vede QR e codice |

### «I miei biglietti» (UC-ACQ-05)

| File | Origine | Note |
|---|---|---|
| `services/tickets/src/controller.ts` (`GET /api/v1/tickets`), `mongo-schema.ts`, `openapi.json` | nostri | Tutti i biglietti del cliente, a pagine, senza QR né codice |
| `apps/bff/src/orders.{routes,controller}.ts` | EventFlow, modificati | La nuova rotta passa al servizio Ticket |
| `apps/storefront/app/tickets/*`, `booking/{ticket-list,my-ticket,ticket-status}.tsx` | nostri | Elenco dei biglietti e stato di ogni biglietto |
| `apps/storefront/app/account.tsx` | EventFlow, modificato | Voce di menu «I miei biglietti» |
| `apps/storefront/tests/my-ticket.test.mjs` | nostro | Riga dell'elenco: collegamento al dettaglio, mai il QR |

### Passo 6a: Analytics

| File | Origine | Note |
|---|---|---|
| `services/analytics/src/{consumer.ts,statistics/*}` | EventFlow (`catalog/src/statistics`), spostati da Event e modificati | Cruscotto del gestore, con la quota di ogni evento; ora ascolta anche eventi e ingressi |
| `services/analytics/src/platform/*` | nostri | Cruscotti dell'amministratore (UC-REP-03, UC-REP-04, UC-ADM-04 6a) |
| `services/analytics/src/{main,app.module,config,access,collections,mongo-schema,worker-providers}.ts` | nostri, sul modello degli altri servizi | Avvio, permessi, raccolte |
| `scripts/analytics-backfill.mjs`, `services/analytics/src/declare-queue.ts` | nostri | Crea la coda di Analytics e copia una volta sola i dati di prima del passo 6a |
| `packages/messaging/src/broker.ts` | EventFlow, modificato | `declare()` crea le code senza leggerle |
| `apps/organizer/src/{admin-reports.tsx,report-format.ts}` | nostri | Pagine «Cruscotto» e «Vendite», dati di vendita di un evento |
| `apps/organizer/src/{sales-statistics,events,organizations}.tsx` | EventFlow e nostri, modificati | Colonna della quota e apertura dalla scheda dell'evento |
| `tests/analytics/*`, `tests/helpers/analytics-service.mjs` | nostri; `statistics` riscritto dai casi di EventFlow | Conteggi, filtri, permessi, copia una tantum |

### Passo 6b: Notification

| File | Origine | Note |
|---|---|---|
| `services/notification/src/{queue,deliver}.ts` | prima in Ticket (`mail-queue.ts` nostro, con le regole della coda di EventFlow; `deliver.ts` di EventFlow, modificato), spostati e riscritti | Coda delle email, anche per gli avvisi ai clienti, e invio |
| `services/notification/src/{messages,clients,emails}.ts` | nostri | Messaggi ricevuti, chiamate a Order, Reservation e Identity, testi delle email |
| `services/notification/src/{main,app.module,config,collections,mongo-schema,worker-providers,declare-queue}.ts` | nostri, sul modello degli altri servizi | Avvio, raccolte, coda creata all'installazione |
| `services/notification/src/channels.ts`, `docs/EMAIL.md`, `tests/notification/channels.integration.mjs` | nostri | Email vere facoltative accanto alla casella di prova; il collegamento al server di posta (`SmtpRelay`) sta in `mail-transport.ts` |
| `scripts/notification-backfill.mjs` | nostro | Copia una volta sola la coda email di Ticket |
| `packages/event-contracts/src/notifications.ts` | nostro | Forma di `avvisi.esito` e delle risposte di Reservation e Identity |
| `services/reservations/src/reservations/{holders,holders.controller}.ts` | nostri | Chi va avvisato di una modifica |
| `services/identity/src/contacts/contacts.controller.ts` | nostro | Email dei clienti, solo per Notification |
| `services/events/src/events/alert-outcomes.ts` | nostro | Salva l'esito degli avvisi |
| `packages/service-runtime/src/{mail,mail-transport}.ts` | EventFlow, modificati | Invii di seguito quando la coda è piena; mittente di Notification |
| `tests/notification/*`, `tests/helpers/notification-messages.mjs`, `tests/reservations/holders.integration.mjs` | nostri; il test della coda viene da quello di Ticket (EventFlow, riscritto) | Coda, servizio vero, copia una tantum, chi va avvisato |

### Passo 7a: biglietti senza posto numerato

| File | Origine | Note |
|---|---|---|
| `services/reservations/src/{collections,mongo-schema}.ts`, `reservations/{reserve,release}.ts`, `sales/{change,messages,sale-reader}.ts` | EventFlow, modificati | Raccolta `stock` con un contatore per categoria (in prenotazione e venduti), aggiornato con un'unica operazione condizionata; posti finti `U1…Un` negli elementi della prenotazione |
| `services/events/src/events/{configuration,view,draft.service}.ts`, `publication/{change,checks,stale-changes}.ts`, `import-catalog.ts` | EventFlow, modificati | La categoria ha una quantità oppure i posti sulla mappa; la piantina diventa facoltativa |
| `packages/event-contracts/src/{sales,reservations,seat-map}.ts` | EventFlow, modificati | Quantità (1–50.000), identificativi `U…`, rifiuto `QUANTITY_IN_USE`, etichetta «Posto non numerato» |
| `services/{orders,tickets}/src/*` | EventFlow, modificati | Il segno `unnumbered` arriva fino al biglietto e al varco |
| `apps/organizer/src/{event-configuration,sale-change,seat-grid}.tsx`, `apps/storefront/app/booking/{seat-picker,ticket-quantities}.tsx` | EventFlow, modificati | Campo quantità, interruttore della mappa, biglietti disponibili al cliente |
| `tests/reservations/unnumbered.integration.mjs` | nostro | Contatore, gara sugli ultimi biglietti, scadenza e conferma insieme, riduzione della quantità |

### Passo 7a: sostituzione della prenotazione e scadenza per inattività

| File | Origine | Note |
|---|---|---|
| `apps/storefront/app/booking/{active-reservation.tsx,warnings.ts}` | nostri | Riusa o sostituisce la prenotazione attiva, con avviso e conferma |
| `apps/storefront/app/booking/{seat-picker,reservation-details}.tsx` | EventFlow, modificati | Usano il nuovo componente; conferma su «Annulla la prenotazione» |
| `packages/api-client/src/{idle.ts,index.ts}` | EventFlow, modificati | Il client manda `x-saes-idle-ms`: millisecondi dall'ultimo gesto dell'utente |
| `apps/bff/src/auth/{activity.ts,auth.service.ts}` | EventFlow, modificati | Una richiesta fatta dopo più di 2 minuti dall'ultimo gesto non conta come attività |
| `apps/{storefront,bff}/tests/*`, `packages/api-client/tests/idle.test.mjs` | nostri | Avvisi, classificazione delle richieste, tracciamento dei gesti |

### Passo 7a: HTTP, App Cliente e App Staff

| File | Origine | Note |
|---|---|---|
| `packages/api-client/src/ids.ts` | nostro | `newId()`: UUID v4 anche senza `crypto.randomUUID()` |
| `apps/storefront/app/{manifest.ts,register-service-worker.tsx,layout.tsx}`, `apps/storefront/public/{sw.js,offline.html}` | EventFlow, modificati / nostri | Manifest, registrazione e service worker minimo dell'App Cliente |
| `apps/organizer/{staff.html,vite.config.ts}`, `apps/organizer/src/{staff-app,staff-main}.tsx`, `apps/organizer/public/*` | EventFlow, modificati / nostri | App Staff: ingresso `/organizer/staff`, manifest, service worker, pagina offline |
| `scripts/make-pwa-icons.mjs`, `*/public/icons/*` | nostri | Disegna le icone PNG (biglietto con linea di strappo), senza librerie |
| `apps/storefront/tests/pwa.test.mjs`, `apps/organizer/tests/staff-app.test.ts`, `packages/api-client/tests/ids.test.mjs` | nostri | Manifest, icone, service worker senza dati, UUID di ripiego |

### Passo 7a: scelta del metodo di pagamento

| File | Origine | Note |
|---|---|---|
| `services/payments/src/providers/registry.ts` | nostro | Elenco dei metodi disponibili: il simulato sempre, Stripe solo con le chiavi di prova; ogni tentativo ricorda il suo |
| `services/payments/src/{app.module,controller}.ts`, `attempts/{start,read,process}.ts`, `webhooks/{receive,process}.ts` | EventFlow, modificati | Il provider si sceglie dal tentativo; nuova lettura `GET /api/v1/payment-methods` |
| `packages/event-contracts/src/payments.ts`, `services/orders/src/purchase/start.ts` | EventFlow, modificati | Il campo `method` passa da pagina a Order a Payment |
| `apps/bff/src/{orders.controller,orders.routes}.ts`, `apps/storefront/app/booking/reservation-details.tsx` | EventFlow, modificati | Nuova rotta e scelta del metodo prima di «Vai al pagamento» |
| `tests/payments/*`, `tests/orders/purchase.integration.mjs`, `tests/helpers/{payments,orders}-service.mjs` | nostri | Metodo scelto, metodo non disponibile, due metodi insieme |

### Passo 7b: servizio Review

| File | Origine | Note |
|---|---|---|
| `services/reviews/src/*` (app.module, config, collections, mongo-schema, consumer, declare-queue, worker-providers, main) | nostri, sul modello di `services/analytics` | Servizio nuovo: copie delle date degli eventi e degli ingressi, ricevute con i messaggi |
| `services/reviews/src/reviews/{service,controller,access}.ts`, `services/reviews/openapi.json` | nostri | Regole di UC-CAT-02: evento Concluso, biglietto usato, una recensione per cliente, media |
| `packages/event-contracts/src/{reviews,review-rules,browser}.ts` | nostri / EventFlow, modificati | Regole del modulo (anche per il browser), messaggi che interessano a Review |
| `packages/event-contracts/src/{tickets,payments}.ts`, `services/tickets/src/check-in.ts` | EventFlow, modificati | `ingresso.registrato` porta `customerId`; coda `reviews` |
| `apps/bff/src/{reviews.controller,app.module,auth/config}.ts` | EventFlow, modificati / nostri | Lettura pubblica e modulo del cliente attraverso il BFF |
| `apps/storefront/app/booking/{event-reviews.tsx,review-form.ts,my-ticket.tsx,ticket-list.tsx}`, `apps/storefront/app/events/[id]/{page.tsx,event-page.css}` | EventFlow, modificati / nostri | Media e recensioni nel dettaglio dell'evento; modulo; link da «I miei biglietti» |
| `scripts/reviews-backfill.mjs` | nostro, sul modello di `scripts/analytics-backfill.mjs` | Travaso una tantum di eventi e ingressi di prima |
| `compose.yaml`, `scripts/{mongo-setup,smoke,generate-api,local-env}.mjs`, `scripts/deploy/secrets.mjs`, `services/identity/src/auth.ts`, `pnpm-lock.yaml`, `package.json` | EventFlow, modificati | Il servizio nuovo, il suo utente MongoDB, il suo destinatario dei token |
| `tests/reviews/*`, `tests/helpers/reviews-service.mjs`, `apps/bff/tests/reviews-proxy.test.mjs`, `apps/storefront/tests/reviews.test.mjs` | nostri | Regole, doppio invio simultaneo, filtro dei messaggi, travaso, proxy |

### Passo 7c: pagina pubblica e biglietti personalizzati

| File | Origine | Note |
|---|---|---|
| `services/events/src/organizer-page/{images,pages,organizer-page.controller}.ts` | nostri, sul modello di `services/events/src/covers/*` | Immagini controllate come le locandine, pagina e modello dell'organizzatore |
| `services/events/src/{collections,mongo-schema,app.module}.ts`, `services/events/src/covers/image.ts`, `services/events/openapi.json` | EventFlow, modificati | Tre raccolte nuove, rotte nuove, messaggi d'errore validi anche per logo e testata |
| `packages/event-contracts/src/{organizer-page,browser,index}.ts` | nostri | Regole condivise (colori, indirizzi, limiti) e calcolo del colore del testo leggibile |
| `packages/ui/src/{index.tsx,styles.css}` | EventFlow, modificati | Fascia del biglietto (`TicketBrand`), usata dal sito e dall'anteprima del gestore |
| `apps/bff/src/{events.routes,public.controller,covers.controller}.ts` | EventFlow, modificati | Rotte nuove, upload delle immagini con gli stessi controlli di sessione e CSRF delle locandine |
| `apps/organizer/src/{organizer-page.tsx,organizations.tsx,styles.css}` | nostri / EventFlow, modificati | Scheda «Pagina e biglietti» con anteprima |
| `apps/storefront/app/organizers/[id]/*`, `apps/storefront/app/{catalog-api.ts,styles.css}`, `apps/storefront/app/events/[id]/page.tsx`, `apps/storefront/app/booking/{ticket-sheet,ticket-print}.tsx` | nostri / EventFlow, modificati | Pagina pubblica, link dal dettaglio dell'evento, modello applicato alla stampa |
| `tests/events/organizer-page.integration.mjs`, `packages/event-contracts/tests/organizer-page.test.ts`, `apps/storefront/tests/ticket-sheet.test.mjs` | nostri | Regole, immagini, isolamento dei tenant, pulizia, contrasto del testo |

### Passo 7d: completamenti Should e Could

| File | Origine | Note |
|---|---|---|
| `services/events/src/events/{configuration,draft.service,draft.controller,view}.ts`, `services/events/src/{collections,mongo-schema}.ts`, `services/events/openapi.json` | EventFlow, modificati | Bozza parziale (`draftConfiguration`, rotta `draft-configuration`), luoghi con `sourceEventId` |
| `services/events/src/events/announce.ts`, `packages/event-contracts/src/events.ts`, `services/tickets/src/{assigned-events,collections,mongo-schema,projections}.ts`, `services/tickets/openapi.json` | EventFlow, modificati | Nome del luogo nel messaggio e nell'area dello staff; elenco degli eventi dello staff con `$lookup` |
| `services/identity/src/auth.ts` | EventFlow, modificato | Collegamento di Google solo dopo la password e la conferma |
| `apps/storefront/app/{google-link.tsx,collega-google/page.tsx,identity-api.ts,accedi/page.tsx}` | nostri / EventFlow, modificati | Pagina di conferma del collegamento con Google, annullamento di Google |
| `apps/storefront/app/booking/{seat-conflict.ts,seat-picker.tsx,ticket-quantities.tsx}`, `apps/storefront/app/{format.ts,sale-panel.tsx}` | nostri / EventFlow, modificati | Posti persi alla conferma, periodo di vendita per categoria |
| `apps/organizer/src/{event-configuration,sales-statistics,admin-events,admin-organizers,admin,check-in,staff-area,app}.tsx` | EventFlow, modificati | Bozza incompleta, copia della mappa del luogo, tabella per periodo, link all'organizzatore, nome del luogo |
| `tests/events/drafts.integration.mjs`, `tests/tickets/assignments.integration.mjs`, `tests/helpers/tickets-world.mjs`, `apps/storefront/tests/{seat-conflict,google-cancel,format}.test.mjs` | nostri | Bozza parziale, luoghi, assegnazioni oltre 200, posti persi, annullo e collegamento Google |

### Passo 7e: architettura

| File | Origine | Note |
|---|---|---|
| `packages/service-runtime/src/circuit-breaker.ts`, `apps/bff/src/guarded-fetch.ts` | nostri | Circuit Breaker (stati Closed, Open, Half-Open come negli appunti di Availability) |
| `services/orders/src/purchase/clients.ts`, `services/notification/src/clients.ts`, controller di `apps/bff/src/*` | EventFlow, modificati | Le chiamate sincrone passano dal circuito |
| `docs/architettura/{componenti,acquisto}.puml` e `.png` | nostri (partiti dai diagrammi dell'altra sessione) | Diagrammi dell'architettura realizzata |
| `docs/ARCHITECTURE-DOCUMENT.md` | nostro | Bozza del documento di architettura |

### Passo 8a: un'immagine per servizio

| File | Origine | Note |
|---|---|---|
| `services/*/Dockerfile`, `apps/{bff,gateway}/Dockerfile` | nostri, sullo schema della guida Docker di Turborepo (`turbo prune --docker`) e della guida Docker di pnpm (cache dei pacchetti scaricati) | Un'immagine per servizio: solo il suo codice, le librerie interne che usa e le dipendenze di produzione. In Identity anche `--no-optional`: toglie le dipendenze opzionali di Better Auth (Prisma, Next.js, React, Vitest), e l'immagine passa da 1,41 GB a 440 MB |
| `apps/storefront/Dockerfile` | nostro, sull'esempio Docker di Next.js (`output: 'standalone'`) | Sito dei clienti con il server ridotto di Next.js |
| `apps/organizer/Dockerfile`, `apps/organizer/nginx.conf` | nostri | File statici serviti da nginx al posto di `vite preview`, con le stesse regole per `/organizer/staff` |
| `apps/gateway/src/{gateway,gateway-limits}.mjs`, `apps/gateway/tests/*.test.mjs` | EventFlow (`scripts/gateway*.mjs`), spostati | Il gateway diventa un pacchetto con il suo `package.json` e la sua dipendenza (`http-proxy-middleware`); di base usa i nomi dei container |
| `apps/gateway/src/main.mjs` | nostro (era `scripts/deploy/gateway.mjs`) | Avvio del gateway nei container; gli indirizzi si cambiano con le variabili d'ambiente |
| `Dockerfile` | da `infra/release/Dockerfile` di EventFlow | Diventa l'immagine degli strumenti: segreti, setup, test e pipeline |
| `compose.yaml`, `scripts/dev.mjs`, `package.json`, `pnpm-lock.yaml`, `tests/{e2e/fixture,realtime/gateway.integration}.mjs` | modificati | Un'immagine per servizio (`SAES_IMAGE_PREFIX`, `SAES_TAG`); lo sviluppo locale passa al gateway gli indirizzi su 127.0.0.1 |

### Modifiche proposte dal collega (23/12)

| File | Origine | Note |
|---|---|---|
| `services/tickets/src/check-in.ts`, `services/reservations/src/config.ts`, `services/orders/src/messages.ts`, `packages/event-contracts/src/payments.ts`, `services/payments/src/{processing-policy,attempts/process,attempts/outcome}.ts` | patch di Salvatore, completata | Recupero dell'ingresso, attesa di 10 minuti, pagamento non avviato |
| `apps/bff/src/auth/{config,auth.service,auth.controller,identity-client}.ts`, `apps/bff/src/realtime/access.ts`, `services/identity/src/{auth,config}.ts` | patch di Salvatore | Più nomi per lo stesso sito (`PUBLIC_ORIGINS`); indirizzo base dinamico previsto da Better Auth |
| `services/payments/src/{reconciler,providers/stripe,providers/fake}.ts`, `apps/gateway/src/{gateway,main}.mjs`, `scripts/deploy/secrets.mjs`, `compose.yaml` | nostri / EventFlow, modificati | Corsie indipendenti, limite di tempo su tutta la richiesta a Stripe, `PUBLIC_ORIGINS` nel gateway e in Docker Compose |
