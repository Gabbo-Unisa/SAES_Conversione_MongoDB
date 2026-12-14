# Piano della migrazione a MongoDB

Aggiornato al 14/12/2026. Ramo `migrazione-mongodb`, nessun push.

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
| 7 | Requisiti Could che mancano | Da fare | |
| 8 | DevOps | Da fare, anche in parallelo dopo il 4c | |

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
- [x] Stati della traccia per prenotazione e ordine, con attesa massima di 2 minuti per l'esito del
      pagamento.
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

### 7. Requisiti Could che mancano

- [ ] Review: voti e recensioni (UC-CAT-02).
- [ ] Pagina pubblica dell'organizzatore (UC-CAT-01) e dell'evento, con biglietti personalizzati
      (UC-EVT-06).

Già fatti: mappa dei posti (UC-EVT-05, UC-ACQ-02) e accesso con Google (UC-ACC-03), da provare con
credenziali vere.

### 8. DevOps

- [ ] Un Dockerfile per ogni servizio.
- [ ] Manifest di Kubernetes.
- [ ] Jenkinsfile con lint, test, build delle immagini e deploy.
- [ ] Distribuzione sulle VM.
- [ ] Ogni servizio vede solo i propri segreti. Oggi tutti i container montano la stessa cartella di
      configurazione, che contiene anche la password di amministrazione di MongoDB. Con Kubernetes si fa
      con un Secret per servizio.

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
- [ ] Diagramma dei componenti: mancano le chiamate Notification → Order, → Reservation e →
      Identity.

## Come si chiude un passo

1. Test superati.
2. Prova nel browser.
3. Documenti aggiornati e commit.
4. Controllo e validazione del gruppo, poi il tag.

Dettagli dei passi fatti: `docs/MIGRAZIONE-MONGODB.md`. Confronto con la traccia: `docs/STATO.md`.
