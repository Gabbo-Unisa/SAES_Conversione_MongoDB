# Piano della migrazione a MongoDB

Aggiornato al 12/12/2026. Ramo `migrazione-mongodb`, nessun push.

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
| 4b | Event | Codice e test fatti, **da provare nel browser e da validare** | vedi `git log` |
| 4c | Reservation, Order e Payment | **Prossimo** | |
| 5 | Via PostgreSQL e Prisma | Da fare | |
| 6 | Notification e Analytics | Da fare | |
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
| Booking (futuri Reservation e Order) | PostgreSQL |
| Payments (futuro Payment) | PostgreSQL |

Il container di PostgreSQL serve quindi ancora a due servizi. Contiene anche i vecchi database di
Ticket e del catalogo, che nessuno usa più (quello del catalogo è stato letto una volta sola, per il
trasferimento).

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
- [ ] Prova nel browser con il gestore e con l'amministratore (il sito pubblico è già provato).

### 4c. Reservation, Order e Payment

- [ ] Booking si divide in Reservation e Order. I due servizi e Payment passano a MongoDB.
- [ ] Stati della traccia per prenotazione e ordine, con attesa massima di 2 minuti per l'esito del
      pagamento.
- [ ] Durata della prenotazione e massimo di 4 biglietti in configurazione.
- [ ] Commissione della piattaforma, con storico (UC-ADM-03).
- [ ] Ordini dell'organizzatore: ricerca per codice, nome o email e filtro sui Completati
      (UC-REP-01).
- [ ] Pagamenti su MongoDB, con Stripe in modalità test.
- [ ] Modifiche dopo la pubblicazione: titolo, date e luogo (UC-EVT-02), prezzi e categorie di
      biglietto (UC-EVT-03). Oggi dopo la pubblicazione si cambiano descrizione, categoria di evento
      e locandina, perché Booking tiene una copia fissa di date, posti e prezzi.
- [ ] Importo massimo di un ordine: il database di Booking accetta fino a 6 posti al prezzo massimo,
      la regola è 4. Il validatore nuovo deve usare `MAX_ORDER_TOTAL_MINOR` (oggi per questo fallisce
      un test di `tests/booking/schema.integration.mjs`).
- [ ] Via i rimborsi automatici e le loro code (con `retired` nel Broker, come per
      `ticket-refunds`).

### 5. Via PostgreSQL e Prisma

- [ ] Via il container di PostgreSQL e il suo volume, compresi i vecchi database di Ticket e del
      catalogo.
- [ ] Via l'importazione del vecchio catalogo (`services/events/src/import-catalog.ts`).
- [ ] Via Prisma, le migrazioni e le variabili `*_DATABASE_URL`.

### 6. Notification e Analytics

- [ ] Notification come servizio a sé: email di conferma e avvisi quando un evento cambia. Oggi le
      email dei biglietti le manda Ticket.
- [ ] Analytics come servizio a sé: cruscotti (UC-REP-02, UC-REP-03, UC-REP-04). Oggi le
      statistiche stanno in Event.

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

## Da sistemare lungo la strada

- [ ] Test end-to-end con il browser (`tests/e2e`): cercano ancora i testi russi e la pagina di
      Keycloak. Vanno riscritti, compreso il varco nuovo.
- [ ] Sviluppo senza Docker (`pnpm dev`): manca MongoDB.
- [ ] Nome del luogo: Event ora lo ha, ma l'area dello staff (Ticket) mostra ancora solo indirizzo e
      città.
- [ ] Utente MongoDB `catalog`: creato nel passo 1 e mai usato. Si può togliere; vede solo un
      database vuoto.
- [ ] Prova di Stripe con le chiavi di test vere.

## Come si chiude un passo

1. Test superati.
2. Prova nel browser.
3. Documenti aggiornati e commit.
4. Controllo e validazione del gruppo, poi il tag.

Dettagli dei passi fatti: `docs/MIGRAZIONE-MONGODB.md`. Confronto con la traccia: `docs/STATO.md`.
