# Stato del sistema rispetto alla traccia

Cosa fa oggi il sito avviato con `docs/DEPLOY.md`, come l'abbiamo verificato e cosa manca.
Aggiornato al 13/12/2026 (ramo `migrazione-mongodb`, passo 4c completo: Reservation, Order e Payment
su MongoDB, commissione con storico, ricerca degli ordini, modifiche dopo la pubblicazione).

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
| Modifica dell'evento | UC-EVT-02 | Bozza e Pubblicato: tutto. Se cambiano data o luogo di un evento pubblicato si vede il prima e il dopo e si conferma. In corso: titolo, date e luogo sono bloccati. Concluso: solo consultazione. Se cambiano data, ora o luogo, chi ha prenotato o comprato riceve un'email e l'organizzatore vede com'è andato l'invio |
| Categorie di biglietto dopo la pubblicazione | UC-EVT-03 | Per ogni categoria: posti in vendita, venduti e riservati; descrizione e periodo di vendita facoltativi; «Chiudi le vendite di questa categoria adesso». Il prezzo nuovo vale per le prenotazioni successive. Una categoria con biglietti riservati o venduti non si elimina. Se intanto un cliente prenota un posto che la modifica toccherebbe, la modifica è rifiutata per intero e si legge quali posti la impediscono |
| Conferma delle variazioni | UC-ACQ-01 (5d), UC-ACQ-03 (4b) | Se data, luogo o prezzo cambiano mentre il cliente sceglie o prima che paghi, vede il prima e l'adesso e deve confermare. Chi ha già prenotato paga il prezzo che ha visto, e la prenotazione mantiene la sua scadenza |
| Pubblicazione | UC-EVT-04 | Elenco di tutto quello che manca, con il punto dove correggerlo; riepilogo; avviso se nessun addetto è assegnato; conferma. Se intanto la bozza è cambiata si ripete. Event avvisa Reservation con RabbitMQ e l'evento diventa Pubblicato quando i posti sono pronti |
| Stati automatici dell'evento | UC-EVT-04 | In corso e Concluso si ricavano da inizio e fine, nel fuso del luogo: nessuno li deve impostare |
| Catalogo pubblico | UC-CAT-01 | Eventi pubblicati e in corso, in ordine di data. Ricerca per testo, città, categoria, organizzatore, date e prezzo. La scheda mostra organizzatore, luogo, periodo di vendita e posti liberi per categoria di biglietto |
| Categorie di evento | UC-ADM-02 | Otto categorie iniziali create all'installazione. L'amministratore le aggiunge, rinomina, disattiva e riattiva; le elimina solo se nessun evento pubblicato le usa |
| Ricerca degli eventi della piattaforma | UC-ADM-04 (senza i dati di vendita) | L'amministratore cerca tra gli eventi pubblicati, in corso e conclusi di tutti, mai tra le bozze, e apre il dettaglio in sola consultazione. La pagina di un organizzatore elenca i suoi eventi |
| Prenotazione | UC-ACQ-01, UC-ACQ-02 | Posti scelti sulla mappa, oppure solo la quantità per categoria (li assegna il sistema, vicini se può). Riservati per 10 minuti, con il conto alla rovescia; al massimo 4 biglietti. Pagina della prenotazione con «Vai al pagamento» e «Annulla» |
| Scadenza della prenotazione | UC-ACQ-04 | Automatica: posti di nuovo in vendita una volta sola. Durante il pagamento i posti restano riservati per l'attesa dell'esito |
| Mappa a settori: prima la mappa generale, poi quella del settore, poi il posto | UC-EVT-05, UC-ACQ-02 | Fino a 40 settori e 20.000 posti per sala; il settore compare nell'ordine e sul biglietto |
| Sala ad anfiteatro come nella slide del corso | UC-EVT-05, UC-ACQ-02 | Un evento nuovo parte da questa sala: palco grigio curvo in alto, settori 100, 200 e 300 curvi attorno al palco, file curve, posti colorati per categoria (Premium, Standard, Economica, Accessibile). Nella mappa generale la forma del settore si illumina al passaggio del mouse e mostra i posti liberi; il clic apre la griglia dei posti del settore («PALCO», «Fila N»). Provato nel browser con l'evento «Spettacolo di prova a teatro» |
| Pagamento simulato | UC-ACQ-03 | Ordine In attesa, poi Pagato (importo lordo, aliquota, commissione, ricavo netto) e Completato con i biglietti. Se è rifiutato la prenotazione torna Attiva e si riprova; se l'esito non arriva in 10 minuti l'ordine si annulla. Se il provider non apre il pagamento entro 8 secondi il cliente legge subito «Il pagamento non è partito» e può riprovare. Un esito positivo tardivo non riapre l'ordine e resta scritto da verificare |
| Biglietti gratuiti | UC-EVT-03, UC-ACQ-03 | Con totale 0 € non c'è pagamento: il cliente conferma e riceve subito i biglietti |
| Biglietti senza posto numerato | UC-EVT-03, UC-ACQ-01 | Una categoria ha una quantità (da 1 a 50.000) oppure i suoi posti sulla mappa; un evento può avere categorie di tutti e due i tipi, o nessuna mappa. Reservation conta i biglietti con un contatore per categoria, aggiornato in un'unica operazione: mai oltre la quantità. Il biglietto dice «Posto non numerato». Ridurre la quantità sotto i biglietti già presi è rifiutato e si leggono i numeri |
| Scelta del metodo di pagamento | UC-ACQ-03 | Il cliente sceglie il metodo prima di «Vai al pagamento»: il simulato c'è sempre, «Carta o PayPal» (Stripe) si aggiunge quando è configurato. Ogni tentativo ricorda il suo metodo; una richiesta ripetuta ritrova il tentativo di prima |
| Sostituire o riusare la prenotazione | UC-ACQ-01 | Con una prenotazione attiva il cliente la riutilizza o la sostituisce, dopo un avviso con conferma; anche «Annulla la prenotazione» chiede conferma. Con il pagamento già iniziato si apre l'ordine |
| Scadenza per inattività | UC-ACC-02 | La sessione scade dopo 30 minuti senza gesti dell'utente. Gli aggiornamenti automatici delle pagine aperte non contano: il client manda da quanto l'utente non tocca la pagina e il BFF ignora le richieste fatte dopo più di 2 minuti |
| App Cliente e App Staff (PWA) | vincolo della traccia | Il sito dei clienti e l'ingresso `/organizer/staff` (solo eventi assegnati e varco) si installano sul telefono con icona e schermo intero. Il service worker non salva dati: mostra solo «sei offline». Servono HTTPS o localhost; la prova su un telefono vero è DA VERIFICARE. Il service worker dei clienti ha ambito `/`: offline anche le pagine `/organizer/*` mostrano la pagina «sei offline» dei clienti |
| Siti aperti in HTTP da altri dispositivi | UC-ACQ-01, UC-ACQ-03, UC-ACS-03 | Le chiavi di idempotenza non usano più solo `crypto.randomUUID()`: `newId()` ripiega su `crypto.getRandomValues()` |
| Valutare e recensire un evento | UC-CAT-02, UC-CAT-01 (6c) | Servizio Review con il suo database. Si recensisce un evento Concluso a cui si è entrati con un proprio biglietto: voto da 1 a 5 e commento facoltativo (fino a 1000 caratteri). Una recensione per cliente ed evento, garantita da un indice unico: con più richieste nello stesso istante ne vale una e la media conta un voto solo. Media e recensioni sono pubbliche nel dettaglio dell'evento; il modulo è lì e da «I miei biglietti». Review riceve solo `evento.*` e `ingresso.registrato` (che ora dice anche chi ha comprato il biglietto) e calcola da sola quando l'evento è Concluso. Nelle recensioni si vede il nome con l'iniziale del cognome, mai l'email |
| Pagina pubblica dell'organizzatore | UC-EVT-06, UC-CAT-01 (6d) | In Event, nessun servizio nuovo. Il gestore sceglie nome visualizzato, descrizione, colori, logo, testata e recapiti (email, telefono, sito https) dalla scheda «Pagina e biglietti», con l'anteprima accanto al modulo. La pagina `/organizers/<id>` mostra l'aspetto scelto e gli eventi Pubblicati e In corso; si apre dal nome dell'organizzatore nel dettaglio dell'evento. I colori del testo si scelgono da soli (bianco o nero) per restare leggibili |
| Biglietti personalizzati | UC-EVT-06 (1a), UC-ACQ-05 | Logo, colore della fascia e testo aggiuntivo, con anteprima. Il biglietto stampabile legge il modello dell'organizzatore al momento della stampa: cambia solo la fascia in alto, QR, codice, evento, data, luogo, categoria e posto restano su fondo bianco. Se il modello non si legge, il biglietto esce semplice |
| Commissione della piattaforma | UC-ADM-03 | L'amministratore vede l'aliquota in vigore e lo storico (chi, quando, da quanto a quanto). La cambia da 0% a 99% con due decimali, dopo una conferma. Vale per gli ordini pagati da quel momento; quelli già pagati non cambiano. Lo storico non si può modificare |
| Pagamento con Stripe in modalità test: carta (Visa, Mastercard…) o PayPal | UC-ACQ-03 | Attivo quando chi installa ha messo le chiavi di test in `.env` (`docs/STRIPE.md`); webhook tramite il container `stripe` (Stripe CLI). Test di contratto superati contro un finto Stripe; la prova con le chiavi vere è ancora da fare |
| Ordini e biglietti dell'evento visti dall'organizzatore | UC-REP-01 | Solo gli ordini Completati, con nome, cognome ed email del cliente (cifrati nel database). Ricerca per codice dell'ordine, nome o email. Nel dettaglio e nella vista «Biglietti emessi»: ultime cifre del codice, posto, categoria, stato e ora dell'ingresso, con i filtri per stato e categoria. Mai il codice completo né il QR |
| Cruscotto vendite dell’organizzatore | UC-REP-02 | Biglietti venduti, vendite lorde, commissioni, ricavo netto e quota di ogni evento sul totale («non applicabile» se è zero), con i filtri per evento e periodo di acquisto. Si apre anche dalla scheda di un evento («Dati di vendita») |
| Cruscotto della piattaforma | UC-REP-03 | L’amministratore vede eventi per stato, biglietti venduti e ingressi, totali e per organizzatore, con i filtri per organizzatore, stato e periodo di svolgimento. Scelto un organizzatore, il dettaglio per evento |
| Vendite lorde e commissioni | UC-REP-04, UC-ADM-04 (6a) | Totali e per organizzatore, per periodo di acquisto; scelto un organizzatore, gli eventi per vendite decrescenti con la quota. Nel dettaglio di un evento, «Dati di vendita» |
| Biglietti con QR e codice | UC-ACQ-05 | Sezione «I miei biglietti» con tutti i biglietti del cliente (e gli ordini «in preparazione»); un'email di conferma (`/mail/`) porta il link all'ordine (e arriva anche nella posta vera, se configurata: `docs/EMAIL.md`); ogni biglietto si può stampare o salvare in PDF, con il codice sotto il QR; ogni biglietto dice «Emesso» oppure «Utilizzato» con data e ora dell'ingresso |
| Staff degli eventi | UC-STF-02 | Il gestore apre «Staff dell'evento» sulla scheda dell'evento: assegna e revoca gli addetti attivi. Bozze assegnabili ma visibili all'addetto solo dopo la pubblicazione; eventi conclusi solo da consultare. Le assegnazioni stanno in Ticket, su MongoDB |
| Eventi assegnati all'addetto | UC-ACS-01 | «I tuoi eventi»: pubblicati o in corso, in ordine di data, con lo stato dei varchi e gli orari nel fuso dell'evento |
| Verifica e ingresso al varco | UC-ACS-02, UC-ACS-03 | «Biglietto valido», poi «Ingresso registrato»; la seconda volta «Biglietto già utilizzato» con ora e codice dell'addetto. Se la risposta si perde, «Ripeti la richiesta» dà «Esito recuperato» con l'esito originale. Varchi aperti da 120 minuti prima dell'inizio (parametro `ADMISSION_LEAD_MINUTES`) fino alla fine |

Regole della traccia già rispettate:

- stati di prenotazione, posto, ordine e biglietto come nella traccia, controllati anche dal database;
- prenotazione di 10 minuti, 4 biglietti, 10 minuti di attesa del pagamento: parametri in configurazione;
- una sola prenotazione attiva per cliente ed evento (indice unico);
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

Test automatici di concorrenza superati contro MongoDB e RabbitMQ dei container
(`docker compose run --rm --no-deps test-concorrenza`, dettagli in `docs/DEPLOY.md`):

- `tests/reservations/concurrency.integration.mjs`: 9 test, tra cui 100 clienti che chiedono insieme
  l'ultimo posto su due copie del servizio (vince uno solo), e conferma del pagamento e scadenza nello
  stesso istante (un solo esito);
- `tests/tickets/check-in.integration.mjs`: 6 test, tra cui 8 addetti sullo stesso biglietto (un
  solo ingresso), la stessa richiesta ripetuta 5 volte insieme e una revoca nello stesso istante
  di un ingresso.

Gli altri test di Ticket (staff degli eventi, emissione dei biglietti, API con i token) si lanciano
con `docker compose run --rm test-tickets`. Quelli delle email con `test-notification`, quelli di Analytics con `test-analytics`, quelli di Event con `test-events`, quelli di Event e
Reservation insieme con `test-pubblicazione`, quelli di prenotazioni, ordini e pagamenti con
`test-acquisto`.

## Cosa manca rispetto alla traccia

| Cosa | Oggi (EventFlow) | Quando |
|---|---|---|

Le parti di EventFlow escluse dalla traccia sono tutte tolte: rimborsi, verifica senza connessione,
console "operatore", inviti.

Resti fermi fino al passo 5: il container di PostgreSQL con i vecchi database. Nessun servizio li usa:
il setup li legge una volta sola per trasferire i dati. Gli addetti e gli eventi creati prima del
passo 4a sono stati annunciati a Ticket una volta sola, all'avvio.

Test da tradurre: i test end-to-end con il browser (`tests/e2e`, Playwright) cercano ancora i
testi russi dell'interfaccia. Quello del
vecchio varco è stato tolto: il varco nuovo va coperto quando si riscrivono.

Le aree del gestore (eventi, ordini e biglietti) e dell'amministratore (commissione) sono provate nel
browser su un ambiente separato. Le categorie di evento, la ricerca dell'amministratore e la creazione
di organizzatori sono coperte dai test delle API.
