# Migrazione a MongoDB

Questa copia della repo (`brutta_SAES_MongoDB`, ramo `migrazione-mongodb`) porta tutto il sistema
su MongoDB e sostituisce Keycloak con Better Auth. Si procede a passi: dopo ogni passo il sito
funziona come prima. PostgreSQL resta finché l'ultimo servizio non è passato a MongoDB.

## Avviare la copia

La copia usa nomi Docker e porta diversi dal sito di `brutta_SAES`, così i due siti possono girare
insieme senza toccarsi. Le impostazioni sono nel file `.env` della copia, che Git non salva:

| Impostazione | Valore | A cosa serve |
|---|---|---|
| `COMPOSE_PROJECT_NAME` | `saes-mongodb` | container, volumi e rete separati |
| `SAES_IMAGE` | `saes-ops-mongodb:latest` | immagine separata |
| `SITE_PORT`, `SITE_URL` | `8081` | il sito risponde su http://localhost:8081 |

Dalla cartella della copia:

    docker compose up -d --build
    docker compose run --rm test-mongo

Il primo comando costruisce l'immagine e avvia tutto. Il secondo lancia i test di MongoDB.

## Decisioni

- **Tutto su MongoDB, login con Better Auth** (09/12/2026). Keycloak funziona solo con database
  relazionali, quindi con un solo database serve un login diverso.
- **Driver ufficiale di MongoDB, non Mongoose.** Il comando che scriviamo è quello che esegue il
  database: le regole contro i doppioni (posti, pagamenti, ingressi) restano visibili nel codice.
  I controlli sui dati li fa il database (validatori e indici unici), per qualunque scrittura. I
  dati in ingresso li controlla zod, come nel resto della repo. Better Auth usa lo stesso driver.
- **MongoDB 8.0.** È una versione principale, supportata fino a ottobre 2029, con due anni di
  aggiornamenti di correzione alle spalle. La 9.0 sarebbe supportata più a lungo (fino al 2031), ma
  è uscita a settembre 2026 ed è ancora poco collaudata. Il driver 7.10 supporta i server da 4.4 a
  9.0, quindi lo stesso driver funziona con entrambe.
- **Replica set di tre copie.** Una scrittura vale quando l'ha salvata la maggioranza (2 su 3): se
  la copia principale si guasta, non si perde niente e le altre due ne eleggono una nuova. Le
  transazioni di MongoDB funzionano solo su un replica set.
- **Un utente per servizio**, con il solo permesso di leggere e scrivere il proprio database.
  Nessun servizio legge il database di un altro, come oggi con PostgreSQL.
- **Le regole dei dati nel database.** I vincoli CHECK diventano validatori delle raccolte, i
  vincoli UNIQUE diventano indici unici. Li crea lo script di installazione con l'amministratore,
  come oggi le migrazioni di Prisma.

## Passo 1: fondamenta (fatto)

- `compose.yaml`: tre copie di MongoDB (`mongo1`, `mongo2`, `mongo3`). Si riconoscono tra loro con
  una chiave comune. Solo il gateway ha una porta aperta verso l'esterno, come prima.
- `scripts/deploy/secrets.mjs`: genera la password dell'amministratore, una password per servizio
  e la chiave comune. La password dell'amministratore non finisce nel `.env` dei servizi.
- `scripts/mongo-setup.mjs`: a ogni avvio, prima dei servizi, crea il replica set (la prima volta),
  gli utenti dei servizi e gli schemi dei servizi che usano già MongoDB.
- `packages/mongo` (`@eventflow/mongo`), il pacchetto comune:
  - `runTransaction`: transazione «tutto o niente» che riparte da sola dopo un conflitto;
  - `MongoOutbox` ed `enqueue`: i messaggi in uscita, salvati insieme al dato;
  - `firstDelivery`: i messaggi in entrata, elaborati una volta sola;
  - `applySchema` e `messagingSchema`: raccolte, validatori e indici;
  - `MongoModule`: collega un servizio NestJS al suo database.
- `packages/messaging`: il `MessageWorker` accetta sia l'outbox su PostgreSQL sia quello su
  MongoDB. Per i servizi di oggi non cambia nulla.

Test (`docker compose run --rm test-mongo`):

- replica set con una copia principale e due secondarie;
- senza credenziali non si vedono i dati; ogni servizio entra solo nel proprio database;
- 40 transazioni sullo stesso contatore: nessun incremento perso;
- 20 richieste uguali insieme: un solo documento creato;
- outbox: 6 copie pubblicano 30 messaggi, ognuno una volta sola; prenotazioni scadute e tentativi
  falliti;
- inbox: lo stesso messaggio consegnato 10 volte insieme ha effetto una volta;
- un messaggio va dall'outbox a RabbitMQ e torna indietro come pubblicato;
- il modulo NestJS apre e chiude la connessione.

Verifica del 09/12/2026: 16 test di MongoDB superati. Superati anche i 9 test di concorrenza che
c'erano già (PostgreSQL), i test unitari, il lint, la formattazione e il controllo dei confini tra
pacchetti. Il sito della copia funziona su http://localhost:8081.

## Prossimi passi

2. **Identity con Better Auth**: registrazione, accesso, Google, organizzatori, staff (credenziali
   temporanee, codice dell'addetto, disattivazione), token tra servizi. Pagine di accesso nostre in
   React. Poi via Keycloak.
3. **Gateway senza Redis**: sessioni di Better Auth, una coda RabbitMQ per ogni copia del gateway,
   contatori su MongoDB con scadenza automatica.
4. **Servizi uno alla volta**: `tickets`, `catalog`, `payments`, `booking`. Per ognuno prima i test
   di concorrenza. Alla fine via PostgreSQL e Prisma.

## Da controllare

- **CPU delle VM.** MongoDB dalla 5.0 in poi richiede le istruzioni AVX sui processori x86. Sulle
  VM del dipartimento va controllato con `grep -c avx /proc/cpuinfo`: se il risultato è 0, MongoDB
  non parte.
- **Sviluppo senza Docker.** `infra/compose/compose.yaml` e `scripts/local-env.mjs` (per
  `pnpm dev`) non hanno ancora MongoDB. Si aggiornano quando il primo servizio passa a MongoDB.
