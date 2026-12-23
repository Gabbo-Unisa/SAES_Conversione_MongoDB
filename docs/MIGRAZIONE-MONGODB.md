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
    docker compose up -d --build --remove-orphans
    docker compose run --rm test-mongo
    docker compose run --rm test-identity
    docker compose run --rm test-realtime
    docker compose run --rm test-events
    docker compose run --rm test-pubblicazione
    docker compose run --rm test-acquisto

Il primo comando costruisce l'immagine e avvia tutto; `--remove-orphans` toglie i container dei
servizi che non ci sono più (per esempio Redis). Il secondo lancia i test di MongoDB, il terzo
quelli di Identity e del login nel BFF, il quarto quelli del tempo reale con più copie del BFF, il
quinto quelli di Event, il sesto quelli di Event e Reservation insieme, il settimo quelli
dell'acquisto (Reservation, Order e Payment).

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

## Passo 3: gateway senza Redis (fatto)

Redis non c'è più. Lo usava solo il BFF (il gateway dei browser) per due cose: i limiti e il tempo
reale. Le sessioni erano già passate a Better Auth nel passo 2a.

Cosa c'è di nuovo:

- **Database `bff` su MongoDB.** Utente e password propri, generati da `scripts/deploy/secrets.mjs`
  (`BFF_MONGODB_URL`). Il setup crea l'utente e applica lo schema (`apps/bff/src/mongo-schema.ts`),
  come per i servizi.
- **Limiti di richieste** (`apps/bff/src/gateway-store.ts`). Un documento per chi chiede: la
  persona, o l'indirizzo se non ha fatto l'accesso. Il documento conta le richieste e la finestra
  dura un minuto dalla prima. Ogni richiesta è un solo aggiornamento atomico, con l'ora del database
  (`$$NOW`): più copie del BFF contano insieme e nessuna richiesta sfugge. Un indice TTL (un indice
  che cancella i documenti scaduti) toglie i contatori vecchi.
- **Massimo di connessioni in tempo reale** (`apps/bff/src/realtime/quota.ts`). Di base 4 per
  persona e 128 per indirizzo. Ogni connessione aperta tiene un posto per 30 secondi e lo rinnova a
  ogni battito. Se una scheda si chiude senza salutare, il posto si libera da solo entro 30 secondi.
  Il conteggio è su MongoDB, quindi il massimo vale su tutte le copie del BFF insieme.
- **Una coda RabbitMQ per ogni copia del BFF** (`apps/bff/src/realtime/bus.ts`). Prima c'era una
  coda comune: ogni avviso arrivava a una sola copia, che lo ripeteva alle altre con Redis. Ora ogni
  copia apre una sua coda temporanea: esclusiva, sparisce quando la copia si ferma, tiene al massimo
  1000 avvisi e scarta i più vecchi. RabbitMQ manda ogni avviso a tutte le code, e ogni copia avvisa
  i suoi browser.
- **Avvisi senza garanzia di consegna.** `dati.invalidati` ora non ha più una coda durevole.
  Se nessuna copia del BFF è collegata, l'avviso si perde. Va bene così: dice solo al browser «rileggi
  i dati», e il browser li rilegge comunque quando si ricollega. Chi lo pubblica non riceve errore.
  Gli altri messaggi restano con la conferma di consegna (`mandatory`).
- **Vecchia coda comune.** La coda `eventflow.realtime` e le sue code di riprova le cancella il BFF
  all'avvio.
- **Se MongoDB non risponde al BFF**, le API rispondono 503 con «Il servizio non è disponibile al
  momento. Riprova tra poco.». Il BFF però parte lo stesso, la sessione resta leggibile e
  `/health/ready` segnala il problema. Quando MongoDB torna, il BFF si ricollega da solo (vedi la
  correzione qui sotto).

**Test su dati separati.** `tests/helpers/identity-sandbox.mjs` prepara per i test un Identity di
prova e poi cancella tutto. In ordine:

1. crea due database MongoDB temporanei (Identity e BFF), ognuno con un utente che vede solo il suo;
2. applica gli schemi e prepara gli account di prova;
3. avvia Identity su 127.0.0.1 con code RabbitMQ di un namespace temporaneo;
4. lancia i test;
5. alla fine ferma Identity e cancella database, utenti, code e file temporanei.

Lo usano `test-identity` e il nuovo `test-realtime`. Così i test non lasciano più account e
organizzatori di prova nel database del sito.

Test nuovi o riscritti:

- **limiti**: la finestra di un minuto contata da due copie del BFF insieme; 20 richieste nello
  stesso istante con limite 10, ne passano esattamente 10;
- **connessioni**: rinnovo e scadenza dei posti; 12 aperture nello stesso istante, entrano solo
  quelle ammesse; il massimo per persona vale anche se la connessione arriva a un'altra copia;
- **coda per copia**: un avviso arriva a tutte le copie, e solo alle pagine interessate; la vecchia
  coda comune sparisce; un avviso senza copie collegate non blocca chi lo pubblica;
- **guasti**: cade il collegamento con RabbitMQ o si ferma il consumatore, e le connessioni si
  chiudono, le API restano, la copia si ricollega e riceve di nuovo gli avvisi; MongoDB del BFF
  non ancora pronto all'avvio dà 503 sulle API ma non blocca la sessione, e quando arriva il BFF si
  riprende senza riavvio;
- **accessi**: le connessioni private usano account veri dell'Identity di prova (proprietario
  dell'ordine, permessi dell'organizzatore, origine del sito). Dopo l'uscita, le connessioni di
  tutte le copie si chiudono entro un minuto: ogni copia tiene la sessione in memoria al massimo un
  minuto.

Verifica del 10/12/2026: superati test unitari, lint, formattazione e tipi (`pnpm check`), 35 test di
Identity e del BFF, 6 del tempo reale, 16 di MongoDB, 9 di concorrenza, 33 del catalogo, 17 di
pubblicazione, mappa e avvisi di pagamenti e biglietti. Nel sito avviato: il setup crea l'utente e
lo schema `bff`, il container di Redis è tolto, la vecchia coda comune non c'è più e il BFF ha la
sua coda temporanea. Nel browser: la pagina di un evento si collega al tempo reale; un avviso
pubblicato su RabbitMQ per quell'evento fa rileggere i dati alla pagina da sola; registrazione di un
cliente, «I miei ordini» e uscita funzionano, e i contatori compaiono nel database `bff`.

**Correzione dopo la verifica (10/12/2026).** Dopo un riavvio di tutti i container, la pagina di un
evento diceva «Impossibile caricare gli ordini». Il motivo:

- quando Docker riavvia tutto da solo non rispetta l'ordine di partenza di `compose.yaml`, quindi
  il BFF è partito insieme a MongoDB, prima che fosse pronto;
- se il primo collegamento fallisce, il driver di MongoDB chiude il client e non riprova più: ogni
  richiesta successiva fallisce subito con «Topology is closed»;
- il BFF ignorava quell'errore, quindi restava acceso ma rispondeva 503 a ogni API.

Ora `apps/bff/src/gateway-store.ts` butta il client fallito e ne crea uno nuovo alla richiesta
successiva, un tentativo alla volta. Una volta collegato, cadute e cambi della copia principale li
gestisce il driver. Gli altri servizi su MongoDB (per ora Identity) non hanno il problema: se non si
collegano all'avvio si fermano, e Docker li riavvia finché ci riescono.

Verifica della correzione: il nuovo test (MongoDB raggiungibile solo dopo l'avvio del BFF) fallisce
con il codice di prima e passa con quello nuovo; 35 test di Identity e del BFF, 6 del tempo reale e
`pnpm check` superati. Sul sito avviato: fermati MongoDB e BFF e fatti ripartire con il BFF per
primo, il BFF è tornato pronto da solo in 15 secondi, senza riavvio del container.

## Passo 4a: Ticket su MongoDB (fatto)

Ticket ora usa MongoDB (database `tickets`, con utente proprio creato dal setup). Prisma e le
migrazioni di Ticket non ci sono più. Le raccolte, con regole e indici in
`services/tickets/src/mongo-schema.ts`:

- `tickets`: i biglietti. Un biglietto è Emesso finché il campo `entry` è vuoto, Utilizzato dopo
  l'ingresso. Del codice del QR si salvano solo l'impronta (per cercarlo) e una copia cifrata (per
  mostrarlo di nuovo al cliente), come in EventFlow;
- `events` e `staff`: copie locali di eventi e addetti, aggiornate dai messaggi (vedi sotto);
- `assignments`: gli addetti assegnati agli eventi (UC-STF-02), che prima stavano nel catalogo;
- `deliveries`: la coda delle email con i biglietti, con le stesse regole di prima (un invio alla
  volta per ordine, tentativi ripetuti, «DEAD» dopo l'ultimo);
- `outbox` e `inbox`, come negli altri servizi su MongoDB.

**Ingresso al varco (UC-ACS-03)** (`services/tickets/src/check-in.ts`). Controllo e marcatura
stanno in un'unica transazione di MongoDB. I controlli sono sempre gli stessi, nello stesso ordine:

1. l'addetto è attivo ed è assegnato all'evento;
2. l'evento è pubblicato e la finestra di ingresso è aperta;
3. il biglietto esiste ed è di quell'evento;
4. il biglietto non è ancora usato.

Se due addetti leggono insieme lo stesso biglietto, MongoDB lascia passare una sola scrittura. La
transazione dell'altro si ripete e trova il biglietto già usato: «Biglietto già utilizzato», con
ora e codice dell'addetto del primo ingresso. La verifica (UC-ACS-02) fa gli stessi controlli senza
scrivere niente.

**Esito «recuperato».** Il dispositivo dell'addetto sceglie un identificativo per ogni
registrazione (`requestId`). Se la risposta si perde e l'addetto preme «Ripeti la richiesta», parte
lo stesso identificativo: Ticket trova l'ingresso già registrato e restituisce l'esito originale,
segnato come «Esito recuperato». Un indice unico su `entry.requestId` impedisce che la stessa
richiesta segni due biglietti. Lo stesso identificativo usato per un altro biglietto o da un altro
addetto riceve un errore 409.

**Finestra di ingresso.** Va da `ADMISSION_LEAD_MINUTES` minuti prima dell'inizio (incluso) alla
fine dell'evento (esclusa). È un parametro di sistema: di base 120 minuti, si cambia nel file
`.env` accanto a `compose.yaml`. Gli istanti di inizio e fine sono assoluti, quindi valgono già nel
fuso orario del luogo. Ticket ricava da soli anche gli stati In corso e Concluso.

**Gare tra operazioni.** Due coppie di operazioni non devono incrociarsi:

- una revoca e un ingresso dello stesso addetto: tutte e due scrivono sul documento
  dell'assegnazione, quindi MongoDB le mette in fila. O l'ingresso arriva prima della revoca, o
  viene rifiutato con «non assegnato»;
- un'assegnazione e una disattivazione: tutte e due scrivono sul documento dell'addetto.

**Staff degli eventi (UC-STF-02).** Nell'area organizzatori ogni evento ha il pulsante «Staff
dell'evento». Il gestore vede gli assegnati e gli addetti attivi ancora da assegnare, e assegna o
revoca con un clic. Valgono le regole della traccia:

- si possono assegnare anche le bozze, ma l'addetto le vede solo dopo la pubblicazione;
- per gli eventi conclusi l'elenco si può solo consultare;
- il gestore vede e cambia solo il proprio organizzatore (`organizer_id` del token);
- quando Identity annuncia la disattivazione di un addetto, Ticket lo toglie dagli eventi non
  ancora conclusi (UC-STF-01, flusso 3b).

Le caselle di assegnazione nella scheda «Staff» non ci sono più: l'assegnazione parte dall'evento.

**Area dello staff (UC-ACS-01).** L'addetto vede «I tuoi eventi»: pubblicati o in corso, in ordine
di data, con lo stato dei varchi. «Controllo ingressi» apre verifica e registrazione, con il codice
scritto a mano o letto con la fotocamera. Gli orari sono nel fuso orario dell'evento. La scheda
«Eventi» del gestore non compare più all'addetto.

**Cliente.** Ogni biglietto mostra «Emesso» oppure «Utilizzato» con data e ora dell'ingresso.
L'ingresso manda anche un avviso in tempo reale per l'ordine del cliente, come già l'emissione dei
biglietti.

**Messaggi.** Ticket conosce eventi e addetti dai messaggi, senza leggere i database degli altri:

- il catalogo (il futuro servizio Event) pubblica ora `evento.creato`, `evento.modificato` e
  `evento.pubblicato` (`packages/event-contracts/src/events.ts`). Ogni messaggio porta lo stato
  completo dell'evento e una versione: un messaggio vecchio arrivato dopo uno nuovo non cambia
  nulla;
- gli addetti arrivano con i messaggi `addetto.*` di Identity, già pubblicati dal passo 2b.

**Dati di prima del passo 4a.** Eventi e addetti creati prima non erano mai stati annunciati. Due
annunci una tantum li portano a Ticket:

- il catalogo, all'avvio, annuncia gli eventi mai annunciati (colonna `announcedVersion`,
  migrazione `202612110001_event_announcements`, file `services/catalog/src/events/announce.ts`);
- Identity, all'installazione, annuncia gli addetti esistenti una volta sola. Lo segna nella
  raccolta `backfills` con il nome `passo-4a-addetti-a-ticket`.

Sul sito avviato sono arrivati tutti: 4 eventi e 38 addetti, gli stessi di Identity.

**Gateway.** Il BFF manda a Ticket `/api/v1/check-in/...` e
`/api/v1/organizations/{id}/events/{id}/staff`.

**Tolto perché escluso dalla traccia:**

- i rimborsi dei biglietti: la richiesta di rimborso dell'organizzatore, il pulsante nella scheda
  «Ordini» (ora si chiama solo «Ordini» e mostra gli ordini) e la coda RabbitMQ `ticket-refunds`.
  Ticket la cancella all'avvio: il Broker ha ora un elenco di consumatori dismessi
  (`retired`), le cui code si cancellano a ogni collegamento. Senza, la coda orfana avrebbe
  raccolto i messaggi `OrderRefunded.v1` e, una volta piena, RabbitMQ li avrebbe rifiutati anche
  al catalogo;
- la verifica senza connessione (check-in offline);
- le pagine di Ticket nella console operatore.

**Test.** Nuovo servizio `test-tickets` in `compose.yaml` (`docker compose run --rm test-tickets`).
Ogni file usa un database MongoDB temporaneo e code RabbitMQ separate, cancellati alla fine:

- `tests/tickets/check-in.integration.mjs` (6 test): 8 addetti sullo stesso biglietto, un solo
  ingresso; la stessa richiesta 5 volte insieme, un solo esito non recuperato; ordine dei controlli;
  addetto disattivato; revoca e ingresso nello stesso istante; confini della finestra e parametro
  `ADMISSION_LEAD_MINUTES`;
- `tests/tickets/assignments.integration.mjs` (7 test): assegnare e revocare, isolamento dei tenant,
  eventi conclusi solo da consultare, bozze visibili dopo la pubblicazione, ordine degli eventi
  dell'addetto, disattivazione, assegnazione e disattivazione nello stesso istante, versioni dei
  messaggi;
- `tests/tickets/issue.integration.mjs` (3 test): solo conferme valide di Booking emettono
  biglietti, una volta sola, anche in parallelo; coda delle email;
- `tests/tickets/http.integration.mjs` (1 test): il servizio intero, con messaggi da RabbitMQ e API
  con i token; all'avvio la vecchia coda `ticket-refunds` sparisce.

`test-concorrenza` esegue anche `check-in.integration.mjs`, ora su MongoDB. In Identity c'è un test
nuovo per l'annuncio una tantum degli addetti.

Verifica dell'11/12/2026: superati `pnpm check`, 17 test di Ticket, 14 di concorrenza, 36 di
Identity e del BFF, 6 del tempo reale, 16 di MongoDB, 46 del catalogo e della pubblicazione e i 3
test rimasti sugli ordini dell'organizzatore. Nel browser, su `http://localhost:8081`:

1. il gestore pubblica un evento che inizia entro un'ora e assegna l'addetto da «Staff
   dell'evento»;
2. il cliente compra un biglietto (pagamento simulato): «Emesso»;
3. l'addetto vede l'evento in «I tuoi eventi» con «Varchi aperti»; la verifica dice «Biglietto
   valido», la registrazione «Ingresso registrato», la seconda lettura «Biglietto già
   utilizzato»;
4. con una risposta persa simulata nella pagina, la schermata dice «Nessuna risposta» e «Ripeti la
   richiesta» porta a «Esito recuperato» con l'orario originale;
5. il cliente vede «Utilizzato» con data e ora; nel database ogni biglietto ha un solo ingresso.

## Passo 4b: Event su MongoDB

Il catalogo è diventato il servizio **Event** (`services/events`, database `events`, con utente
proprio creato dal setup). Il container `catalog` non c'è più, al suo posto c'è `events`. Le
raccolte, con regole e indici in `services/events/src/mongo-schema.ts`:

- `organizers`: copia della denominazione degli organizzatori, dai messaggi di Identity;
- `categories`: le categorie di evento (UC-ADM-02);
- `events`: gli eventi, con luogo, date, prezzi e stato della pubblicazione nello stesso documento;
- `layouts`: la disposizione dei posti, tenuta a parte perché può averne 20.000: così elenchi e
  ricerche non la leggono;
- `covers`: i dati delle locandine (i file restano nell'archivio S3);
- `publication_retries`: le richieste «riprova a pubblicare» già viste;
- `sales_orders`, `sales_payments`, `sales_refunds`: i dati delle statistiche, che passeranno ad
  Analytics con il passo 6;
- `backfills`: i lavori fatti una volta sola; `outbox` e `inbox`, come negli altri servizi.

**Stati dell'evento (UC-EVT-04).** Nel database si salva solo la pubblicazione. Bozza, Pubblicato,
In corso e Concluso li calcola `eventState` (`packages/event-contracts/src/events.ts`) da inizio e
fine, al momento della lettura. Non serve un programma che cambi gli stati a orario, e lo stato non
può restare indietro. Ticket usa la stessa funzione. Inizio e fine sono istanti assoluti, ricavati
dal fuso orario del luogo.

**Categorie di evento (UC-ADM-02).** Il setup ne crea otto, una volta sola: se l'amministratore ne
elimina una, non torna. Il nome è unico senza distinguere le maiuscole (indice unico). Una categoria
disattivata resta sugli eventi pubblicati, ma una bozza deve sceglierne un'altra. Si elimina solo se
nessun evento già pubblicato la usa. Gli eventi salvano l'id della categoria, non il nome: se il nome
cambia, cambia ovunque.

**Gara tra eliminazione e pubblicazione.** Le due operazioni scrivono tutte e due sul documento della
categoria, quindi MongoDB le mette in fila: o l'evento si pubblica e la categoria resta, o la
categoria sparisce e la pubblicazione viene rifiutata.

**Creare e modificare (UC-EVT-01, UC-EVT-02).** Una bozza si salva anche incompleta. Il luogo ora ha
un nome, e si può riprendere un luogo già usato. Cosa si può cambiare dipende dallo stato:

| Stato | Si può cambiare |
|---|---|
| Bozza (o pubblicazione rifiutata) | tutto |
| Pubblicato | descrizione, categoria di evento, locandina |
| In corso | descrizione, locandina |
| Concluso | niente |

La traccia permette anche titolo, date e luogo dopo la pubblicazione: arriva con il 4c, perché
Booking tiene una copia fissa di date, posti e prezzi.

**Pubblicare (UC-EVT-04).** Prima della conferma il sito mostra tutto quello che manca, con un
pulsante per andare a correggerlo, oppure il riepilogo. Avvisa se nessun addetto è assegnato e che
non si torna in Bozza. La conferma vale solo per la versione letta nel riepilogo: se intanto la
bozza è cambiata, si ripete. I posti si calcolano fuori dalla transazione, che accetta solo quella
stessa versione.

**Amministratore (UC-ADM-04).** L'area `/organizer/admin` ha tre schede: Organizzatori, Eventi e
Categorie. La ricerca copre gli eventi pubblicati, in corso e conclusi di tutti, mai le bozze. La
pagina di un organizzatore elenca i suoi eventi.

**Permessi.** Ruolo e organizzatore stanno nel token di Identity, e ogni servizio li controlla da
solo. Booking non chiede più al catalogo se una persona può vedere gli ordini: risponde anche se
Event è fermo.

**Trasferimento dei dati.** Il setup copia una volta sola organizzatori, eventi, locandine e
statistiche da PostgreSQL (`services/events/src/import-catalog.ts`). Gli id restano gli stessi, quindi
Booking, Payments e Ticket riconoscono gli eventi. Il vecchio database viene solo letto. Due dati non
c'erano e si ricavano così:

- la categoria degli eventi già pubblicati è «Altro» (il gestore la può cambiare);
- il nome del luogo è la prima parte dell'indirizzo, fino alla virgola.

Sul sito avviato sono passati 29 organizzatori, 5 eventi, 4 locandine e 3 ordini, gli stessi di
PostgreSQL. Prima del trasferimento non c'erano messaggi in attesa né pubblicazioni a metà.

**Tolto perché non chiesto dalla traccia, o perché lo fa già un altro servizio:** console operatore,
inviti, membri e registro del catalogo, «Apertura dei varchi» e «Chiusura dei varchi», la tabella
`StaffAssignment`. Le code RabbitMQ `catalog` e `catalog-refunds` le cancella Event all'avvio.

**Test.** Due servizi nuovi in `compose.yaml`, con database temporanei e code separate:

- `test-events` (51 test): categorie, bozze, pubblicazione, stati automatici, catalogo, ricerca
  dell'amministratore, isolamento tra organizzatori, locandine, statistiche, trasferimento;
- `test-pubblicazione` (13 test): Event e Booking insieme. Se Booking è fermo la pubblicazione aspetta
  e si completa al suo ritorno; messaggi persi o ripetuti non creano posti doppi.

Verifica del 12/12/2026: superati `pnpm check`, 51 test di Event, 13 di Event con Booking, 17 di
Ticket, 14 di concorrenza, 16 di MongoDB, 37 di Identity e del BFF, 6 del tempo reale. Delle suite di
Booking e Payments, mai lanciate per intero dopo il passaggio a Better Auth, resta un fallimento già
presente prima di questo passo: il database di Booking accetta ordini fino a 6 posti al prezzo
massimo, mentre la regola è 4 (l'API li rifiuta). Si corregge nel 4c, con il validatore nuovo.

Nel browser, su `http://localhost:8081`, è provato il sito pubblico: elenco, filtri, scheda
dell'evento con i posti liberi, un evento «In corso» e uno concluso, fuori dall'elenco ma leggibile.
**Da provare:** le aree del gestore e dell'amministratore.

## Passo 4c, parti 1 e 2: Reservation, Order e Payment

Il 4c è diviso in tre parti: prenotazioni e ordini, pagamenti, funzioni nuove. Le prime due sono
state fatte insieme: Order e Payment si parlano di continuo, e tenere Payment su PostgreSQL voleva
dire scrivere due volte lo stesso collegamento. Da qui **nessun servizio usa PostgreSQL**: il
container resta solo perché il setup ci legge i dati vecchi, e si toglie nel passo 5.

Booking non c'è più. Al suo posto ci sono due servizi, ognuno con il suo database:

| Servizio | Database | Cosa tiene |
|---|---|---|
| Reservation (`services/reservations`) | `reservations` | eventi in vendita (`sales`), piantine (`seat_maps`), posti (`seats`), contatori dei biglietti senza posto numerato (`stock`), prenotazioni (`reservations`) |
| Order (`services/orders`) | `orders` | ordini (`orders`), pagamenti arrivati troppo tardi (`late_payments`) |
| Payment (`services/payments`) | `payments` | tentativi di pagamento (`attempts`), un documento di controllo per ordine (`orders`), notifiche di Stripe (`webhooks`), pagamenti simulati (`fake_payments`) |

Regole e indici sono nei file `mongo-schema.ts` di ogni servizio.

**Stati (quelli della traccia).**

| Oggetto | Stati |
|---|---|
| Prenotazione | Attiva, In pagamento, Convertita in acquisto, Scaduta, Annullata |
| Posto | Libero, Riservato, Venduto |
| Ordine | In attesa di pagamento, Pagato, Completato, Annullato |

**Il percorso dell'acquisto.** Order fa la regia:

1. Il cliente sceglie i posti, oppure solo quanti biglietti vuole per categoria. Reservation li
   riserva per 10 minuti.
2. «Vai al pagamento»: Order chiede a Reservation di bloccare la prenotazione (In pagamento), salva
   l'ordine (In attesa) e chiede a Payment di aprire il pagamento. Sono chiamate REST.
3. Payment pubblica l'esito (`pagamento.esito`). Order lo comunica a Reservation e aggiorna l'ordine.
4. Se è accettato, i posti diventano Venduti e l'ordine Pagato, con importo lordo, aliquota,
   commissione e ricavo netto (`ordine.pagato`).
5. Ticket emette i biglietti (`biglietti.emessi`) e l'ordine diventa Completato (`ordine.completato`).

Ogni passo si può ripetere. Se la richiesta si interrompe a metà, la stessa richiesta riprende da
dove si era fermata; se nessuno la rifà, la prenotazione scade da sola.

**Due scadenze diverse.** La prenotazione dura 10 minuti e quella scadenza non cambia mai. Quando
parte il pagamento c'è un secondo limite: 10 minuti per avere l'esito (all'inizio erano 2). In quel
tempo i posti restano riservati anche se i 10 minuti della prenotazione finiscono. Il cliente può pagare
nei primi 9:45.

| Cosa succede | Ordine | Prenotazione |
|---|---|---|
| Pagamento rifiutato, 10 minuti non ancora passati | Annullato | torna Attiva con la stessa scadenza: si riprova con un ordine nuovo |
| Pagamento rifiutato, 10 minuti passati | Annullato | Scaduta, posti liberi |
| Il provider non apre il pagamento entro 8 secondi | Annullato (`PAGAMENTO_NON_AVVIATO`) | torna Attiva con la stessa scadenza |
| Nessun esito in 10 minuti | Annullato | Scaduta, posti liberi |
| Esito positivo dopo l'annullamento | resta Annullato | resta Scaduta; il pagamento si registra in `late_payments` |

**Chi decide tra «venduta» e «scaduta».** Decide il documento della prenotazione: il suo stato cambia
una volta sola, e i posti cambiano nella stessa transazione. Order si adegua a quella decisione. Per
questo ordine e posti raccontano sempre la stessa storia, anche se conferma e scadenza arrivano
nello stesso istante.

**Niente vendite doppie.** Ogni posto è un documento. Riservarlo significa cambiarlo da Libero a
Riservato, tutti i posti scelti in un'unica transazione: se ne manca uno non se ne riserva nessuno.
«Una sola prenotazione attiva per cliente ed evento» è un indice unico del database.

**Scelta per quantità (UC-ACQ-01).** È nuova: prima si potevano solo scegliere i posti uno a uno. Il
sistema cerca posti vicini partendo da un punto casuale, così tanti clienti insieme non si contendono
gli stessi posti.

**Parametri di sistema.** Si cambiano nel file `.env` accanto a `compose.yaml`:

| Variabile | Valore iniziale | Cosa regola |
|---|---|---|
| `RESERVATION_MINUTES` | 10 | durata della prenotazione |
| `MAX_TICKETS_PER_RESERVATION` | 4 | biglietti per prenotazione, contando tutte le categorie |
| `PAYMENT_WAIT_SECONDS` | 600 | attesa dell'esito del pagamento: per quanto i posti restano riservati |
| `COMMISSION_PERCENT` | 5 | aliquota iniziale della commissione: conta solo al primo avvio, poi la cambia l'amministratore dal sito |

**Payment.** C'è un solo tentativo per ordine. Lo stato vero è quello del provider: le notifiche di
Stripe servono solo a svegliare il controllo, che poi rilegge il pagamento da Stripe. Se l'ordine si
annulla, il pagamento si chiude anche presso Stripe. Il pagamento simulato segue le stesse regole.

**Tolto, perché la traccia lo esclude o non lo chiede:** rimborsi automatici con le loro code, console
operatore di Booking e Payments, script `reconcile-payment`, Prisma e le migrazioni dei due servizi.
Le vecchie code RabbitMQ (`booking`, `booking-refunds`, `payment-refunds` e simili) si cancellano da
sole all'avvio.

**Trasferimento dei dati.** Il setup copia una volta sola eventi in vendita, prenotazioni, ordini e
pagamenti da PostgreSQL (`import-booking.ts` in Reservation e in Order, `import-payments.ts` in
Payment). Gli id restano gli stessi. Il vecchio database viene solo letto. Gli ordini già pagati
ricevono la commissione del 5%, che prima non esisteva. Sul sito avviato sono passati 4 eventi con
1.450 posti, 5 prenotazioni, 4 ordini e 4 pagamenti, gli stessi di PostgreSQL.

**Corretto: errori 503 casuali.** Provando il sito, una pagina ha risposto «Service unavailable»
senza motivo. Il gateway tiene aperti i collegamenti verso gli altri servizi; un servizio li chiude
dopo circa 6 secondi fermi, e se il gateway ne riusava uno proprio in quel momento la richiesta cadeva.
Nella prova mirata succedeva 63 volte su 600. Ora li chiude prima il gateway: 0 su 600. Inoltre il
gateway scrive nei log ogni collegamento fallito (`gateway_error`). Il difetto c'era già prima di
questo passo.

**Scelte da sapere all'esame:**

- sospendere le vendite ferma le prenotazioni nuove, non quelle già fatte;
- l'ora che conta è quella del servizio, mai quella del browser;
- la commissione si arrotonda al centesimo più vicino;
- dopo un rifiuto si riprova con un ordine nuovo sulla stessa prenotazione, anche con Stripe;
- quando cambiano data, luogo o prezzo il cliente deve confermare di nuovo: vedi la parte 3.

**Revisione separata, prima del commit.** Quattro revisori hanno letto le modifiche senza poterle
toccare. Nessuna vendita doppia e nessuna vendita oltre la capienza. I difetti veri sono stati
corretti, quelli dei servizi con un test ciascuno:

- *Pagato ma senza biglietti.* Un pagamento dell'ultimo secondo poteva arrivare a posti già liberati.
  Ora si può pagare fino a 15 secondi prima che i posti tornino liberi (`PAYMENT_CLOSING_MARGIN_MS` in
  Order). In quei 15 secondi Payment chiude il pagamento presso il provider e l'ultimo esito ha il
  tempo di arrivare. Il tempo massimo di attesa non cambia.
- *Rifiuto annunciato troppo presto.* Se Stripe non riesce a chiudere un pagamento rifiutato, non si
  annuncia nessun esito finché la chiusura non è certa.
- *Ordini fermi «In attesa» per sempre.* Se Order si ferma a metà, ogni 30 secondi un controllo
  (`stale-orders.ts`) chiude gli ordini rimasti indietro da oltre 2 minuti.
- *Due richieste insieme sullo stesso ordine*, una riuscita e una fallita: l'ordine resta coerente.
- *Importo rifiutato da Payment*: il cliente ora legge il motivo.
- *Falso «esauriti»* quando i posti erano solo di una prenotazione già scaduta, e *settori con lo stesso
  nome* confusi nella scelta per quantità.
- *Pagine del cliente.* Un solo aggiornamento fallito in sottofondo faceva sparire quello che c'era a
  schermo, per esempio il QR aperto al varco. Ora i dati restano, con un avviso. Se la richiesta di
  pagamento fallisce, il pulsante «Paga» si riattiva. Un pagamento riuscito dopo l'annullamento
  compare nella pagina già aperta.
- *Limite di pagine aperte in tempo reale*: valeva per tutti i visitatori insieme, ora per ciascuno.

**Limiti da conoscere:**

- *Messaggi.* Se un servizio è spento, i messaggi per lui aspettano in coda. Se invece è acceso ma per
  circa 13 minuti non riesce a elaborarne uno, il messaggio passa nella coda degli scarti (`.dlq`) e
  va guardato a mano.
- *Trasferimento dei dati.* È pensato per un sito fermo: un pagamento aperto, un rimborso in corso o un
  evento in pubblicazione durante l'aggiornamento non vengono ripresi, e gli ordini rimborsati non
  si copiano. Sul sito avviato non c'era nessuno di questi casi. Parte da un sito già aggiornato al
  passo 4b: su un PC nuovo, o con una versione più vecchia, conviene un'installazione pulita.

**Test.** C'è un servizio nuovo in `compose.yaml`, `test-acquisto` (82 test): prenotazioni, Timer,
ordini, pagamento simulato, Stripe contro un finto Stripe, e il percorso completo con i servizi veri
insieme. `test-concorrenza` ora prova Reservation su MongoDB.

Verifica del 13/12/2026: superati `pnpm check`, 82 test dell'acquisto, 14 di concorrenza, 49 di
Event, 12 di Event con Reservation, 17 di Ticket, 16 di MongoDB, 35 di Identity e del BFF, 6 del
tempo reale. Nel browser, su `http://localhost:8081`: registrazione, scelta per quantità e per posto,
pagamento rifiutato e ripreso, pagamento lasciato scadere, acquisto completo con il biglietto,
elaborazione lunga con esito tardivo. Con un servizio fermato apposta: il QR resta a schermo e il
pagamento si può ripetere.
**Da provare:** Stripe con le chiavi di test vere.

## Passo 4c, parte 3: commissione, ordini e modifiche dopo la pubblicazione

**Modificare un evento già in vendita (UC-EVT-02, UC-EVT-03).** È la parte più delicata, perché i dati
stanno in due servizi: Event è l'autore di date, luogo e prezzi, Reservation ha i posti e sa quali sono
occupati. Nessuno dei due può decidere da solo. Quindi si parlano con i messaggi:

1. Il gestore salva. Event non mostra ancora niente di nuovo: segna la modifica «in attesa» e manda a
   Reservation `SaleChangeRequested`.
2. Reservation, in un'unica transazione, controlla i posti e applica tutto oppure niente.
3. Se va bene risponde `SaleChanged`: solo ora Event aggiorna la pagina pubblica. Altrimenti risponde
   `SaleChangeRefused` con l'elenco dei posti che lo impediscono, e restano validi i dati di prima.

Si fa una modifica alla volta. Di solito bastano pochi istanti; se Reservation è spento la modifica
aspetta e si completa al suo ritorno. Se una risposta si perde, dopo 15 minuti Event ripete la domanda
(`stale-changes.ts`). Reservation decide ogni modifica una volta sola, quindi ridà la stessa risposta.

| Cosa si cambia | Regola |
|---|---|
| Titolo | insieme agli altri dati, quando Reservation conferma |
| Data e luogo | con conferma, dopo aver visto il prima e il dopo; mai un inizio nel passato |
| Prezzo | vale per le prenotazioni successive: chi ha già prenotato paga quello che ha visto |
| Posti | quelli riservati o venduti devono restare dove sono, con la stessa categoria |
| Categoria con biglietti | non si elimina: si chiudono le sue vendite |
| Evento In corso | titolo, date e luogo bloccati |
| Evento Concluso | sola lettura |

**Il cliente conferma le variazioni (UC-ACQ-01 5d, UC-ACQ-03 4b).** Quando prenota, il sito manda anche
la data, il luogo e il totale che il cliente ha davanti. Se non sono più quelli, Reservation rifiuta
(`EVENT_CHANGED`, `PRICE_CHANGED`) e la pagina mostra il prima e l'adesso. Lo stesso controllo si ripete
prima del pagamento. La scadenza della prenotazione non si allunga.

**Commissione con storico (UC-ADM-03).** Lo storico è una raccolta di Order in cui si può solo
aggiungere: ogni riga ha aliquota, data e amministratore. L'aliquota in vigore è l'ultima riga. Un
ordine prende quella in vigore quando il pagamento è stato confermato, e se la tiene per sempre. Se due amministratori la
cambiano insieme, il secondo riceve un avviso e ricontrolla.

**Ordini e biglietti (UC-REP-01).** Nomi ed email sono cifrati nel database, quindi la ricerca non si può
fare con una query: Order li decifra e confronta. I biglietti li mostra Ticket, perché sono suoi.

**Biglietti gratuiti.** Un prezzo può essere 0. Se il totale è 0, Payment accetta subito senza chiamare
il provider: Stripe non apre pagamenti da 0 €.

**Scelte da sapere all'esame:**

- *perché non c'è `prezzi.aggiornati`*: l'elenco iniziale dei messaggi lo prevedeva da Reservation, ma i
  prezzi li scrive già Event. Riceverebbe indietro quello che ha appena deciso;
- i campi nuovi dei documenti sono facoltativi: gli eventi già in vendita continuano a funzionare
  senza un trasferimento. Per loro Reservation non conosce il luogo, e il sito lo legge da Event;
- il periodo di vendita di una categoria è facoltativo e sta sempre dentro quello generale.

**Revisione separata, prima del commit.** Un revisore ha letto le modifiche senza poterle toccare.
Nessuna vendita oltre la capienza, nessun problema di permessi. Corretti, quelli dei servizi con un
test quando il caso si può ripetere:

- *Modifica in attesa per sempre*, se il messaggio finiva tra gli scarti: ora la domanda si ripete.
- *Posto scelto che passa a una categoria più cara*: il cliente vedeva cambiare solo il totale, ora
  riceve l'avviso e deve confermare.
- *Modifica elaborata in ritardo, a evento già iniziato*: ora Reservation la rifiuta.
- *Conferma chiesta due volte* dopo un pagamento rifiutato.
- *Pagina della vendita letta a metà di una modifica* e *posti riservati sotto zero*: tutte le letture
  usano la stessa fotografia del database.
- *Aliquota*: contava quando Order elaborava il messaggio, ora quando il pagamento è confermato.

**Limiti da conoscere:**

- se si rinomina una categoria dopo averne venduto dei biglietti, quelli già emessi tengono il nome
  vecchio, e nel filtro dei biglietti compaiono tutti e due i nomi;
- l'aggiornamento a questa versione va fatto senza pubblicazioni in corso: un messaggio di messa in
  vendita partito dalla versione vecchia non ha il luogo e viene scartato;
- su una vendita più vecchia di questo passo, la prima modifica può far chiedere una conferma in più a
  chi ha la pagina già aperta.

**Test.** Nuovi: modifica della vendita (`tests/reservations/change`), modifica vista da Event
(`tests/events/changes`), commissione (`tests/orders/commission`), elenco dei biglietti
(`tests/tickets/event-tickets`). In più, modifica e prenotazione nello stesso istante dentro
`test-concorrenza`.

Verifica del 13/12/2026: superati `pnpm check`, 103 test dell'acquisto, 15 di concorrenza, 56 di
Event, 13 di Event con Reservation, 18 di Ticket, 16 di MongoDB, 35 di Identity e del BFF, 6 del tempo
reale. Nel browser, su un ambiente separato: aliquota uguale, cambiata e storico; cambio di luogo, data e
prezzo; chiusura delle vendite di una categoria; eliminazione bloccata e modifica rifiutata perché un
cliente aveva appena prenotato; ricerca degli ordini e biglietti emessi; avviso al cliente prima di
prenotare e prima di pagare; biglietto gratuito. Sul sito `http://localhost:8081`: acquisto su un evento
messo in vendita prima di questo passo.
**Da provare:** Stripe con le chiavi di test vere.

## Passo 6a: Analytics (fatto)

I cruscotti stanno in un servizio a sé, `analytics`, con il suo database. Event non calcola più le
statistiche. Il passo 5 è saltato: PostgreSQL resta come copia di sicurezza.

**Da dove arrivano i dati.** Analytics non legge i database degli altri: ascolta i messaggi e tiene
la sua copia. `evento.creato`, `evento.modificato` e `evento.pubblicato` (salva solo gli eventi
pubblicati; `evento.*` ora porta anche la capienza), `organizzatore.registrato` e
`organizzatore.modificato`, `ordine.completato`, `ingresso.registrato`. Quest'ultimo è nuovo: Ticket
lo pubblica nella stessa transazione dell'ingresso, una volta sola per biglietto.

**Indirizzi.** `GET /api/v1/organizations/{id}/statistics` passa da Event ad Analytics. Nuovi, solo
per l'amministratore: `GET /api/v1/admin/reports/platform`, `/sales` ed `/events/{id}`.

**Dati di prima.** Il setup, una volta sola (`scripts/analytics-backfill.mjs`), copia in Analytics
organizzatori, eventi pubblicati, ordini completati e ingressi. È l'unico punto che legge i database
di più servizi: gira all'installazione con la password di amministrazione, non fa parte dei servizi.

**Aggiornare un sito già acceso.** Prima si ferma, poi si riavvia:
`docker compose stop` e `docker compose up -d --build --remove-orphans`. Va fermato perché il
Ticket di prima non annuncia gli ingressi: quelli registrati dopo la copia andrebbero persi. Al
riavvio il container `secrets` aggiunge le chiavi nuove; il setup crea il database e la coda di
Analytics e poi copia i dati. La vecchia coda `statistics` la tolgono Event e Analytics.

## Passo 6b: Notification (fatto)

Le email stanno in un servizio a sé, `notification`, con il suo database. Ticket non spedisce più.

**Conferma d'acquisto** (UC-ACQ-03, 9a). Parte da `ordine.completato`, cioè quando i biglietti sono
già emessi. Prima partiva da Ticket, all'emissione. Notification chiede a Order l'email di chi ha
comprato.

**Avvisi di variazione** (UC-EVT-02, 3a e 8a). Valgono solo per data, ora e luogo di un evento
pubblicato. Titolo, descrizione, prezzi e posti non si avvisano.

1. Event applica la modifica (dopo il controllo dei posti di Reservation) e mette in
   `evento.modificato` i valori di prima e quelli nuovi.
2. Notification chiede a Reservation chi ha una prenotazione attiva, un pagamento in corso o un
   biglietto, e a Identity le loro email.
3. Spedisce un'email per cliente, con tre ripetizioni se la posta non risponde. Se non rispondono
   Reservation o Identity insiste per circa 40 minuti. Un avviso che parte in ritardo riporta
   sempre i dati più recenti.
4. Pubblica `avvisi.esito` (tutti, solo in parte, nessuno). Event lo salva e l'organizzatore lo vede
   sulla scheda dell'evento. La modifica resta salvata in ogni caso.

**Chiamate nuove tra servizi**, da aggiungere al diagramma: Notification → Order, → Reservation,
→ Identity. Usano un gettone di servizio; il gateway non le inoltra. Sono chiamate e non messaggi
perché le email dei clienti non devono girare su RabbitMQ né restare copiate in più database: in
Notification l'indirizzo resta scritto solo finché l'avviso è da spedire.

**Dati di prima.** Il setup, una volta sola (`scripts/notification-backfill.mjs`), copia la coda
email di Ticket in Notification: quelle sospese partono, quelle già spedite non si ripetono. Gli
altri ordini già completati si segnano come gestiti: non ricevono una seconda conferma. La coda di
Notification si crea nel setup, prima che partano i servizi.

## Passo 7c: pagina pubblica e biglietti personalizzati

Stanno in Event, senza servizio nuovo: sono contenuto del catalogo e le immagini passano già da lì.
Tre raccolte nuove nel database di Event.

| Raccolta | Contenuto |
|---|---|
| `organizer_pages` | la pagina pubblica (un documento per organizzatore): nome visualizzato, descrizione, colori, recapiti, logo e testata |
| `ticket_templates` | il modello dei biglietti (logo, colore, testo) |
| `organizer_images` | i dati delle immagini caricate; il file sta nell'archivio S3 come le locandine |

**Immagini.** Passano dagli stessi controlli delle locandine (formato vero, dimensione, decodifica,
nuova codifica in WebP senza metadati). Ogni immagine ha uno scopo (logo, testata, logo dei
biglietti) e la pagina usa solo immagini dello stesso organizzatore e dello scopo giusto: altrimenti
risponde 422 e dice quale campo correggere. Quelle caricate e mai usate si tolgono, al
prossimo caricamento o salvataggio, se hanno più di un'ora; un organizzatore ne tiene al massimo 20.
Il nome sul biglietto è quello registrato in Identity, non il nome visualizzato della pagina.

**Biglietto.** Il sito legge il modello quando si apre la versione stampabile: nessun messaggio e
nessuna copia in Ticket. La fascia sta in cima; QR e codice restano su fondo bianco. Il colore del
testo sulla fascia è bianco o nero, scelto per avere almeno 4,5 : 1 di contrasto.

**Rotte.** Del gestore: `/organizations/{id}/page`, `/ticket-template`, `/images/{kind}`. Pubbliche:
`/organizers/{id}/page`, `/organizers/{id}/ticket-template`, `/organizer-images/{id}`.

## Passo 7b: il servizio Review

Le recensioni stanno in un servizio a sé, `reviews`, con il suo database e il suo utente MongoDB.
Non chiama nessuno: sa tutto dai messaggi. Si iscrive nel broker (exchange topic) solo a
`evento.*` e `ingresso.registrato`; il filtro lo fa RabbitMQ con le chiavi di instradamento, quindi
ordini, pagamenti e prenotazioni non arrivano nemmeno alla sua coda.

| Raccolta | Contenuto |
|---|---|
| `events` | titolo, inizio e fine degli eventi pubblicati (da `evento.pubblicato` e `evento.modificato`); «Concluso» si calcola con `eventState`, come in Event e Ticket |
| `attendances` | un documento per biglietto usato: evento e cliente (da `ingresso.registrato`) |
| `reviews` | la recensione; indice unico su evento e cliente |
| `ratings` | numero e somma dei voti di ogni evento, aggiornati con `$inc` nella stessa transazione della recensione |

**Una recensione per cliente.** Il controllo «già recensito» e il salvataggio stanno in una sola
transazione; l'indice unico è l'ultima difesa. Se due richieste arrivano insieme, una salva e le
altre ricevono la recensione già pubblicata (risposta 200 invece di 201), senza toccare la media.

**Il messaggio degli ingressi** ora porta `customerId` (chi ha comprato il biglietto). I biglietti
restano al portatore: serve solo a sapere chi può recensire.

**Dati di prima.** Il setup, una volta sola (`scripts/reviews-backfill.mjs`), copia in Review gli
eventi già pubblicati e gli ingressi già registrati: senza, chi è già entrato a un evento non
potrebbe mai recensirlo, perché il messaggio d'ingresso non gli è mai arrivato. La coda di Review
si crea nel setup, prima che partano i servizi.

**Aggiornare un sito già acceso.** `docker compose stop` e poi
`docker compose up -d --build --remove-orphans`. Il container `secrets` aggiunge le chiavi nuove.

## Prossimi passi

Ogni servizio si riscrive una volta sola: passaggio a MongoDB e allineamento alla traccia insieme.

- **5.** Via PostgreSQL e Prisma: saltato per ora.
- **7.** Le Could che mancano. **8.** DevOps (Dockerfile per servizio: fatto nel passo 8a;
  Kubernetes, Jenkinsfile), anche in parallelo dopo il 4c.

## Da controllare

- **Resti fermi fino al passo 5.** Il container di PostgreSQL con tutti i vecchi database (`booking`,
  `payments`, `tickets`, `catalog`): li legge solo il setup, per il trasferimento.
- **Utenti MongoDB `catalog` e `booking`.** Li aveva creati il passo 1 e non servono: i servizi usano
  `events`, `reservations` e `orders`. Vedono solo database vuoti. In `events` restano anche le vecchie
  raccolte `sales_*`, che nessuno legge più.
- **CPU delle VM: controllata.** MongoDB dalla 5.0 in poi richiede le istruzioni AVX sui
  processori x86. Sulle VM del dipartimento `grep -c avx /proc/cpuinfo` dà 4: MongoDB 8 parte.
- **Sviluppo senza Docker.** `infra/compose/compose.yaml` e `scripts/local-env.mjs` (per
  `pnpm dev`) non hanno ancora MongoDB, e Keycloak non c'è più: senza Docker il login non funziona.
  Redis è già tolto anche da lì. Si sistemano aggiungendo MongoDB all'infrastruttura di sviluppo,
  con `IDENTITY_MONGODB_URL` e `BFF_MONGODB_URL`.
- **Volume `redis-data`.** Dopo il passo 3 nessun container lo usa. Si può cancellare con
  `docker volume rm saes-mongodb_redis-data`.
- **Google.** L'indirizzo di ritorno da registrare nella console di Google è cambiato: ora è
  `<SITE_URL>/api/v1/identity/callback/google` (vedi `docs/GOOGLE.md`). Va aggiunto per ogni
  indirizzo da cui si apre il sito (VM, tunnel).
- **End-to-end con il browser** (`tests/e2e`). Erano già fermi prima della migrazione: cercano i
  testi russi di EventFlow, tradotti in Fase 0. Ora usano anche la pagina di Keycloak. Vanno
  riscritti per i testi italiani e per la pagina `/accedi`. Nel passo 4a sono stati tolti quelli
  dei rimborsi e del vecchio varco (`refunds.test.mjs`, `check-in.test.mjs`): il varco nuovo va
  coperto quando si riscrivono.

## Passo 7d: completamenti dei requisiti Should e Could

**Staff.** Il messaggio `evento.pubblicato` e `evento.modificato` porta anche il nome del luogo
(`venueName`, facoltativo). Ticket lo copia e lo mostra nell'area dello staff. Gli eventi già copiati
in Ticket prima di questo passo restano senza nome del luogo fino alla prossima modifica dell’evento: il sito mostra solo
l’indirizzo. L'elenco degli eventi assegnati a un addetto ora è una sola interrogazione con `$lookup`
(solo eventi Pubblicati non ancora finiti, al massimo 200): prima si leggevano le ultime 200
assegnazioni e gli eventi attuali potevano restare fuori.

**Bozza parziale (UC-EVT-01, 3a).** Nuova rotta `PUT .../events/{eventId}/draft-configuration`. Salva
nell'evento il campo `draftConfiguration`: gli stessi dati della configurazione, ognuno controllato
solo se c'è, e i confronti (fine dopo inizio, vendita dentro l'evento) solo tra i dati presenti. Non
contiene la mappa dei posti. Si usa solo finché l'evento non ha la configurazione completa:
con `configuration` già salvata risponde 409 `EVENT_CONFIGURED`, così una bozza parziale non può
cancellare posti e prezzi. La pubblicazione continua a pretendere la configurazione completa. Il
modulo dell'organizzatore riparte dalla bozza parziale.

**Luogo e mappa (UC-EVT-01, 3b; UC-EVT-05, 3a).** L'elenco dei luoghi dice anche da quale evento
copiare (`sourceEventId`, l'ultimo fatto in quel luogo). Scegliendo un luogo il modulo copia la
mappa di quell'evento; i posti che avevano una categoria assente nel nuovo evento si disattivano (non sono prenotabili
finché non li si assegna a una categoria, UC-EVT-05 7a) e il modulo lo dice. **Non fatto:** salvare la
mappa del luogo da sola, senza un evento (UC-EVT-05, flusso principale e 5a). La mappa resta dentro
l’evento. Il requisito UC-EVT-05 resta quindi aperto nel piano; se serve la raccolta a sé è DA
DECIDERE.

**Google (UC-ACC-03, 5b).** Better Auth non collega più da solo un account Google a un account già
esistente (`disableImplicitLinking`). Se l'email coincide, Identity torna con `account_not_linked`:
il sito porta alla pagina di accesso con la password e poi a `/collega-google`, dove il cliente
conferma (`/link-social`) o annulla (la sessione resta valida, Google non si collega). Con un
account nuovo, o già collegato, non cambia nulla. **Non provato con Google vero:** i test coprono il
riconoscimento dell'errore e la pagina; il giro completo con Google lo deve provare l'utente. Il
codice d’errore nel reindirizzamento è `account_not_linked`, letto dal codice di Better Auth
(1.7.30).

**Cliente.** Il periodo di vendita di ogni categoria si vede nel dettaglio dell'evento e nella
scelta delle quantità. Se alla conferma alcuni posti sono stati presi da altri, il sito li nomina e
tiene gli altri scelti (UC-ACQ-02, 5a). Nel cruscotto dell'organizzatore la tabella per evento mostra
i biglietti venduti nel periodo scelto (UC-REP-02). Dalla ricerca dell'amministratore il nome
dell'organizzatore apre la sua scheda con i suoi eventi.

## Passo 7e: architettura

**Circuit Breaker.** `packages/service-runtime/src/circuit-breaker.ts`. Stati Closed, Open e
Half-Open; soglia 5 guasti di fila, attesa 10 secondi, una sola chiamata di prova (valori iniziali,
non misurati). Un 4xx non è un guasto, e nemmeno un 503 risposto dal servizio (è vivo e dice che dipende da altro). Lo usano Order (Reservation e Payment), Notification (Order,
Reservation, Identity) e il gateway (`apps/bff/src/guarded-fetch.ts`, un circuito per servizio e per
copia). Con il circuito aperto il gateway e Order rispondono 503 subito; Notification fa tornare in
coda il messaggio. Provato con test unitari (stati, prova unica, 4xx, 5xx, gateway). Provato anche sul sito in esecuzione (16/12): con Event fermato le prime 5 richieste al gateway
rispondono 503 dopo circa 3 secondi ciascuna, dalla sesta in 5 millisecondi; riavviato Event, dopo
circa 20 secondi risponde di nuovo 200. Non provato: Order verso Reservation e Payment, Notification.

**Nomi dei messaggi.** I nove messaggi in inglese sono ora in italiano: `vendita.attivazione-richiesta`,
`vendita.attivata`, `vendita.attivazione-fallita`, `vendita.disponibilita-richiesta`,
`vendita.disponibilita-cambiata`, `vendita.modifica-richiesta`, `vendita.modificata`,
`vendita.modifica-rifiutata`, `dati.invalidati`. Il controllo sul formato del nome ora ammette il
trattino. I messaggi con il nome vecchio ancora in coda al momento del cambio non vengono più
riconosciuti: si cambia a code vuote (e con la coda vuota, in `docker compose up -d`, non resta nulla).

**Contratti.** Aggiunti `/internal/events/{eventId}/holders` (Reservation) e
`/internal/users/contacts` (Identity). Gli indirizzi `/internal` di Identity non entrano nel contratto
pubblico (il generatore li filtra, come per gli altri servizi).

**Diagrammi.** In `docs/architettura/`: `componenti` e `acquisto` (sorgente PlantUML e PNG),
partiti da quelli disegnati nell'altra sessione e aggiornati (Review, PWA, Circuit Breaker, nomi nuovi).

**Non fatto.** Il nome «eventflow» nei pacchetti e nelle variabili `EVENTFLOW_*` (1224 occorrenze in
408 file, anche nei nomi dei destinatari dei token tra servizi): resta da fare con un cambio unico,
perché il solo scambio di testo romperebbe pacchetti e dati già creati. Le risposte 204 alle
eliminazioni (due indirizzi): l'assegnazione dello staff restituisce l'elenco aggiornato e la pagina lo
usa, quindi il cambio tocca anche gateway e pagine.

## Modifiche proposte dal collega (23/12)

Salvatore ha proposto quattro modifiche con una patch, per allineare il codice alle versioni nuove dei
documenti (Requirements Document v4 e Architecture Document v6, che in questa cartella non ci sono).
Sono state controllate, applicate e completate.

**1. Recupero di un ingresso.** Se la risposta si perde, l'addetto ripete la richiesta e ritrova
l'esito. Ora vale solo se è ancora attivo e assegnato all'evento: chi è stato revocato non legge più
nulla. Aggiunto rispetto alla patch: il controllo che l'addetto sia attivo, perché le assegnazioni degli
eventi conclusi restano anche dopo la disattivazione.

**2. Attesa del pagamento da 2 a 10 minuti.** Con Stripe il cliente deve scrivere la carta e a volte
confermare con la banca: 1 minuto e 45 era poco. È un parametro (`PAYMENT_WAIT_SECONDS`) e la traccia
non dà un numero. Il prezzo da pagare: chi avvia il pagamento all'ultimo momento e poi non paga tiene
fermi i posti fino a 20 minuti in tutto. Aggiunto: l'«elaborazione lunga» del pagamento simulato passa da
3 a 11 minuti, altrimenti finiva prima del limite e non mostrava più un esito tardivo.

**3. Più nomi per il sito.** `PUBLIC_ORIGINS` elenca gli indirizzi ammessi in BFF e Identity. Aggiunto:
il gateway rimandava comunque ogni altro nome a `SITE_URL`, e Docker Compose non passava la variabile.

**4. Pagamento non avviato.** Se il provider non apre il pagamento entro 8 secondi l'ordine si annulla
e la prenotazione torna Attiva. Prima restava in attesa fino al limite. Provando con Stripe
irraggiungibile la patch impiegava 21,5 secondi, perciò sono stati corretti due punti:

- il limite di 8 secondi della libreria di Stripe partiva solo a connessione aperta. Ora vale per tutta
  la richiesta, e la creazione usa solo il tempo che resta contando anche la coda;
- le cinque corsie ripartivano insieme, quindi un pagamento arrivato un attimo dopo aspettava quello
  lento, anche con il metodo simulato. Ora sono indipendenti.

Risultato: 8,4 secondi da solo, da 8,4 a 9,2 con otto acquisti insieme; un pagamento simulato nello stesso
momento si completa in 2,1 secondi. Il circuito verso il provider usa la stessa regola degli altri (5
guasti, 10 secondi) e non 3 guasti come nella patch.

**Da provare a mano.** Il ritorno da Google con più nomi (serve il client di Google vero) e un pagamento
con le chiavi di prova di Stripe, perché è cambiato il modo in cui la libreria apre le connessioni.
