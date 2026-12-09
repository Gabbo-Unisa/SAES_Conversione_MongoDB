# Stato del sistema rispetto alla traccia

Cosa fa oggi il sito avviato con `docs/DEPLOY.md`, come l'abbiamo verificato e cosa manca.
Aggiornato al 04/12/2026 (ramo `fase-0`).

## Cosa funziona

Percorso provato nel browser su `http://localhost:8080`, con tre utenti diversi (cliente,
gestore dell'organizzazione, addetto). Tutti i testi sono in italiano.

| Passo | Casi d'uso | Risultato |
|---|---|---|
| Registrazione del cliente | UC-ACC-01 | Email e password, senza verifica dell'email |
| Accesso | UC-ACC-02 | Pagine nostre in React (`/accedi`, `/registrati`); il servizio Identity usa Better Auth su MongoDB |
| Accesso con Google | UC-ACC-03 | Pulsante «Accedi con Google» quando chi installa ha registrato il sito presso Google, una volta sola (`docs/GOOGLE.md`). Provato solo fino alla pagina di Google, con credenziali finte |
| Evento: luogo, date, categorie di biglietto, mappa dei posti, locandina | UC-EVT-01, UC-EVT-03 | Bozza salvata e configurata |
| Pubblicazione | UC-EVT-04 | Catalog avvisa booking con RabbitMQ; l'evento compare nel catalogo |
| Prenotazione dei posti sulla mappa | UC-ACQ-01, UC-ACQ-02 | Posti riservati per 10 minuti, con il conto alla rovescia; al massimo 4 posti |
| Mappa a settori: prima la mappa generale, poi quella del settore, poi il posto | UC-EVT-05, UC-ACQ-02 | Fino a 40 settori e 20.000 posti per sala; il settore compare nell'ordine e sul biglietto |
| Sala ad anfiteatro come nella slide del corso | UC-EVT-05, UC-ACQ-02 | Un evento nuovo parte da questa sala: palco grigio curvo in alto, settori 100, 200 e 300 curvi attorno al palco, file curve, posti colorati per categoria (Premium, Standard, Economica, Accessibile). Nella mappa generale la forma del settore si illumina al passaggio del mouse e mostra i posti liberi; il clic apre la griglia dei posti del settore («PALCO», «Fila N»). Provato nel browser con l'evento «Spettacolo di prova a teatro» |
| Pagamento simulato | UC-ACQ-03 | Ordine confermato |
| Pagamento con Stripe in modalità test: carta (Visa, Mastercard…) o PayPal | UC-ACQ-03 | Attivo quando chi installa ha messo le chiavi di test in `.env` (`docs/STRIPE.md`); webhook tramite il container `stripe` (Stripe CLI). Test di contratto superati contro un finto Stripe; la prova con le chiavi vere è ancora da fare |
| Ordini dell'evento visti dall'organizzatore, con nome, cognome ed email del cliente | UC-REP-01 (in parte) | Nome e cognome vengono dall'account del cliente (registrazione o Google) e sono salvati cifrati nell'ordine, come l'email. Mancano ancora la ricerca per codice, nome o email e il filtro sugli ordini Completati |
| Biglietti con QR e codice | UC-ACQ-05 | Visibili nell'account del cliente e arrivati per email (`/mail/`) |
| Addetto invitato e assegnato all'evento | UC-STF-02, UC-ACS-01 | L'addetto vede solo l'evento assegnato |
| Verifica e ingresso al varco | UC-ACS-02, UC-ACS-03 | "Ingresso consentito"; la seconda volta "Biglietto già utilizzato" |

Regole della traccia già rispettate:

- prenotazione di 10 minuti, controllata anche dal database (vincolo `CHECK`);
- una sola prenotazione attiva per cliente ed evento;
- richiesta ripetuta senza doppioni (chiave di idempotenza);
- controllo della disponibilità e riserva dei posti in un'unica transazione: niente vendite oltre
  la capienza;
- controllo "non ancora usato" e registrazione dell'ingresso in un'unica operazione;
- isolamento dei tenant: ogni organizzazione vede solo i propri eventi, l'addetto solo quelli
  assegnati.

Test automatici di concorrenza superati contro PostgreSQL e RabbitMQ dei container
(`docker compose run --rm --no-deps test-concorrenza`, dettagli in `docs/DEPLOY.md`):

- `tests/booking/concurrency.integration.mjs`: 8 test, tra cui 100 clienti che chiedono insieme
  l'ultimo posto su due copie del servizio (vince uno solo);
- `tests/tickets/check-in.integration.mjs`: più addetti sullo stesso biglietto, un solo ingresso.

## Cosa manca rispetto alla traccia

| Cosa | Oggi (EventFlow) | Quando |
|---|---|---|
| Stato "In pagamento" e attesa massima di 2 minuti per l'esito | Il pagamento deve arrivare entro i 10 minuti della prenotazione. Se arriva dopo, EventFlow rimborsa da solo, ma la traccia esclude il rimborso automatico | Fase 1, con la divisione di booking in Reservation e Order |
| Stati dell'ordine (In attesa di pagamento, Pagato, Completato, Annullato) | Un solo record per prenotazione e ordine, con stati `HELD`, `CONFIRMED`, `EXPIRED`, `CANCELLED`, `REFUNDED` | Fase 1 |
| Commissione della piattaforma (5%, con storico) | Non esiste | Fase 2 |
| Parametri di sistema in configurazione | Durata della prenotazione e massimo di 4 posti sono costanti nel codice; l'orario di apertura dei varchi lo sceglie l'organizzatore per ogni evento | Fase 1 |
| Stati dell'evento In corso e Concluso, automatici | Solo bozza e pubblicato, con il calendario di vendita | Fase 1 |
| Amministratore e Web Amministratore | Non esiste: qualsiasi utente registrato può creare un'organizzazione | Fase 2 |
| Account dello staff creati dal gestore (credenziali temporanee, codice addetto, disattivazione) | L'addetto si registra da solo e accetta un invito | Fase 2 |
| Notification, Analytics, Review come servizi separati | Email dentro tickets, statistiche dentro catalog, recensioni assenti | Fasi 3 e 4 |

Da togliere ancora (esclusi dalla traccia): la console "operatore" (`ops`) e i rimborsi.

Test da tradurre: i test end-to-end con il browser (`tests/e2e`, Playwright) cercano ancora i
testi russi dell'interfaccia; alcuni test di integrazione controllano messaggi russi.

Test da sistemare: `services/catalog/tests/members.integration.mjs` (invito per email) fallisce
nel container di prova. L'invito parte, ma `tests/helpers/mailpit.mjs` cerca le API di Mailpit
alla radice del sito, mentre nel nostro `compose.yaml` Mailpit sta sotto `/mail/`. Gli altri 34
test di integrazione del catalogo e quello della mappa (`tests/venue-map.integration.mjs`)
passano.
