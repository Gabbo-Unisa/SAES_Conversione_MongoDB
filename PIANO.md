# Piano della migrazione a MongoDB

Aggiornato al 15/12/2026. Ramo `migrazione-mongodb`, nessun push.

Obiettivo: tutto il sistema su MongoDB, con l'accesso gestito da Better Auth. Ogni servizio si
riscrive una volta sola: passaggio a MongoDB e allineamento alla traccia insieme.

## Stato dei passi

| Passo | Cosa | Stato | Commit |
|---|---|---|---|
| 1 | Fondamenta di MongoDB | Fatto | `2863dfc` |
| 2a | Identity con Better Auth al posto di Keycloak | Fatto, tag `fine-parte-2a` | `ab375f5` |
| 2b | Organizzatori, gestori e staff | Fatto, senza tag | `d266cfd`, `c519569`, `66d809d` |
| 3 | Gateway senza Redis | Fatto, senza tag | `ac1bed4`, `ba991d0` (correzione) |
| 4a | Ticket su MongoDB | Fatto, **da validare** | `723b1e7` |
| 4b | Event | Fatto, **da validare** | `a63717c` |
| 4c, parti 1 e 2 | Reservation, Order e Payment su MongoDB | Fatto, **da validare** | `7119949` |
| 4c, parte 3 | Commissione con storico, ricerca ordini, modifiche dopo la pubblicazione | Fatto, **da validare** | vedi `git log` |
| 5 | Via PostgreSQL e Prisma | **Saltato per ora** (scelta del 14/12) | |
| 6a | Analytics | Fatto, **da validare** | vedi `git log` |
| 6b | Notification | Fatto, **da validare** | vedi `git log` |
| 7a | Requisiti Must ancora aperti | Da fare | |
| 7b | Servizio Review (recensioni) | Fatto | |
| 7c | Pagina pubblica dell'organizzatore e biglietti personalizzati | Fatto | |
| 7d | Completamenti Should e Could | Da fare | |
| 7e | Architettura: Circuit Breaker, nomi dei messaggi, diagrammi, documento | Da fare, anche in parallelo | |
| 8 | DevOps | Da fare, anche in parallelo dopo il 4c. Chi lo fa: **DA VERIFICARE** (forse un collega) | |

Ordine dei passi 7: prima 7a (obbligatori), poi 7b, 7c e 7d. Il 7e si può fare in parallelo.
Confronto con la traccia fatto il 15/12, controllato da due revisioni separate sul codice.

Fuori dai passi: zoom della mappa ed eventi di esempio (`282021f`).

## Chi usa quale database oggi

| Servizio | Database |
|---|---|
| Identity | MongoDB |
| BFF (gateway) | MongoDB |
| Ticket | MongoDB |
| Event (era il catalogo) | MongoDB |
| Reservation | MongoDB |
| Order | MongoDB |
| Payment | MongoDB |
| Analytics | MongoDB |
| Notification | MongoDB |

Nessun servizio usa più PostgreSQL. Il container resta acceso perché contiene i dati vecchi, tenuti
come copia di sicurezza (il passo 5 è saltato). Il setup li ha letti una volta sola per trasferirli.

## Passi da fare

### 4b. Event

- [x] Il catalogo passa a MongoDB e diventa il servizio Event, con i dati già presenti trasferiti.
- [x] Stati In corso e Concluso automatici, nel fuso orario del luogo.
- [x] Categorie di evento (UC-ADM-02), con l'insieme iniziale creato all'avvio.
- [x] Ricerca degli eventi per l'amministratore (UC-ADM-04), con l'elenco degli eventi di un
      organizzatore.
- [x] Via gli inviti e la console operatore.
- [x] Via i campi «Apertura dei varchi» e «Chiusura dei varchi» dalla configurazione dell'evento.
- [x] Via la tabella `StaffAssignment`: le assegnazioni stanno in Ticket.
- [x] Test: `pnpm check`, Event 51, Event con Booking 13, e le suite degli altri servizi.
- [x] Prova nel browser con il gestore e con l'amministratore (fatta nel passo 4c, parte 3, su un
      ambiente separato: eventi del gestore e commissione; le categorie di evento restano coperte dai
      test).

### 4c. Reservation, Order e Payment

Parti 1 e 2, prenotazioni, ordini e pagamenti:

- [x] Booking si divide in Reservation e Order. I due servizi e Payment passano a MongoDB, con i dati
      già presenti trasferiti.
- [x] Stati della traccia per prenotazione e ordine, con attesa massima di 10 minuti per l'esito del
      pagamento (all'inizio 2: vedi «Modifiche proposte dal collega» in `docs/MIGRAZIONE-MONGODB.md`).
- [x] Durata della prenotazione, massimo di 4 biglietti, attesa del pagamento e aliquota in
      configurazione.
- [x] Scelta per quantità, oltre a quella dei singoli posti (UC-ACQ-01).
- [x] Pagamenti su MongoDB: simulato e Stripe in modalità test.
- [x] Importo massimo di un ordine controllato dal database (il test rosso rimasto dal 4b).
- [x] Via i rimborsi automatici e le loro code.
- [x] Revisione separata del codice prima del commit.
- [x] Prova nel browser: acquisto completo, pagamento rifiutato, pagamento scaduto.

Parte 3, funzioni nuove:

- [x] Commissione della piattaforma, con storico (UC-ADM-03).
- [x] Ordini dell'organizzatore: solo i Completati, ricerca per codice, nome o email, dettaglio con i
      biglietti, elenco di tutti i biglietti emessi con i filtri (UC-REP-01).
- [x] Modifiche dopo la pubblicazione: titolo, date e luogo (UC-EVT-02), prezzi, posti e categorie di
      biglietto (UC-EVT-03). Event le chiede a Reservation e le mostra solo quando sono applicate.
- [x] Conferma del cliente se data, luogo o importo sono cambiati (UC-ACQ-01 5d, UC-ACQ-03 4b).
- [x] Biglietti gratuiti: un ordine da 0 € si completa senza passare dal pagamento.
- [x] Revisione separata del codice e prova nel browser prima del commit.

### 5. Via PostgreSQL e Prisma

Saltato per scelta del 14/12/2026: i dati vecchi restano come copia di sicurezza. Attenzione: è la
fotografia di prima della migrazione, non un salvataggio dei dati di oggi, e
`docker compose down -v` la cancella insieme a MongoDB. Si può fare più avanti.

- [ ] Via il container di PostgreSQL e il suo volume, con tutti i vecchi database.
- [ ] Via i trasferimenti una tantum (`import-catalog.ts` di Event, `import-booking.ts` di Reservation e
      Order, `import-payments.ts` di Payment) e le variabili `*_DATABASE_URL`. Prisma è già tolto.

### 6. Notification e Analytics

- [x] Notification come servizio a sé: email di conferma e avvisi quando cambiano data, ora o luogo
      di un evento pubblicato (UC-EVT-02, 3a e 8a).
- [x] Analytics come servizio a sé: cruscotti (UC-REP-02, UC-REP-03, UC-REP-04) e dati di vendita
      di un evento nella ricerca dell’amministratore (UC-ADM-04, 6a).

### 7. Tutti i requisiti della traccia, di ogni priorità

Già fatti e provati con credenziali vere il 15/12: carta e PayPal con Stripe, email vere, accesso
con Google.

#### 7a. Requisiti Must ancora aperti

- [x] **Biglietti senza posto numerato** (UC-EVT-03, passo 3; traccia: «quantities»). Una categoria
      di biglietto può avere una quantità invece dei posti della mappa (per esempio 500 posti in
      piedi). Tocca Event (modulo e contratto), Reservation (riserva per quantità, sempre in
      un'unica operazione), Ticket e le pagine (biglietto senza fila e numero). La mappa resta per
      chi la vuole (Could).
- [x] **Scelta del metodo di pagamento** (UC-ACQ-03, passo 2). Pagamento simulato sempre
      disponibile, Stripe (carta e PayPal) in più quando è configurato. Il metodo si sceglie a ogni
      tentativo, non per tutta l'installazione.
- [x] **Interfacce mobile per clienti e staff** (vincolo della traccia). Scelta: app installabili
      sul telefono dal browser (PWA, cioè sito con icona e schermo intero), senza scrivere app
      native. «App Cliente» dal sito dei clienti; «App Staff» come ingresso a parte, con solo
      eventi assegnati e varco. La fotocamera del telefono funziona solo con HTTPS: dipende dal
      punto HTTPS del passo 8. Fatto: manifest, icone, service worker minimo (solo pagina «sei offline»,
      nessun dato salvato) e ingresso `/organizer/staff`. L'installazione sul telefono e la fotocamera
      richiedono HTTPS: DA VERIFICARE su un telefono vero, quando ci sarà HTTPS.
- [x] **Sostituire la prenotazione** (UC-ACQ-01, 1b): scelta tra riusarla e sostituirla, con avviso
      e conferma; conferma anche su «Annulla la prenotazione».
- [x] **Scadenza per inattività** (UC-ACC-02, requisito speciale): oggi gli aggiornamenti automatici
      delle pagine aperte contano come attività e tengono viva la sessione. Fatto: il client dice da
      quanto l'utente non fa nulla e il BFF non conta le richieste fatte dopo più di 2 minuti.
- [x] **Siti aperti in HTTP da un altro dispositivo**: la prenotazione, il pagamento e
      l'ingresso al varco usano `crypto.randomUUID()`, che il browser dà solo con HTTPS o su
      localhost. Con HTTPS il problema sparisce; un'alternativa nel codice costa poco e va messa
      comunque. Fatto: `newId()` in `packages/api-client` (ripiego su `crypto.getRandomValues`).

#### 7b. Servizio Review (UC-CAT-02, Could)

È l'unico microservizio del diagramma che non esiste ancora.

- [x] Servizio `reviews` con il suo database MongoDB e il suo utente, come gli altri.
- [x] Chi può recensire lo sa da solo, dai messaggi, senza chiamare altri servizi. Review si
      iscrive nel broker (exchange topic, come gli altri servizi) solo a `evento.*` e a
      `ingresso.registrato`, e non riceve nient'altro.
      - «Evento concluso»: non esiste un messaggio di questo tipo, perché lo stato Concluso si
        calcola (UC-CAT-02, passo 2 chiede solo che l'evento sia Concluso). Review salva inizio,
        fine e fuso orario dai messaggi `evento.pubblicato` e `evento.modificato` (già nel
        messaggio) e usa `eventState` di `packages/event-contracts`, la stessa funzione di Event e
        Ticket, quando il cliente prova a recensire. Nessun messaggio nuovo.
      - Biglietto usato: da `ingresso.registrato`. Oggi il messaggio non dice di chi è il
        biglietto: Ticket deve aggiungere il cliente al messaggio (e Analytics accettare il
        campo nuovo).
- [x] Una recensione per cliente ed evento, garantita da un indice unico; media aggiornata nella
      stessa transazione (UC-CAT-02, 5 e 5b). Voto da 1 a 5, commento facoltativo.
- [x] Pagine: modulo dal dettaglio dell'evento concluso e da «I miei biglietti» (UC-ACQ-05, 4c);
      media e recensioni nel dettaglio dell'evento (UC-CAT-01, 6c).
- [x] Gateway, contratto OpenAPI, test (anche il doppio invio nello stesso istante), compose,
      `docs/FONTI.md`.

#### 7c. Pagina pubblica e biglietti personalizzati (UC-EVT-06, UC-CAT-01 6d, Could)

Scelta: niente servizio nuovo. È contenuto del catalogo, quindi sta in Event, che già pubblica gli
eventi e conserva le immagini delle locandine. Identity resta il padrone dei dati legali
dell'organizzatore (denominazione, email).

- [x] Profilo pubblico: nome visualizzato, logo, immagine di testata, descrizione, colori, recapiti.
- [x] Pagina pubblica con i suoi eventi Pubblicati e In corso, aperta dal dettaglio dell'evento.
- [x] Modello del biglietto: logo, colori, testo aggiuntivo. QR, codice in chiaro, evento, data,
      luogo, categoria e posto restano sempre leggibili.
- [x] Anteprima prima del salvataggio; immagini controllate come le locandine (UC-EVT-06, 5a).

#### 7d. Completamenti Should e Could

- [x] Cruscotto dell'organizzatore (UC-REP-02): nella tabella per evento i posti venduti devono
      seguire il periodo scelto.
- [ ] Mappa dei posti legata al luogo (UC-EVT-05): **fatto solo in parte, resta aperto.** Fatto:
      riusando un luogo si copia la mappa dell'ultimo evento fatto lì (UC-EVT-01, 3b; UC-EVT-05,
      3a) e i posti senza una categoria valida si disattivano (7a). Manca: salvare la mappa del
      luogo da sola, senza un evento (flusso principale e 5a): oggi la mappa sta nell'evento.
- [x] Google con un account già esistente (UC-ACC-03, 5b): prima la password dell'account, poi la
      conferma del collegamento. Oggi il collegamento è automatico.
- [x] Periodo di vendita di ogni categoria visibile al cliente (UC-CAT-01, passo 6).
- [x] Bozza salvabile anche con solo la data o solo il luogo (UC-EVT-01, 3a).
- [x] Nome del luogo nell'area dello staff (UC-ACS-01): manca già nel messaggio tra Event e Ticket.
- [x] Dalla ricerca dell’amministratore si apre la pagina dell'organizzatore (UC-ADM-04, 5a).
- [x] Posti persi durante la prenotazione: dire quali sono e tenere gli altri scelti (UC-ACQ-02, 5a).
- [x] Ritocchi: «biglietto non trovato» invita a ricontrollare il codice; nessun addetto da
      aggiungere propone la gestione dello staff; un cliente che apre `/organizer/` viene rimandato
      alla sua area; dopo «annulla» su Google si torna alla pagina di partenza.
- [x] Addetto con più di 200 assegnazioni: gli eventi attuali possono sparire dall'elenco
      (`services/tickets/src/assigned-events.ts`).

#### 7e. Architettura

Confronto con gli appunti del corso fatto il 15/12 da un'altra sessione: l'architettura li segue
(database e utente per servizio, outbox e inbox, saga dell'acquisto con annullamento, gateway senza
Redis, limiti di tempo sulle chiamate). Restano questi punti.

- [x] **Circuit Breaker** sulle chiamate sincrone, con gli stati Closed, Open e Half-Open degli
      appunti di Availability. Uno solo, in `packages/service-runtime`, usato da Order verso
      Reservation e Payment, da Notification verso Order, Reservation e Identity, e dal gateway.
      Quando è aperto, risposta subito con un messaggio chiaro (503) invece di attendere.
- [x] **Chiamate di Notification** verso Order, Reservation e Identity: restano, perché servono dati
      aggiornati al momento dell'invio (email del cliente, chi ha posti in quel momento). Con il
      Circuit Breaker e i ritentativi dei messaggi un servizio fermo ritarda le email, non le perde.
      Da motivare nell'Architecture Document.
- [x] **Un solo replica set di MongoDB** (motivato in `docs/ARCHITECTURE-DOCUMENT.md`; la disposizione sulle VM resta da decidere) per tutti i servizi (database separati, 3 copie dei dati):
      da motivare nell'Architecture Document, con la disposizione delle copie sulle 2 VM (passo 8).
- [x] **Nomi dei messaggi**: gli 8 messaggi `Sale*` e `RealtimeInvalidated.v1` erano in inglese,
      contro la convenzione di `CLAUDE.md`. Ora sono in italiano: `vendita.attivazione-richiesta`,
      `vendita.attivata`, `vendita.attivazione-fallita`, `vendita.disponibilita-richiesta`,
      `vendita.disponibilita-cambiata`, `vendita.modifica-richiesta`, `vendita.modificata`,
      `vendita.modifica-rifiutata` e `dati.invalidati`. Prima del cambio si svuotano le code. `prezzi.aggiornati`, citato in `CLAUDE.md`, nel codice non esiste: al suo posto
      c'è il messaggio di vendita cambiata. Cambiare `CLAUDE.md` lo decide l'utente.
- [ ] **Nome del progetto**: `package.json` e le variabili `EVENTFLOW_*` si chiamano ancora
      «eventflow».
- [x] **Diagramma dei componenti** aggiornato (`docs/architettura/componenti.puml` e `.png`, più `acquisto.puml` e `.png`): Event → Reservation è con messaggi, non REST;
      chiamate di Notification; servizio Review; App Cliente e App Staff come PWA; area
      organizzatori e amministratori in un'unica app web. L'altra sessione ha già disegnato in
      PlantUML componenti e sequenza dell'acquisto, nella sua cartella temporanea
      `C:\Users\gabbi\AppData\Local\Temp\claude\s\078025978963\scratchpad\`: vanno copiati in
      `docs/architettura/` prima che la cartella venga svuotata.
- [ ] **Architecture Document** (consegna): bozza in `docs/ARCHITECTURE-DOCUMENT.md`; mancano i tempi massimi (da decidere e misurare) e altre sequenze.: viste, comportamenti (sequenze), interfacce (contratti
      OpenAPI ed elenco dei messaggi), scenari degli attributi di qualità con i numeri che i
      requisiti rimandano lì (ritardo massimo dei cruscotti, tempo dell'esito al varco).
- [ ] Passo 5 (via PostgreSQL) prima della consegna, così il sistema consegnato è tutto su MongoDB.

### 8. DevOps

- [x] Un Dockerfile per ogni servizio (8a): 13 immagini, cioè 9 microservizi, BFF, gateway, sito dei
      clienti e area organizzatori (servita da nginx). Ognuna contiene solo il suo servizio, ritagliato
      con `turbo prune`, quindi si ricostruisce solo se cambia il servizio o una libreria che usa. Il
      `Dockerfile` della radice resta come immagine degli strumenti (segreti, setup, test, pipeline).
      Istruzioni in `docs/DEPLOY.md`, sezione «Le immagini».
- [ ] Manifest di Kubernetes.
- [ ] Jenkinsfile con lint, test, build delle immagini e deploy.
- [ ] Distribuzione sulle VM.
- [ ] Ogni servizio vede solo i propri segreti. Oggi tutti i container montano la stessa cartella di
      configurazione, che contiene anche la password di amministrazione di MongoDB. Con Kubernetes si fa
      con un Secret per servizio.
- [ ] HTTPS sul gateway, come nel Lab 4 (certificato creato con OpenSSL). Oggi il gateway parla solo
      HTTP, quindi le password viaggiano in chiaro.
- [ ] Raccolta Postman con i test del percorso d'acquisto, come nel Lab 3, con l'indirizzo del sito in
      una variabile d'ambiente.

## Da sistemare lungo la strada

- [x] **Stampa del biglietto (UC-ACQ-05, 4a).** Pagina di stampa per ogni biglietto: dati, QR e codice
      in chiaro. Stampa vera provata a mano il 14/12: funziona.
- [x] **Sezione «I miei biglietti» (UC-ACQ-05).** Elenco di tutti i biglietti del cliente, dettaglio e
      stampa.

- [ ] Test end-to-end con il browser (`tests/e2e`): cercano ancora i testi russi e la pagina di
      Keycloak, e usano aiuti tolti con Booking. Vanno riscritti, compreso il varco nuovo.
- [ ] Sviluppo senza Docker (`pnpm dev`): manca MongoDB.
- [ ] Nome del luogo: Event ora lo ha, ma l'area dello staff (Ticket) mostra ancora solo indirizzo e
      città.
- [ ] Utenti MongoDB `catalog` e `booking`: creati nel passo 1 e mai usati. Si possono togliere; vedono
      solo database vuoti. Lo stesso vale per le raccolte `sales_*` di Event.
- [ ] Prova con due account sullo stesso posto, da rifare sul sito nuovo.
- [ ] Prova di Stripe con le chiavi di test vere.
- [ ] Cruscotti: provare con l’accesso vero del gestore e dell’amministratore (le pagine sono state
      guardate nel browser solo con dati inventati).
- [ ] Cruscotti: i requisiti rimandano a un ritardo massimo «negli scenari degli attributi di
      qualità», che nei documenti non c’è ancora: va scritto nell’Architecture Document.
- [ ] In `events` resta la vecchia raccolta `completed_orders`: non la legge più nessuno.
- [ ] In `tickets` resta la vecchia raccolta `deliveries` (la coda email di prima del 6b): copiata in
      Notification, non la legge più nessuno. Contiene solo numeri d'ordine e stati.
- [ ] Avvisi di variazione: provare con l'accesso vero del gestore (modifica di data o luogo di un
      evento con biglietti venduti, email in `/mail/`, esito sulla scheda dell'evento).
- [ ] API, eliminazioni: rispondono 200, mentre nel Lab 2 rispondono 204 senza contenuto. Sono due:
      categoria di evento (Event) e assegnazione dello staff (Ticket). Prima va controllato se le pagine
      web usano il contenuto della risposta.
- [x] API, contratti OpenAPI: mancavano due indirizzi interni usati da Notification,
      `/internal/events/{id}/holders` (Reservation) e `/internal/users/contacts` (Identity).
- [ ] Diagramma dei componenti: mancano le chiamate Notification → Order, → Reservation e →
      Identity (ora nel passo 7e, con gli altri aggiornamenti del diagramma).

## Come si chiude un passo

1. Test superati.
2. Prova nel browser.
3. Documenti aggiornati e commit.
4. Controllo e validazione del gruppo, poi il tag.

Dettagli dei passi fatti: `docs/MIGRAZIONE-MONGODB.md`. Confronto con la traccia: `docs/STATO.md`.
