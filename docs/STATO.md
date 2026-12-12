# Stato del sistema rispetto alla traccia

Cosa fa oggi il sito avviato con `docs/DEPLOY.md`, come l'abbiamo verificato e cosa manca.
Aggiornato al 12/12/2026 (ramo `migrazione-mongodb`, passo 4b: Event su MongoDB).

## Cosa funziona

Percorso provato nel browser su `http://localhost:8080`, con tre utenti diversi (cliente,
gestore dell'organizzazione, addetto). Tutti i testi sono in italiano.

| Passo | Casi d'uso | Risultato |
|---|---|---|
| Registrazione del cliente | UC-ACC-01 | Email e password, senza verifica dell'email |
| Accesso | UC-ACC-02 | Pagine nostre in React (`/accedi`, `/registrati`); il servizio Identity usa Better Auth su MongoDB. La sessione scade dopo 30 minuti senza attività (e comunque dopo 8 ore). Con una password temporanea si sceglie subito una password nuova (`/cambia-password`). Un account disattivato riceve lo stesso messaggio di una password sbagliata |
| Primo amministratore e organizzatori | UC-ADM-01 | L'amministratore nasce all'installazione (password temporanea in `/config/admin.json`). Nell'area `/organizer/admin` registra un organizzatore con il suo gestore in un'unica operazione, vede l'elenco con la ricerca per denominazione e il numero di eventi pubblicati, modifica i dati. Denominazione unica senza distinguere maiuscole e minuscole |
| Account dello staff | UC-STF-01 | Il gestore crea gli addetti (codice `ADD-` univoco e immutabile, password temporanea mostrata una volta), ne cambia nome e cognome, li disattiva (niente accesso, sessioni chiuse, via dagli eventi non conclusi) e li riattiva. L'addetto vede il suo codice nell'area organizzatori |
| Accesso con Google | UC-ACC-03 | Pulsante «Accedi con Google» quando chi installa ha registrato il sito presso Google, una volta sola (`docs/GOOGLE.md`). Provato solo fino alla pagina di Google, con credenziali finte |
| Evento: luogo, date, categorie di biglietto, mappa dei posti, locandina | UC-EVT-01, UC-EVT-03 | La bozza si salva anche incompleta. Il luogo ha un nome e si può riusare uno già inserito. La categoria di evento si sceglie tra quelle attive |
| Modifica dell'evento | UC-EVT-02 (in parte) | Bozza: tutto. Pubblicato: descrizione, categoria e locandina. In corso: descrizione e locandina. Concluso: solo consultazione. Mancano titolo, date e luogo dopo la pubblicazione |
| Pubblicazione | UC-EVT-04 | Elenco di tutto quello che manca, con il punto dove correggerlo; riepilogo; avviso se nessun addetto è assegnato; conferma. Se intanto la bozza è cambiata si ripete. Event avvisa Booking con RabbitMQ e l'evento diventa Pubblicato quando i posti sono pronti |
| Stati automatici dell'evento | UC-EVT-04 | In corso e Concluso si ricavano da inizio e fine, nel fuso del luogo: nessuno li deve impostare |
| Catalogo pubblico | UC-CAT-01 | Eventi pubblicati e in corso, in ordine di data. Ricerca per testo, città, categoria, organizzatore, date e prezzo. La scheda mostra organizzatore, luogo, periodo di vendita e posti liberi per categoria di biglietto |
| Categorie di evento | UC-ADM-02 | Otto categorie iniziali create all'installazione. L'amministratore le aggiunge, rinomina, disattiva e riattiva; le elimina solo se nessun evento pubblicato le usa |
| Ricerca degli eventi della piattaforma | UC-ADM-04 (senza i dati di vendita) | L'amministratore cerca tra gli eventi pubblicati, in corso e conclusi di tutti, mai tra le bozze, e apre il dettaglio in sola consultazione. La pagina di un organizzatore elenca i suoi eventi |
| Prenotazione dei posti sulla mappa | UC-ACQ-01, UC-ACQ-02 | Posti riservati per 10 minuti, con il conto alla rovescia; al massimo 4 posti |
| Mappa a settori: prima la mappa generale, poi quella del settore, poi il posto | UC-EVT-05, UC-ACQ-02 | Fino a 40 settori e 20.000 posti per sala; il settore compare nell'ordine e sul biglietto |
| Sala ad anfiteatro come nella slide del corso | UC-EVT-05, UC-ACQ-02 | Un evento nuovo parte da questa sala: palco grigio curvo in alto, settori 100, 200 e 300 curvi attorno al palco, file curve, posti colorati per categoria (Premium, Standard, Economica, Accessibile). Nella mappa generale la forma del settore si illumina al passaggio del mouse e mostra i posti liberi; il clic apre la griglia dei posti del settore («PALCO», «Fila N»). Provato nel browser con l'evento «Spettacolo di prova a teatro» |
| Pagamento simulato | UC-ACQ-03 | Ordine confermato |
| Pagamento con Stripe in modalità test: carta (Visa, Mastercard…) o PayPal | UC-ACQ-03 | Attivo quando chi installa ha messo le chiavi di test in `.env` (`docs/STRIPE.md`); webhook tramite il container `stripe` (Stripe CLI). Test di contratto superati contro un finto Stripe; la prova con le chiavi vere è ancora da fare |
| Ordini dell'evento visti dall'organizzatore, con nome, cognome ed email del cliente | UC-REP-01 (in parte) | Nome e cognome vengono dall'account del cliente (registrazione o Google) e sono salvati cifrati nell'ordine, come l'email. Mancano ancora la ricerca per codice, nome o email e il filtro sugli ordini Completati |
| Biglietti con QR e codice | UC-ACQ-05 | Visibili nell'account del cliente e arrivati per email (`/mail/`); ogni biglietto dice «Emesso» oppure «Utilizzato» con data e ora dell'ingresso |
| Staff degli eventi | UC-STF-02 | Il gestore apre «Staff dell'evento» sulla scheda dell'evento: assegna e revoca gli addetti attivi. Bozze assegnabili ma visibili all'addetto solo dopo la pubblicazione; eventi conclusi solo da consultare. Le assegnazioni stanno in Ticket, su MongoDB |
| Eventi assegnati all'addetto | UC-ACS-01 | «I tuoi eventi»: pubblicati o in corso, in ordine di data, con lo stato dei varchi e gli orari nel fuso dell'evento |
| Verifica e ingresso al varco | UC-ACS-02, UC-ACS-03 | «Biglietto valido», poi «Ingresso registrato»; la seconda volta «Biglietto già utilizzato» con ora e codice dell'addetto. Se la risposta si perde, «Ripeti la richiesta» dà «Esito recuperato» con l'esito originale. Varchi aperti da 120 minuti prima dell'inizio (parametro `ADMISSION_LEAD_MINUTES`) fino alla fine |

Regole della traccia già rispettate:

- prenotazione di 10 minuti, controllata anche dal database (vincolo `CHECK`);
- una sola prenotazione attiva per cliente ed evento;
- richiesta ripetuta senza doppioni (chiave di idempotenza);
- controllo della disponibilità e riserva dei posti in un'unica transazione: niente vendite oltre
  la capienza;
- controllo "non ancora usato" e registrazione dell'ingresso in un'unica transazione di MongoDB;
  lo staff che ritenta la stessa richiesta riceve l'esito originale, segnato come "recuperato";
- isolamento dei tenant: ogni organizzazione vede solo i propri eventi, l'addetto solo quelli
  assegnati, il gestore solo i propri addetti;
- eliminare una categoria e pubblicare un evento che la usa, nello stesso istante: ne riesce una sola;
- organizzatori con la stessa denominazione, gestori o addetti con la stessa email e codici addetto
  uguali: impossibili anche con richieste nello stesso istante (indici unici di MongoDB).

Test automatici di concorrenza superati contro PostgreSQL, MongoDB e RabbitMQ dei container
(`docker compose run --rm --no-deps test-concorrenza`, dettagli in `docs/DEPLOY.md`):

- `tests/booking/concurrency.integration.mjs`: 8 test, tra cui 100 clienti che chiedono insieme
  l'ultimo posto su due copie del servizio (vince uno solo);
- `tests/tickets/check-in.integration.mjs`: 6 test, tra cui 8 addetti sullo stesso biglietto (un
  solo ingresso), la stessa richiesta ripetuta 5 volte insieme e una revoca nello stesso istante
  di un ingresso.

Gli altri test di Ticket (staff degli eventi, emissione dei biglietti, API con i token) si lanciano
con `docker compose run --rm test-tickets`. Quelli di Event con `test-events`, quelli di Event e
Booking insieme con `test-pubblicazione`.

## Cosa manca rispetto alla traccia

| Cosa | Oggi (EventFlow) | Quando |
|---|---|---|
| Stato "In pagamento" e attesa massima di 2 minuti per l'esito | Il pagamento deve arrivare entro i 10 minuti della prenotazione. Se arriva dopo, EventFlow rimborsa da solo, ma la traccia esclude il rimborso automatico | Fase 1, con la divisione di booking in Reservation e Order |
| Stati dell'ordine (In attesa di pagamento, Pagato, Completato, Annullato) | Un solo record per prenotazione e ordine, con stati `HELD`, `CONFIRMED`, `EXPIRED`, `CANCELLED`, `REFUNDED` | Fase 1 |
| Commissione della piattaforma (5%, con storico) | Non esiste | Fase 2 |
| Parametri di sistema in configurazione | L'anticipo dei varchi è già un parametro (`ADMISSION_LEAD_MINUTES`). Durata della prenotazione e massimo di 4 posti sono ancora costanti nel codice | Passo 4c |
| Titolo, date, luogo e prezzi dopo la pubblicazione (UC-EVT-02, UC-EVT-03) | Non si possono cambiare: Booking tiene una copia fissa di date, posti e prezzi | Passo 4c |
| Dati di vendita nella ricerca dell'amministratore (UC-ADM-04) | La ricerca mostra eventi e categorie di biglietto, non gli incassi | Con Analytics, passo 6 |
| Notification, Analytics, Review come servizi separati | Email dentro tickets, statistiche dentro Event, recensioni assenti | Fasi 3 e 4 |

Da togliere ancora (esclusi dalla traccia): i rimborsi automatici dei pagamenti arrivati in ritardo
(Booking e Payments, passo 4c). I rimborsi dei biglietti chiesti dall'organizzatore, la verifica
senza connessione (passo 4a), la console "operatore" e gli inviti (passo 4b) sono già tolti.

Resti fermi fino al passo 5: i vecchi database PostgreSQL di Ticket e del catalogo. Gli addetti e gli eventi creati prima del passo
4a sono stati annunciati a Ticket una volta sola, all'avvio.

Test da tradurre: i test end-to-end con il browser (`tests/e2e`, Playwright) cercano ancora i
testi russi dell'interfaccia; alcuni test di integrazione controllano messaggi russi. Quello del
vecchio varco è stato tolto: il varco nuovo va coperto quando si riscrivono.

Le aree del gestore e dell'amministratore del passo 4b sono coperte dai test delle API; la prova nel
browser con i due account è ancora da fare.
