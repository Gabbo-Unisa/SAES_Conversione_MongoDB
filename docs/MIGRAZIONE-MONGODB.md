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

Il primo comando costruisce l'immagine e avvia tutto; `--remove-orphans` toglie i container dei
servizi che non ci sono più (per esempio Redis). Il secondo lancia i test di MongoDB, il terzo
quelli di Identity e del login nel BFF, il quarto quelli del tempo reale con più copie del BFF.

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
- **Avvisi senza garanzia di consegna.** `RealtimeInvalidated.v1` ora non ha più una coda durevole.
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

## Prossimi passi

Ogni servizio si riscrive una volta sola: passaggio a MongoDB e allineamento alla traccia insieme.

- **4a. Ticket.** Ingresso al varco con controllo e marcatura in un'unica operazione, esito
  «recuperato» se lo staff ritenta; le assegnazioni dello staff (UC-STF-02) passano dal catalogo a
  Ticket.
- **4b. Event.** Il catalogo diventa Event: stati In corso e Concluso automatici nel fuso del luogo,
  categorie di evento (UC-ADM-02), ricerca dell'amministratore (UC-ADM-04); via inviti e console
  operativa.
- **4c. Reservation, Order e Payment.** La prenotazione si divide in Reservation e Order; stati della
  traccia con l'attesa di 2 minuti del pagamento; parametri in configurazione; commissione con
  storico (UC-ADM-03); pagamenti su MongoDB con Stripe in modalità test.
- **5.** Via PostgreSQL e Prisma.
- **6.** Notification e Analytics. **7.** Le Could che mancano. **8.** DevOps (Dockerfile per
  servizio, Kubernetes, Jenkinsfile), anche in parallelo dopo il 4c.

## Da controllare

- **Inviti del catalogo.** La tabella `Invitation` e l'invio delle email degli inviti restano, ma
  non si usano più. Si tolgono quando il catalogo passa a MongoDB.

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
  riscritti per i testi italiani e per la pagina `/accedi`.
