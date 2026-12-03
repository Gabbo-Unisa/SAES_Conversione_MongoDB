# CLAUDE.md — Repo di brutta del progetto SAES-OPS (Gruppo 6)

## Cos'è questa repo

- È la **repo di brutta (di prova)** del progetto d'esame. Qui si fanno esperimenti e anche test pericolosi.
- La repo ufficiale da consegnare è `PROGETTO_SAES_DEV-OPS_GRUPPO_6`, sulla VM del dipartimento, collegata a Jenkins tramite hook.
- **Non fare mai push sulla repo ufficiale da qui.** Il codice passa nella repo ufficiale solo quando lo decide l'utente.
- Il contesto viene da una chat su claude.ai. Questo file e la cartella `docs/` riassumono tutte le decisioni prese finora.

## Come lavorare con l'utente

- Scrivi in italiano semplice e chiaro, come se spiegassi a voce a una persona intelligente che non conosce l'argomento. L'utente è un ingegnere informatico, ma non conosce tutte le tecnologie.
- Prima la risposta o la cosa da fare, poi la spiegazione. Frasi brevi, un concetto per frase, niente muri di testo. Spiega un termine tecnico la prima volta che lo usi.
- **Ogni blocco di comandi va spiegato subito sotto, comando per comando.**
- Per Git, Jenkins, Docker e Kubernetes resta aderente ai comandi dei laboratori del professore (PDF nel progetto claude.ai "SAES-OPS"). Evita comandi non visti a lezione quando esiste un'alternativa vista a lezione.
- Prima di operazioni distruttive o difficili da annullare (cancellare cartelle, riscrivere la storia Git, push forzati), chiedi conferma.
- Le licenze dei progetti sorgente non sono un problema: è un progetto universitario e non verrà rilasciato. Però tieni traccia in `docs/FONTI.md` di quale file viene da quale progetto, perché all'esame il codice va spiegato.

## Il progetto

Piattaforma di ticketing online multi-tenant al servizio di più organizzatori di eventi. Corsi "Software Architectures for Enterprise Systems" e "Agile Software Processes and DevOps", Università di Salerno. Traccia completa: `docs/traccia/P._Project_Assignment.pdf`.

- Attori: cliente, organizzatore (con account gestore), staff degli eventi, amministratore della piattaforma.
- Vincoli della traccia: architettura a microservizi; interfacce web per clienti, organizzatori e amministratori, e mobile per clienti e staff; Git; pipeline CI/CD; test automatici; Docker; Kubernetes; deploy su 2 VM Ubuntu Server 24.04 (4 vCPU, 16 GB RAM, 48 GB disco ciascuna).
- Consegne: Requirements Document (già scritto, in `docs/requisiti/`), Architecture Document, sistema funzionante con il codice, Software Development Report (pratiche DevOps, pipeline, casi di test).
- La pipeline CI/CD è Jenkins sulla VM del dipartimento.

## Vincoli decisi dal gruppo

1. **Architettura a microservizi: non negoziabile.** Ogni servizio ha il suo database e nessuno legge il database di un altro.
2. **Frontend in React.** Next.js va bene, perché è basato su React.
3. **Backend in un linguaggio a oggetti: TypeScript con NestJS.** Il professore apprezza Node.js e React.

## Architettura

Diagramma dei componenti: `docs/architettura/diagramma-componenti.png`. L'architettura è curata anche in un'altra chat ("Architettura a micro servizi"). Se il diagramma cambia, l'utente aggiorna la cartella `docs/architettura/`.

Client: Web Cliente, App Cliente (mobile), Web Organizzatore, Web Amministratore, App Staff (mobile). Parlano solo con l'**API Gateway** tramite API REST su HTTPS. Il gateway è l'unico punto d'ingresso: verifica il token (ruolo e organizzatore) e smista le richieste.

| Microservizio | Responsabilità | Priorità |
|---|---|---|
| Identity | account, ruoli, organizzatori (tenant); accesso con Google tramite OpenID Connect | Must (Google: Could) |
| Event | eventi, luoghi e mappe, catalogo, categorie di evento | Must |
| Reservation | categorie di biglietto, posti, prenotazioni, Timer | Must |
| Order | ordini e commissioni, regia dell'acquisto | Must |
| Payment | pagamento simulato e provider di test (Stripe in modalità test, con webhook) | Must (Stripe: Should) |
| Ticket | biglietti e QR, ingressi, assegnazione dello staff | Must |
| Notification | email di conferma e avvisi di variazione (SMTP) | Should |
| Analytics | dati per i cruscotti | Should |
| Review | voti e recensioni | Could |

Chiamate sincrone (REST): Event → Reservation ("dati evento"); Order → Reservation ("stato prenotazione"); Order → Payment.

Messaggi asincroni con RabbitMQ (publish/subscribe). Chi pubblica cosa:
- Event: evento creato, pubblicato, modificato
- Reservation: prenotazione scaduta, prezzi aggiornati
- Payment: esito del pagamento
- Order: ordine pagato, completato, annullato
- Ticket: biglietti emessi, ingresso registrato
- Identity: organizzatore registrato o modificato; addetto creato, disattivato o riattivato
- Notification: esito degli avvisi

## Requisiti

Fonte: `docs/requisiti/` (sorgenti LaTeX). Versioni in testo semplice, più comode da leggere: `docs/requisiti/casi-d-uso.txt` e `docs/requisiti/contesto-e-regole.txt`.

Casi d'uso per microservizio:
- **Identity:** UC-ACC-01 registrazione cliente, UC-ACC-02 autenticazione, UC-ACC-03 accesso con Google (Could), UC-ADM-01 registrare un organizzatore con il suo account gestore, UC-STF-01 gestire gli account dello staff.
- **Event:** UC-CAT-01 catalogo (pagina pubblica dell'organizzatore: Could), UC-EVT-01 creare, UC-EVT-02 modificare (avvisi email: Should), UC-EVT-04 pubblicare, UC-EVT-05 mappa dei posti (Could), UC-EVT-06 pagina pubblica e biglietti personalizzati (Could), UC-ADM-02 categorie di evento, UC-ADM-04 ricerca eventi della piattaforma (dati di vendita: Should).
- **Reservation:** UC-EVT-03 categorie di biglietto, UC-ACQ-01 prenotare, UC-ACQ-02 posti sulla mappa (Could), UC-ACQ-04 scadenza delle prenotazioni.
- **Order e Payment:** UC-ACQ-03 completare l'acquisto (pagamento simulato: Must; provider esterno ed email di conferma: Should), UC-REP-01 ordini e biglietti dell'organizzatore, UC-ADM-03 commissione della piattaforma.
- **Ticket:** UC-ACQ-05 consultare e stampare i propri biglietti, UC-STF-02 assegnare lo staff agli eventi, UC-ACS-01 eventi assegnati, UC-ACS-02 verificare un biglietto, UC-ACS-03 registrare un ingresso.
- **Analytics (Should):** UC-REP-02, UC-REP-03, UC-REP-04.
- **Review (Could):** UC-CAT-02.

Parametri di sistema (valori iniziali, da tenere in configurazione):
- durata della prenotazione: 10 minuti;
- massimo 4 biglietti per prenotazione, contando tutte le categorie;
- attesa massima dell'esito del pagamento: 2 minuti dal passaggio a "In pagamento";
- aliquota iniziale della commissione: 5% (valori ammessi da 0% a 99%, al massimo due decimali, storico non modificabile);
- anticipo di apertura dei varchi: 120 minuti.

Stati:
- **Evento:** Bozza → Pubblicato (su richiesta dell'organizzatore) → In corso → Concluso (automatici, nel fuso orario del luogo).
- **Prenotazione:** Attiva, In pagamento, Convertita in acquisto, Scaduta, Annullata. Il rilascio dei posti ha effetto una sola volta. Se il pagamento è rifiutato, la prenotazione torna Attiva solo se la scadenza originaria non è passata.
- **Ordine:** In attesa di pagamento, Pagato (registra data e ora, importo lordo, aliquota, commissione, ricavo netto), Completato (tutti i biglietti emessi; solo questi ordini contano nei report), Annullato. Un esito positivo arrivato dopo l'annullamento non riapre l'ordine.
- **Biglietto:** Emesso, Utilizzato. **Posto:** Libero, Riservato, Venduto.
- **Finestra di ingresso:** da 120 minuti prima dell'inizio (incluso) fino alla fine (esclusa), nel fuso orario dell'evento.

Regole chiave:
- Una sola prenotazione attiva per cliente ed evento. Una richiesta ripetuta non crea doppioni.
- Controllo della disponibilità e riserva in un'unica operazione: niente vendite oltre la capienza.
- Controllo "non ancora usato" e marcatura "usato" in un'unica operazione indivisibile. Se lo staff ritenta la stessa richiesta, riceve l'esito originale, segnalato come "recuperato".
- Isolamento dei tenant: un organizzatore vede e modifica solo i propri dati.
- Gestore e staff ricevono credenziali temporanee e devono cambiare la password al primo accesso. Il codice identificativo dell'addetto è univoco e non cambia mai. Gli account dello staff si disattivano e si riattivano, ma non si cancellano.
- Il primo amministratore è creato all'installazione. All'avvio esiste un insieme iniziale di categorie di evento. I biglietti sono al portatore.

Esclusioni (non implementare): ritiro di eventi da parte dell'admin, unione di categorie, reset delle credenziali, cambio email di gestore e staff, uscita e rientro con lo stesso biglietto, annullamento di un ingresso, verifica senza connessione (check-in offline), storico degli eventi conclusi per lo staff, rimborso automatico.

## Fonti del codice

Il professore ha detto che i pezzi del progetto si trovano in rete: il sistema si compone unendo microservizi presi da progetti open source. Dettagli completi in `docs/fonti-codice.md`.

- **Base principale: EventFlow di galtsevEgor** — https://github.com/galtsevEgor/EventFlow (analizzato al commit `04d1f7f` del 12/11/2026). Microservizi NestJS, RabbitMQ (exchange topic con `amqplib`), Prisma + PostgreSQL per ogni servizio, Keycloak, Kubernetes, pnpm + Turborepo, ESLint + Prettier, test con `node --test`.
- Attenzione su EventFlow: non ha README né documentazione; testi dell'interfaccia e messaggi d'errore sono in russo e vanno tradotti in italiano.
- Altre fonti: Delivery Plus, BetterBasket, nestjs/example-multi-tenant-saas, Tadkira/boarding-pass-service, Eventa.

## Stato attuale

- Ramo `fase-0`: scheletro da EventFlow, testi in italiano, sito multiutente avviabile con Docker Compose (`docs/DEPLOY.md`).
- Cosa funziona e cosa manca rispetto alla traccia: `docs/STATO.md`. Origine di ogni file: `docs/FONTI.md`.
- Sul PC non c'è Node: build, lint e test si eseguono dentro l'immagine Docker `saes-ops:latest`.

## Piano di lavoro

- **Fase 0 — Scheletro.** Copia da EventFlow `packages/`, `infra/`, `apps/` e `services/`. Togli quello che la relazione non chiede (elenco in `docs/fonti-codice.md`). Riorganizza i servizi come nel diagramma. Crea `docs/FONTI.md`.
- **Fase 1 — Percorso d'acquisto (tutto Must).** Evento pubblicato → prenotazione → pagamento simulato → ordine pagato → biglietti con QR → ingresso al varco. Esempio guida: `docs/esempio-ticket-service.md`.
- **Fase 2 — Organizzatore, staff e admin (Must).** Registrazione degli organizzatori, account dello staff, assegnazioni agli eventi, categorie di evento, commissione con storico, ordini dell'organizzatore, ricerca admin.
- **Fase 3 — Should.** Stripe in modalità test, email (Notification), cruscotti (Analytics).
- **Fase 4 — Could.** Accesso con Google, mappa dei posti, pagina pubblica, recensioni.
- **In parallelo:** un Dockerfile per servizio, manifest Kubernetes, Jenkinsfile (lint, test, build delle immagini, deploy), seguendo i laboratori del professore. EventFlow usa GitHub Actions: la pipeline va riscritta per Jenkins.

## Convenzioni

- TypeScript in modalità strict. NestJS con moduli, controller, servizi e dependency injection.
- Un database PostgreSQL per ogni servizio, con accesso tramite Prisma (come EventFlow).
- RabbitMQ con un exchange di tipo topic, come nel Lab7 del professore. Chiavi di instradamento (routing key) in italiano, nella forma `<entità>.<evento>`:
  `evento.creato`, `evento.pubblicato`, `evento.modificato`, `prenotazione.scaduta`, `prezzi.aggiornati`, `pagamento.esito`, `ordine.pagato`, `ordine.completato`, `ordine.annullato`, `biglietti.emessi`, `ingresso.registrato`, `organizzatore.registrato`, `organizzatore.modificato`, `addetto.creato`, `addetto.disattivato`, `addetto.riattivato`, `avvisi.esito`.
- Messaggi in uscita con la tabella outbox (salvati nella stessa transazione del dato) e in entrata con la tabella inbox (ogni messaggio elaborato una sola volta), come fa EventFlow.
- Le richieste dei client passano sempre dall'API Gateway.
- Testi dell'interfaccia e messaggi d'errore in italiano.
- Ogni servizio ha i suoi test automatici. Le regole di concorrenza (overselling, doppio ingresso) hanno un test dedicato.
- Commit nel formato Conventional Commits: `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
