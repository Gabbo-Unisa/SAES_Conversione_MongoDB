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
    docker compose run --rm test-identity

Il primo comando costruisce l'immagine e avvia tutto. Il secondo lancia i test di MongoDB, il terzo
quelli di Identity e del login nel BFF.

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

## Passo 2a: Identity con Better Auth (fatto)

Keycloak non c'è più. Il nuovo servizio `identity` usa Better Auth con il suo database su MongoDB.

Come funziona l'accesso:

1. Il pulsante «Accedi» porta alla pagina `/accedi` del sito dei clienti (React).
2. La pagina manda email e password a Identity (`/api/v1/identity/sign-in/email`, attraverso il
   gateway). Identity risponde con un cookie di sessione, valido 8 ore.
3. A ogni richiesta il BFF gira il cookie a Identity e riceve chi è l'utente e un token di 5
   minuti. Tiene la risposta in memoria al massimo un minuto.
4. Il BFF manda il token ai servizi, come prima. I servizi controllano la firma con le chiavi
   pubbliche di Identity (`/api/v1/identity/jwks`).

Scelte:

- **Token uguali a prima.** Stessa firma (RS256), stessi destinatari, stessi dati (email, nome,
  cognome, ruoli). Nei servizi è cambiato solo l'indirizzo delle chiavi e il nome del campo dei
  ruoli (`roles` al posto di `realm_access.roles`).
- **Token dei servizi** con un piccolo plugin nostro (`/service-token`): un servizio presenta nome
  e segreto, riceve un token con un solo permesso. Il gateway non espone questo indirizzo.
- **Pagine di accesso nostre**, in italiano. Il pulsante di Google sta sotto email e password e
  compare solo se l'installazione ha le credenziali di Google.
- **Nome, cognome ed email da Google.** Se Google non manda il cognome (account Google senza
  cognome), il sito chiede nome e cognome nella pagina `/completa-profilo`, come faceva Keycloak. La
  sessione del BFF dice `profileComplete: false` e i due siti rimandano a quella pagina finché il
  profilo non è completo. Un profilo incompleto non resta in memoria nel BFF, così il cognome
  salvato arriva subito nel token.
- **Limiti sui tentativi** salvati su MongoDB, quindi validi per tutte le copie di Identity: al
  massimo 10 accessi e 5 registrazioni al minuto per indirizzo. L'indirizzo vero lo scrive il
  gateway (`x-real-ip`): quello mandato dal browser viene ignorato.
- **Sessione di 8 ore al massimo**, come con Keycloak. La scadenza dopo 30 minuti senza uso è
  arrivata nel passo 2b.
- Il servizio `identity` è CommonJS come gli altri. Better Auth è solo ESM: lo carica Node 24, e
  TypeScript ne legge i tipi con `"module": "NodeNext"`.

Test (`docker compose run --rm test-identity`): registrazione con ingresso immediato, email in
minuscolo e nome e cognome nel token; nessuno si dà da solo un ruolo; profilo senza cognome che si
completa, senza poter cambiare ruolo o email, e che il BFF vede subito; 8 registrazioni insieme con la
stessa email creano un solo account; password di almeno 8 caratteri; password sbagliata e limite
dopo 10 tentativi; accesso da un altro sito rifiutato; ruoli degli operatori nel token; token dei
servizi con un solo permesso e un solo destinatario; segreti sbagliati rifiutati; token d'utente e
di servizio non scambiabili; `/service-token` chiuso dal gateway; nel BFF: dati pubblici della
sessione senza token, CSRF per uscire, sessione chiusa che non torna valida, header falsi del
browser sostituiti dal token vero.

Verifica del 10/12/2026: 21 test di Identity e del BFF superati; ancora superati i 16 test di
MongoDB, i 9 di concorrenza, i test unitari, il lint, la formattazione, i confini tra pacchetti e il
controllo delle API. Nel browser: registrazione, uscita, password sbagliata (messaggio in italiano),
accesso, «I miei ordini», area organizzatori, accesso con Google con un account vero, pagina
«Completa il profilo» per un account senza cognome.

## Passo 2b: organizzatori e staff (fatto)

Gli account di gestori e addetti ora nascono in Identity. Il catalogo li riceve con i messaggi.

Cosa c'è di nuovo:

- **Primo amministratore all'installazione.** Il setup crea l'account `ADMIN_EMAIL` (di base
  `admin@saes-ops.test`) con una password temporanea, scritta in `/config/admin.json`. Come
  leggerla: `docs/DEPLOY.md`. Se l'account esiste già, il setup non lo tocca.
- **Password temporanee.** Gestori, addetti e primo amministratore ricevono una password
  temporanea. Dopo l'accesso il sito porta a `/cambia-password`. Finché non la cambiano, il token
  non ha ruoli e il BFF risponde 403 (`PASSWORD_CHANGE_REQUIRED`) a ogni richiesta.
- **Sessione**: 8 ore al massimo, chiusa dopo 30 minuti senza uso. Il BFF segnala l'uso a Identity
  al massimo una volta al minuto (header `x-saes-activity`). I controlli automatici, come quello
  del tempo reale, non contano come uso.
- **Organizzatori (UC-ADM-01).** Da `/organizer/admin` l'amministratore registra l'organizzatore e
  il suo gestore insieme, in una sola transazione MongoDB. La denominazione è unica, senza badare
  a maiuscole e minuscole (collation italiana). C'è la ricerca per denominazione e la modifica di
  denominazione ed email di contatto. La colonna «Eventi pubblicati» viene dal catalogo.
- **Staff (UC-STF-01).** Il gestore crea gli addetti nella scheda «Staff». Ogni addetto ha un
  codice `ADD-` più 6 caratteri: univoco e fisso. Il gestore può cambiare nome e cognome,
  disattivare e riattivare. Disattivato: perde subito le sessioni, e all'accesso vede il messaggio
  generico «Email o password non corretti.». Riattivato: stessa password, stesso codice, nessuna
  assegnazione.
- **Google solo per i clienti.** Gestori, addetti e amministratori non possono collegare un account
  Google.
- **Messaggi di Identity**: `organizzatore.registrato`, `organizzatore.modificato`,
  `addetto.creato`, `addetto.modificato`, `addetto.disattivato`, `addetto.riattivato`. Partono
  dall'outbox su MongoDB, salvati nella stessa transazione del dato.
- **Il catalogo li riceve** con l'inbox su PostgreSQL (il catalogo passa a MongoDB solo nel passo
  4). Crea l'organizzazione con il gestore come Owner, tiene l'elenco degli addetti e, quando uno
  viene disattivato, gli toglie gli eventi non ancora conclusi. Ogni messaggio porta la versione
  dell'organizzatore o dell'addetto: un messaggio vecchio arrivato in ritardo si ignora. Una
  modifica arrivata prima della registrazione dà un errore non definitivo e si riprova più tardi.
- **Tolto dal catalogo**: creazione delle organizzazioni da parte di chiunque, inviti, cambi di
  ruolo. Il ruolo `MANAGER` resta nel database solo per i dati già salvati, senza permessi.
- **Limiti di Better Auth e chiamate interne.** Il BFF e i servizi chiamano Identity dalla rete
  interna (`/get-session`, `/jwks`, `/token`, `/service-token`), senza passare dal gateway e quindi
  senza `x-real-ip`. Better Auth le contava tutte in un solo contatore: 100 al minuto per l'intero
  sito, poi errore 429 e «Token non valido». Ora le chiamate interne non hanno limite; dall'esterno
  il limite per indirizzo resta. Anche `/change-password` ha un limite: 10 al minuto.

Test nuovi (`docker compose run --rm test-identity` e test del catalogo):

- **concorrenza**: 8 registrazioni insieme con la stessa denominazione creano un solo
  organizzatore e nessun gestore orfano; 6 insieme con la stessa email del gestore, uno solo; 10
  addetti creati insieme hanno 10 codici diversi;
- **isolamento**: solo l'amministratore registra organizzatori; il gestore di un altro
  organizzatore riceve 404 sugli addetti non suoi; l'amministratore non gestisce lo staff; nel
  catalogo un altro tenant vede 404;
- **disattivazione**: sessioni chiuse, accesso rifiutato con messaggio generico, nessun messaggio
  se si disattiva due volte, riattivazione con lo stesso codice; nel catalogo via le assegnazioni
  agli eventi non conclusi e niente nuove assegnazioni finché l'addetto è disattivato;
- **password temporanea**: la sessione la segnala, il BFF blocca le API finché non si cambia, dopo
  il cambio il token ha ruoli e organizzatore;
- **sessione**: chiusa dopo 30 minuti senza uso;
- **limiti**: 150 letture delle chiavi pubbliche dalla rete interna, tutte riuscite.

Verifica del 10/12/2026: 33 test di Identity e del BFF, 33 del catalogo, 14 di pubblicazione e
mappa, 9 di concorrenza e 16 di MongoDB superati; superati anche test unitari, lint, formattazione,
confini tra pacchetti e controllo delle API. Nel browser, con un amministratore di prova (il primo
amministratore vero resta da usare): registrazione di un organizzatore, credenziali mostrate una
sola volta, primo accesso del gestore con cambio della password, organizzatore arrivato al
catalogo, addetto creato con il suo codice, disattivazione e riattivazione, assegnazione a una
bozza tolta dalla disattivazione, storico delle modifiche aggiornato, primo accesso dell'addetto con
il codice in alto e solo gli eventi assegnati. Il browser integrato non mostra le finestre di
conferma: per la prova la conferma è stata forzata a «sì».

## Prossimi passi

3. **Gateway senza Redis**: sessioni di Better Auth, una coda RabbitMQ per ogni copia del gateway,
   contatori su MongoDB con scadenza automatica.
4. **Servizi uno alla volta**: `tickets`, `catalog`, `payments`, `booking`. Per ognuno prima i test
   di concorrenza. Alla fine via PostgreSQL e Prisma.

## Da controllare

- **Inviti del catalogo.** La tabella `Invitation` e l'invio delle email degli inviti restano, ma
  non si usano più. Si tolgono quando il catalogo passa a MongoDB.

- **CPU delle VM.** MongoDB dalla 5.0 in poi richiede le istruzioni AVX sui processori x86. Sulle
  VM del dipartimento va controllato con `grep -c avx /proc/cpuinfo`: se il risultato è 0, MongoDB
  non parte.
- **Sviluppo senza Docker.** `infra/compose/compose.yaml` e `scripts/local-env.mjs` (per
  `pnpm dev`) non hanno ancora MongoDB, e Keycloak non c'è più: senza Docker il login non funziona.
  Si sistemano aggiungendo MongoDB all'infrastruttura di sviluppo.
- **Google.** L'indirizzo di ritorno da registrare nella console di Google è cambiato: ora è
  `<SITE_URL>/api/v1/identity/callback/google` (vedi `docs/GOOGLE.md`). Va aggiunto per ogni
  indirizzo da cui si apre il sito (VM, tunnel).
- **End-to-end con il browser** (`tests/e2e`). Erano già fermi prima della migrazione: cercano i
  testi russi di EventFlow, tradotti in Fase 0. Ora usano anche la pagina di Keycloak. Vanno
  riscritti per i testi italiani e per la pagina `/accedi`.
