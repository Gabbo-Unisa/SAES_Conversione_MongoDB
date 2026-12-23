# User story e sprint

> **Superato dal 22/12/2026.** La versione da usare è [BACKLOG.md](BACKLOG.md), che unisce queste storie al piano su
> Jira. Le sigle qui sotto sono quelle vecchie.

Gruppo 6, progetto SAES-OPS. Aggiornato al 22/12/2026.

La traccia diventa **51 carte**: 40 user story, 7 storie tecniche e 4 consegne. La proposta le divide
in tre sprint. I task non ci sono ancora: li ricaviamo dopo, una storia alla volta.

Il codice di quasi tutte le storie esiste già in questa repo di prova. Una storia però è **Fatta** solo
quando quel codice è nella repo ufficiale, passa la pipeline e funziona sul sito. Gli sprint servono a
questo: portare i pezzi uno alla volta, rivederli, provarli e scrivere quello che manca.

## 1. Come si legge una carta

- **La frase** «Come … voglio … per …» dice chi chiede la funzione, che cosa vuole e perché.
- **L'elenco sotto la frase** contiene i criteri di accettazione, cioè le condizioni da provare prima di
  dire che la storia è Fatta. Ognuno diventerà almeno un caso di test del Software Development Report.
- **La sigla** dice il tipo di carta. `US` è una storia di chi usa il sistema. `ST` è una storia
  tecnica: serve al gruppo per costruire e distribuire il sistema. `DOC` è una consegna.
- **La priorità** è quella della traccia: Must (obbligatoria), Should (desiderabile), Could
  (facoltativa).
- **Lo stato nel codice** è una fotografia di questa repo a oggi:
  - `scritto`: il codice c'è e ha già dei test o una prova nel browser;
  - `da provare`: il codice c'è, ma manca una prova con un servizio, un accesso o un telefono vero;
  - `parziale`: manca un pezzo, indicato nella carta;
  - `da fare`: non c'è ancora.

Lo stato viene da `docs/STATO.md`, da `PIANO.md` e dalla lettura del codice. I test non sono stati
rilanciati per scrivere questo documento.

I numeri nelle storie (10 minuti, 4 biglietti, 2 minuti, 5%, 120 minuti) sono i valori iniziali del
Requirements Document e stanno nella configurazione. Quello che il Requirements Document esclude non ha
una carta: per esempio il rimborso automatico, il recupero della password e il varco senza connessione.

## 2. La lavagna

| Colonna | Che cosa contiene | Limite |
|---|---|---|
| Backlog | Le carte degli sprint successivi | nessuno |
| Da fare | Le carte dello sprint in corso | nessuno |
| In corso | Le carte su cui qualcuno sta lavorando | 4, una a testa |
| In revisione | Le carte finite, da far controllare a un'altra persona | 3 |
| Fatto | Le carte che rispettano la definizione di Fatto | nessuno |
| Scartato | Le carte che decidiamo di non fare, con il motivo | nessuno |

Il limite è la regola centrale di Kanban. Se una colonna è piena non si comincia altro: si aiuta a
finire quello che c'è.

Ogni carta porta la priorità, la sigla con il titolo, il tipo e **un solo responsabile**. Il nome serve
anche all'esame, perché all'orale ognuno discute il proprio contributo (traccia p. 16). Per la priorità
usiamo i colori dell'esempio di lavagna nelle slide di SAES (lezione 4): rosso, giallo, azzurro.

**Definizione di Fatto.** Una carta passa in Fatto quando:

1. tutti i suoi criteri di accettazione sono stati provati;
2. il codice è nella repo ufficiale e un'altra persona del gruppo lo ha rivisto;
3. i test passano nella pipeline di Jenkins;
4. la storia è stata provata sul sito in esecuzione (dallo Sprint 2, sulle VM);
5. i documenti e i contratti delle API toccati dalla storia sono aggiornati.

**Da dire all'esame.** Kanban da solo non prevede sprint: gli sprint vengono da Scrum
([confronto di Atlassian](https://www.atlassian.com/agile/kanban/kanban-vs-scrum)). Noi usiamo la lavagna
con i limiti di Kanban e le scadenze fisse di Scrum. Questa unione si chiama **Scrumban**.

## 3. Gli sprint proposti

Il numero di sprint dipende dall'appello. La consegna va fatta almeno tre giorni lavorativi prima dello
scritto (traccia p. 15).

| Se presentiamo | Consegna entro | Tempo da oggi | Sprint possibili |
|---|---|---|---|
| lunedì 18/01/2027 (appello SAES) | mercoledì 13/01 | 3 settimane | 2, da circa 10 giorni |
| martedì 26/01/2027 (appello DevOps) | giovedì 21/01 | 4 settimane | 2, da due settimane |
| **martedì 09/02/2027 (tutti e due)** | **giovedì 04/02** | **6 settimane** | **3, da due settimane** |

Le date vengono dalle schede dei corsi, lette il 22/12/2026:
[SAES](https://docenti.unisa.it/004322/didattica?anno=2026&id=521591) e
[DevOps](https://docenti.unisa.it/004322/didattica?anno=2026&id=521640). Le schede elencano gli appelli
ma non dicono quale sia lo «scritto» di cui parla la traccia: **va chiesto ai docenti**.

**Proposta: tre sprint, per il 9 febbraio.** Il codice delle funzioni è quasi pronto. Il lavoro lungo è
un altro: Kubernetes, deploy, HTTPS, prova di carico e relazione. Dipende dalle VM e cade in parte
durante le feste, quindi serve margine.

In ogni sprint le carte sono in ordine: si prende la prima libera dall'alto. Ogni sprint finisce con una
dimostrazione e con una foto della lavagna, che servono per il Software Development Report.

### Sprint 1 (23/12 – 05/01): si crea un evento e si compra un biglietto

Dimostrazione finale: l'amministratore registra un organizzatore, che pubblica un evento. Un cliente si
registra, prenota, paga e stampa il biglietto.

ST-01 e ST-04 vengono prima di tutto, perché senza repo e pipeline nessuna carta può diventare Fatta.
In questo sprint controlliamo anche di poter entrare in tutte e due le VM.

| Carta | Titolo | Per chi | Priorità | Nel codice |
|---|---|---|---|---|
| [ST-01](#st-01-repo-ufficiale-e-rami) | Repo ufficiale e rami | Gruppo | Must | parziale |
| [ST-04](#st-04-controllo-automatico-a-ogni-push) | Controllo automatico a ogni push | Gruppo | Must | da fare |
| [ST-02](#st-02-unimmagine-docker-per-servizio) | Un'immagine Docker per servizio | Gruppo | Must | scritto |
| [US-02](#us-02-accedere-con-il-proprio-ruolo) | Accedere con il proprio ruolo | Tutti | Must | scritto |
| [US-31](#us-31-registrare-un-organizzatore) | Registrare un organizzatore | Amministratore | Must | scritto |
| [US-14](#us-14-creare-un-evento) | Creare un evento | Organizzatore | Must | scritto |
| [US-15](#us-15-configurare-le-categorie-di-biglietto) | Configurare le categorie di biglietto | Organizzatore | Must | scritto |
| [US-16](#us-16-pubblicare-un-evento) | Pubblicare un evento | Organizzatore | Must | scritto |
| [US-04](#us-04-cercare-gli-eventi) | Cercare gli eventi | Cliente | Must | scritto |
| [US-05](#us-05-vedere-il-dettaglio-di-un-evento) | Vedere il dettaglio di un evento | Cliente | Must | scritto |
| [US-01](#us-01-registrarsi-come-cliente) | Registrarsi come cliente | Cliente | Must | scritto |
| [US-07](#us-07-prenotare-i-biglietti) | Prenotare i biglietti | Cliente | Must | scritto |
| [US-08](#us-08-rimettere-in-vendita-i-biglietti-non-pagati) | Rimettere in vendita i biglietti non pagati | Cliente | Must | scritto |
| [US-09](#us-09-comprare-con-il-pagamento-simulato) | Comprare con il pagamento simulato | Cliente | Must | scritto |
| [US-12](#us-12-vedere-e-stampare-i-biglietti) | Vedere e stampare i biglietti | Cliente | Must | scritto |
| [DOC-01](#doc-01-requirements-document-con-gli-attributi-di-qualità) | Requirements Document con gli attributi di qualità | Gruppo | Must | parziale |

### Sprint 2 (06/01 – 19/01): si entra all'evento, e il sistema è online

Dimostrazione finale: sul sito che gira nelle VM, in HTTPS, un addetto legge un QR con il telefono e
registra l'ingresso. Al secondo tentativo lo stesso biglietto viene rifiutato.

| Carta | Titolo | Per chi | Priorità | Nel codice |
|---|---|---|---|---|
| [ST-05](#st-05-il-sistema-su-kubernetes) | Il sistema su Kubernetes | Gruppo | Must | da fare |
| [ST-06](#st-06-deploy-automatico-sulle-vm) | Deploy automatico sulle VM | Gruppo | Must | da fare |
| [US-40](#us-40-usare-una-connessione-cifrata) | Usare una connessione cifrata | Tutti | Must | da fare |
| [US-22](#us-22-gestire-gli-account-dello-staff) | Gestire gli account dello staff | Organizzatore | Must | scritto |
| [US-23](#us-23-assegnare-lo-staff-agli-eventi) | Assegnare lo staff agli eventi | Organizzatore | Must | scritto |
| [US-24](#us-24-vedere-gli-eventi-assegnati) | Vedere gli eventi assegnati | Staff | Must | scritto |
| [US-25](#us-25-verificare-un-biglietto) | Verificare un biglietto | Staff | Must | scritto |
| [US-26](#us-26-registrare-un-ingresso) | Registrare un ingresso | Staff | Must | scritto |
| [US-36](#us-36-lavorare-al-varco-dal-telefono) | Lavorare al varco dal telefono | Staff | Must | da provare |
| [US-35](#us-35-usare-il-servizio-dal-telefono) | Usare il servizio dal telefono | Cliente | Must | da provare |
| [US-17](#us-17-modificare-un-evento) | Modificare un evento | Organizzatore | Must | scritto |
| [US-27](#us-27-consultare-ordini-e-biglietti-emessi) | Consultare ordini e biglietti emessi | Organizzatore | Must | scritto |
| [US-32](#us-32-gestire-le-categorie-di-evento) | Gestire le categorie di evento | Amministratore | Must | scritto |
| [US-33](#us-33-impostare-la-commissione) | Impostare la commissione | Amministratore | Must | scritto |
| [US-34](#us-34-cercare-tra-gli-eventi-di-tutti) | Cercare tra gli eventi di tutti | Amministratore | Must | scritto |
| [US-37](#us-37-tenere-separati-i-dati-degli-organizzatori) | Tenere separati i dati degli organizzatori | Organizzatore | Must | scritto |
| [ST-03](#st-03-test-automatici) | Test automatici | Gruppo | Must | parziale |
| [DOC-02](#doc-02-architecture-document) | Architecture Document | Gruppo | Must | parziale |

### Sprint 3 (20/01 – 02/02): il sistema regge, e si completa

Dimostrazione finale: una prova di carico, un servizio spento mentre il resto continua a funzionare, poi
i cruscotti e la mappa dei posti.

Se il tempo non basta si toglie prima una Could, poi una Should. Le Must e le consegne non si toccano.

| Carta | Titolo | Per chi | Priorità | Nel codice |
|---|---|---|---|---|
| [US-38](#us-38-comprare-anche-allapertura-delle-vendite) | Comprare anche all'apertura delle vendite | Cliente | Must | da fare |
| [US-39](#us-39-continuare-a-comprare-durante-un-guasto) | Continuare a comprare durante un guasto | Cliente | Must | parziale |
| [DOC-03](#doc-03-software-development-report) | Software Development Report | Gruppo | Must | da fare |
| [US-10](#us-10-pagare-con-un-servizio-esterno-di-prova) | Pagare con un servizio esterno di prova | Cliente | Should | da provare |
| [US-11](#us-11-ricevere-la-conferma-via-email) | Ricevere la conferma via email | Cliente | Should | scritto |
| [US-28](#us-28-vedere-il-cruscotto-delle-vendite) | Vedere il cruscotto delle vendite | Organizzatore | Should | da provare |
| [US-29](#us-29-vedere-il-cruscotto-della-piattaforma) | Vedere il cruscotto della piattaforma | Amministratore | Should | da provare |
| [US-30](#us-30-seguire-vendite-e-commissioni) | Seguire vendite e commissioni | Amministratore | Should | da provare |
| [US-18](#us-18-sapere-se-levento-cambia) | Sapere se l'evento cambia | Cliente | Should | da provare |
| [US-19](#us-19-configurare-la-mappa-dei-posti) | Configurare la mappa dei posti | Organizzatore | Could | parziale |
| [US-13](#us-13-scegliere-i-posti-sulla-mappa) | Scegliere i posti sulla mappa | Cliente | Could | da provare |
| [US-20](#us-20-personalizzare-la-pagina-pubblica) | Personalizzare la pagina pubblica | Organizzatore | Could | scritto |
| [US-21](#us-21-personalizzare-i-biglietti) | Personalizzare i biglietti | Organizzatore | Could | scritto |
| [US-06](#us-06-recensire-un-evento) | Recensire un evento | Cliente | Could | scritto |
| [US-03](#us-03-accedere-con-google) | Accedere con Google | Cliente | Could | da provare |
| [ST-07](#st-07-preparare-le-vm-con-un-comando) | Preparare le VM con un comando | Gruppo | Could | da fare |
| [DOC-04](#doc-04-presentazione-e-consegna) | Presentazione e consegna | Gruppo | Must | da fare |

### Se scegliamo due sprint

- **Sprint 1:** le carte dello Sprint 1 qui sopra, più US-17, US-22, US-23, US-24, US-25, US-26, US-27,
  US-32, US-33 e US-34. Alla fine tutte le funzioni Must sono nella repo ufficiale.
- **Sprint 2:** tutte le altre Must, comprese le tre consegne rimaste. Le Should e le Could già scritte
  entrano solo se avanza tempo.
- **Scartate:** ST-07 e la parte mancante di US-19.

## 4. Da decidere insieme

| Decisione | Proposta | Perché |
|---|---|---|
| Appello e numero di sprint | 9 febbraio, tre sprint | Lo stesso giorno ci sono i due appelli e resta tempo per la parte sulle VM |
| Chi cura quali carte | Ognuno prende un'area intera più una storia tecnica, non carte sparse | All'orale è più facile spiegare un pezzo completo |
| Numeri degli attributi di qualità | Partire dall'esempio delle slide di SAES: 500 utenti, 2000 richieste in 30 secondi, risposta media sotto i 2 secondi | Senza numeri US-38 e DOC-01 non si possono chiudere |
| Rami di Git | GitFlow, con un ramo per storia: `feature/US-07` | È nelle slide e lascia il tempo di rivedere il codice prima di unirlo |
| Dove stanno la lavagna e il codice da consegnare | GitHub, con la sua bacheca (GitHub Projects) | La traccia chiede un link GitHub o GitLab (p. 15), mentre la repo ufficiale sta sulla VM |
| Dove stanno le tre copie di MongoDB | Due su una VM e una sull'altra, scrivendolo nell'Architecture Document | Il database lavora se è attiva la maggioranza delle copie. Così si sopporta la caduta della seconda VM, non della prima. Con due sole VM non si può fare di meglio |

## 5. Le user story

### Account e accesso

#### US-01: Registrarsi come cliente

**Must** · traccia p. 3 · UC-ACC-01

Come visitatore voglio creare un account con la mia email, per comprare i biglietti e ritrovarli.

- Inserisco nome, cognome, email e password. Se un dato manca o non è valido, vedo quale correggere.
- Finita la registrazione sono già dentro, come cliente.
- Se l'email è già registrata non nasce un secondo account: il sito mi propone di accedere.
- La password ha almeno 8 caratteri e nel database non è mai leggibile.
- Se stavo scegliendo dei biglietti, torno a quella scelta.

#### US-02: Accedere con il proprio ruolo

**Must** · traccia p. 3 e p. 8 · UC-ACC-02

Come utente registrato (cliente, gestore, addetto o amministratore) voglio accedere con email e password,
per arrivare alle funzioni del mio ruolo.

- Dopo l'accesso arrivo nell'area del mio ruolo, oppure alla pagina che avevo chiesto, se posso vederla.
- Una password temporanea va cambiata prima di proseguire.
- Con una password sbagliata o un account disattivato leggo lo stesso messaggio generico.
- Dopo troppi tentativi falliti l'accesso si blocca per un po'.
- Dopo un periodo senza attività la sessione scade (oggi 30 minuti).

#### US-03: Accedere con Google

**Could** · traccia p. 4 · UC-ACC-03

Come cliente voglio entrare con il mio account Google, per non dover ricordare un'altra password.

- Al primo accesso nasce un account cliente, collegato al mio account Google.
- Se ho già un account con la stessa email, lo collego solo dopo aver scritto la password e confermato.
- Se annullo torno alla pagina di partenza. Se Google non risponde posso entrare con email e password.
- Gestori, addetti e amministratori non possono usarlo.

**Da provare:** il collegamento a un account già esistente, con un account Google vero.

**Attenzione:** Google non accetta indirizzi IP. Per usarlo sulle VM serve un nome di dominio con HTTPS.

### Catalogo

#### US-04: Cercare gli eventi

**Must** · traccia p. 3 · UC-CAT-01

Come cliente voglio sfogliare e cercare gli eventi, per trovare quello che mi interessa.

- Vedo il catalogo anche senza un account.
- Compaiono solo gli eventi Pubblicati e In corso, in ordine di data. Le bozze non compaiono mai.
- Cerco per testo, categoria, date, luogo e organizzatore, anche insieme.
- Per ogni evento vedo titolo, data, luogo, categoria, copertina e prezzo minimo.
- Se non c'è nessun risultato il sito me lo dice e posso cambiare i filtri.

#### US-05: Vedere il dettaglio di un evento

**Must** · traccia p. 3 · UC-CAT-01

Come cliente voglio vedere descrizione, prezzi e disponibilità di un evento, per decidere se comprare.

- Vedo descrizione, organizzatore, data e ora, luogo e copertina.
- Per ogni categoria di biglietto vedo prezzo, periodo di vendita e disponibilità.
- Una categoria esaurita, chiusa o non ancora in vendita è segnalata e non si può scegliere.
- Il link diretto a un evento pubblicato si apre senza passare dal catalogo.

#### US-06: Recensire un evento

**Could** · traccia p. 4 · UC-CAT-02

Come cliente voglio dare un voto a un evento a cui ho partecipato, per aiutare gli altri a scegliere.

- Posso farlo solo se l'evento è Concluso e almeno un mio biglietto è stato usato. Altrimenti leggo perché.
- Do un voto da 1 a 5. Il commento è facoltativo.
- Vale una sola recensione per cliente ed evento, anche se la invio due volte nello stesso istante.
- Tutti vedono la media e le recensioni nel dettaglio dell'evento.

### Acquisto

#### US-07: Prenotare i biglietti

**Must** · traccia p. 3 e p. 8 · UC-ACQ-01

Come cliente voglio tenere da parte i biglietti mentre completo l'acquisto, per non perderli a favore di
altri.

- Scelgo le quantità per ogni categoria, al massimo 4 biglietti in tutto.
- Dopo la conferma i biglietti sono riservati a me per 10 minuti e vedo il conto alla rovescia.
- Li ottengo tutti o nessuno. Se non bastano, vedo la disponibilità aggiornata.
- Se 100 clienti chiedono insieme l'ultimo biglietto, lo ottiene uno solo.
- Ho una sola prenotazione aperta per evento: la riuso, la sostituisco o la annullo. Un doppio clic non
  ne crea due.
- Se prezzo, data o luogo cambiano mentre scelgo, vedo la differenza e devo confermare di nuovo.

#### US-08: Rimettere in vendita i biglietti non pagati

**Must** · traccia p. 3 · UC-ACQ-04

Come cliente voglio che i biglietti prenotati e non pagati tornino in vendita, per poterli comprare io.

- Dopo 10 minuti senza pagamento la prenotazione è Scaduta e i biglietti tornano disponibili.
- Se il pagamento è già partito, i biglietti restano riservati fino all'esito, al massimo 2 minuti.
- Ogni biglietto torna disponibile una volta sola, anche se la scadenza viene segnalata più volte.
- Se pagamento e scadenza arrivano insieme vale un solo esito. Un biglietto venduto non torna in vendita.
- I biglietti si possono prenotare di nuovo solo se le vendite sono ancora aperte.

#### US-09: Comprare con il pagamento simulato

**Must** · traccia p. 3 e p. 8 · UC-ACQ-03

Come cliente voglio pagare i biglietti prenotati, per concludere l'acquisto.

- Prima di pagare vedo biglietti, totale, tempo rimasto, data e luogo.
- Se il pagamento riesce l'ordine è Pagato. Quando tutti i biglietti sono pronti diventa Completato.
- L'ordine registra importo lordo, aliquota, commissione e ricavo netto.
- Se il pagamento è rifiutato posso riprovare finché la prenotazione è valida.
- Se l'esito non arriva entro 2 minuti l'ordine è Annullato. Un esito arrivato dopo non lo riapre.
- La stessa richiesta inviata più volte produce un solo ordine e un solo pagamento.

#### US-10: Pagare con un servizio esterno di prova

**Should** · traccia p. 4 · UC-ACQ-03 (6a)

Come cliente voglio pagare con carta o PayPal, per usare il metodo che preferisco.

- Scelgo il metodo a ogni tentativo. Il pagamento simulato resta sempre disponibile.
- Il servizio esterno lavora in modalità di prova: non si muove denaro vero.
- L'esito arriva da solo e viene elaborato una volta sola, anche se il servizio lo ripete.
- Se il servizio non risponde vedo un messaggio chiaro e la prenotazione resta valida fino alla scadenza.

**Da provare:** un acquisto con le chiavi di prova vere. In un punto `PIANO.md` lo dà per provato il 15/12,
in un altro lo dà ancora da fare.

**Attenzione:** le VM si raggiungono solo dal campus o con la VPN, quindi Stripe non può chiamarle. Gli
esiti arrivano grazie al container `stripe`, che apre lui la connessione verso Stripe. Va controllato che
le VM possano uscire su Internet: serve anche per le email e per Google.

#### US-11: Ricevere la conferma via email

**Should** · traccia p. 4 · UC-ACQ-03 (9a, 9b)

Come cliente voglio un'email dopo l'acquisto, per avere una conferma e il link ai biglietti.

- L'email parte quando l'ordine è Completato e contiene il link all'ordine.
- Per ogni ordine arriva una sola email.
- Se l'invio fallisce il sistema riprova. L'acquisto resta valido in ogni caso.

#### US-12: Vedere e stampare i biglietti

**Must** · traccia p. 3 · UC-ACQ-05

Come cliente voglio vedere e stampare i miei biglietti con il QR, per presentarli all'ingresso.

- Vedo solo i miei biglietti.
- Ogni biglietto ha un QR e un codice unici, più evento, data, luogo, categoria, stato e posto, se c'è.
- La stampa contiene lo stesso QR e, sotto, il codice completo in chiaro.
- Un biglietto già usato mostra la data e l'ora dell'ingresso.
- Se l'ordine è pagato ma i biglietti non sono pronti, leggo «Biglietti in preparazione».

#### US-13: Scegliere i posti sulla mappa

**Could** · traccia p. 4 · UC-ACQ-02

Come cliente voglio scegliere i posti su una mappa interattiva, per decidere dove sedermi.

- Vedo settori, file e posti, ognuno con categoria, prezzo e stato (Libero, Riservato, Venduto).
- Aggiungo e tolgo posti, e il totale si aggiorna.
- Valgono le regole di US-07: al massimo 4 posti, 10 minuti, tutti o nessuno.
- Se due clienti confermano insieme lo stesso posto, lo ottiene uno solo. L'altro vede quali posti ha
  perso.

**Da provare:** due clienti veri sullo stesso posto, sul sito nuovo.

### Gestione degli eventi

#### US-14: Creare un evento

**Must** · traccia p. 5 · UC-EVT-01

Come organizzatore voglio preparare un evento in bozza, per pubblicarlo quando è pronto.

- Inserisco titolo, descrizione, categoria, inizio e fine, luogo e immagine di copertina.
- Posso salvare una bozza incompleta e riprenderla più tardi.
- La bozza la vede solo la mia organizzazione.
- Scelgo solo tra le categorie di evento attive e posso riusare un luogo già inserito.
- Una fine prima dell'inizio o un'immagine non ammessa sono rifiutate, e vedo che cosa correggere.

#### US-15: Configurare le categorie di biglietto

**Must** · traccia p. 5 · UC-EVT-03

Come organizzatore voglio definire categorie, prezzi, quantità e periodi di vendita, per vendere alle mie
condizioni.

- Per ogni categoria indico nome, prezzo (anche zero), quantità (almeno uno) e periodo di vendita.
- Le vendite devono chiudersi entro l'inizio dell'evento.
- La quantità non può scendere sotto i biglietti venduti o riservati, neanche se qualcuno prenota in
  quel momento.
- Il prezzo nuovo vale solo per le prenotazioni successive.
- Una categoria con biglietti venduti o riservati non si elimina: posso solo chiuderne le vendite.

#### US-16: Pubblicare un evento

**Must** · traccia p. 5 · UC-EVT-04

Come organizzatore voglio pubblicare un evento pronto, per metterne in vendita i biglietti.

- Se manca qualcosa vedo l'elenco completo e dove correggere.
- Prima di confermare vedo un riepilogo. Se intanto la bozza è cambiata devo rivederlo.
- Dopo la conferma l'evento è nel catalogo e non può tornare in Bozza.
- Se nessun addetto è assegnato ricevo un avviso, ma posso proseguire.
- Gli stati In corso e Concluso scattano da soli, nel fuso orario del luogo.

#### US-17: Modificare un evento

**Must** · traccia p. 5 · UC-EVT-02

Come organizzatore voglio correggere un evento anche dopo la pubblicazione, per dare ai clienti dati
giusti.

- Se l'evento è in Bozza o Pubblicato cambio tutto. Se è In corso cambio solo descrizione e copertina. Se è
  Concluso non cambio nulla.
- Se cambio data, ora o luogo di un evento pubblicato, vedo il prima e il dopo e devo confermare.
- Il nuovo inizio deve essere nel futuro e dopo la chiusura delle vendite.
- I biglietti già emessi restano validi, con lo stesso codice.
- Una modifica che toglierebbe posti riservati o venduti è rifiutata, con l'elenco dei posti.

#### US-18: Sapere se l'evento cambia

**Should** · estensione del gruppo, la traccia non lo chiede · UC-EVT-02 (3a, 8a)

Come cliente voglio un'email se cambiano data, ora o luogo, per non presentarmi nel momento o nel posto
sbagliato.

- La ricevo se ho una prenotazione attiva, un pagamento in corso o un biglietto per quell'evento.
- L'email dice che cosa è cambiato e i nuovi valori.
- L'organizzatore vede se l'invio è riuscito, riuscito in parte o fallito.
- La modifica resta salvata anche se l'invio fallisce.

**Da provare:** con l'accesso vero di un gestore e un evento con biglietti venduti.

#### US-19: Configurare la mappa dei posti

**Could** · traccia p. 6 · UC-EVT-05

Come organizzatore voglio disegnare la mappa dei posti di un luogo, per vendere posti numerati.

- Definisco settori, file e posti, e vedo l'anteprima.
- Salvo la mappa per il luogo e la riuso in altri eventi.
- Associo settori, file o singoli posti alle categorie di biglietto. La quantità si calcola da sola.
- I posti senza categoria non sono in vendita.
- Un posto riservato o venduto non si può togliere e non può cambiare categoria.

**Manca:** oggi la mappa è salvata dentro l'evento, non nel luogo. Riusando un luogo si copia la mappa
dell'ultimo evento fatto lì.

#### US-20: Personalizzare la pagina pubblica

**Could** · traccia p. 6 · UC-EVT-06, UC-CAT-01 (6d)

Come organizzatore voglio una pagina pubblica con il mio stile, per farmi riconoscere.

- Scelgo nome visualizzato, logo, immagine di testata, descrizione, colori e contatti.
- Vedo l'anteprima prima di salvare.
- La pagina mostra i miei eventi Pubblicati e In corso e si apre dal dettaglio di un evento.
- Un'immagine non ammessa è rifiutata e resta la versione di prima.

#### US-21: Personalizzare i biglietti

**Could** · traccia p. 6 · UC-EVT-06 (1a)

Come organizzatore voglio biglietti con il mio logo e i miei colori, per renderli riconoscibili.

- Scelgo logo, colori e un testo aggiuntivo, e vedo l'anteprima.
- Il nuovo aspetto vale per tutte le stampe successive.
- QR, codice, evento, data, luogo, categoria e posto restano sempre leggibili.

### Gestione dello staff

#### US-22: Gestire gli account dello staff

**Must** · traccia p. 5 · UC-STF-01

Come organizzatore voglio creare e gestire gli account dei miei addetti, per farli lavorare ai varchi.

- Creo un addetto con nome, cognome ed email. Ricevo il suo codice identificativo e una password
  temporanea, mostrata una volta sola.
- Posso correggere nome e cognome. Email e codice non cambiano mai.
- Se disattivo un addetto, esce subito dal sistema e perde le assegnazioni agli eventi non conclusi.
- Posso riattivare un addetto, ma non eliminarlo.
- Vedo e gestisco solo i miei addetti.

#### US-23: Assegnare lo staff agli eventi

**Must** · traccia p. 5 · UC-STF-02

Come organizzatore voglio decidere quali addetti lavorano a ogni evento, per controllare chi sta ai
varchi.

- Assegno solo addetti attivi della mia organizzazione, e solo a eventi non conclusi.
- Posso assegnarli anche a una bozza: loro la vedono solo dopo la pubblicazione.
- Se tolgo un addetto, da subito non può più verificare biglietti né registrare ingressi.
- Gli ingressi che ha già registrato restano validi.

### Controllo degli accessi

#### US-24: Vedere gli eventi assegnati

**Must** · traccia p. 5 · UC-ACS-01

Come addetto voglio vedere i miei eventi, per sapere dove e quando lavoro.

- Vedo solo gli eventi che mi sono stati assegnati, Pubblicati o In corso, in ordine di data.
- Per ognuno vedo titolo, orario, luogo e se i varchi sono aperti.
- I varchi aprono 120 minuti prima dell'inizio e chiudono alla fine dell'evento.
- A varchi chiusi posso solo leggere i dati dell'evento.
- Se non ho eventi, o se vengo tolto da uno, il sistema me lo dice.

#### US-25: Verificare un biglietto

**Must** · traccia p. 5 · UC-ACS-02

Come addetto voglio controllare un biglietto con la fotocamera, per sapere se vale per il mio evento.

- Inquadro il QR oppure scrivo il codice a mano.
- L'esito è uno di questi: valido, sconosciuto, di un altro evento, già utilizzato.
- Se è già utilizzato vedo data, ora e codice dell'addetto che ha registrato l'ingresso.
- La verifica non cambia lo stato del biglietto.
- Non vedo mai i dati di chi ha comprato, né a quale altro evento appartiene il biglietto.
- L'esito arriva entro il tempo massimo fissato in DOC-01.

#### US-26: Registrare un ingresso

**Must** · traccia p. 5 e p. 8 · UC-ACS-03

Come addetto voglio registrare l'ingresso di chi ha un biglietto valido, per far valere ogni biglietto una
volta sola.

- Dopo la registrazione il biglietto è Utilizzato, con data, ora e il mio codice.
- Se due varchi leggono lo stesso biglietto nello stesso istante, l'ingresso è uno solo.
- Un biglietto già usato è rifiutato, e vedo quando e da chi è stato registrato.
- Se la connessione cade ripeto la stessa richiesta e ricevo l'esito originale, segnato come recuperato.
- Senza connessione non si registra nessun ingresso.

### Vendite e report

#### US-27: Consultare ordini e biglietti emessi

**Must** · traccia p. 5 · UC-REP-01

Come organizzatore voglio vedere gli ordini e i biglietti dei miei eventi, per seguire le vendite e
assistere i clienti.

- Vedo solo gli ordini Completati dei miei eventi, con cliente, numero di biglietti, lordo, commissione e
  netto.
- Cerco un ordine per codice, nome o email.
- Vedo i biglietti emessi e li filtro per stato e per categoria.
- Di ogni biglietto vedo solo le ultime cifre del codice, mai il codice completo né il QR.

#### US-28: Vedere il cruscotto delle vendite

**Should** · traccia p. 6 · UC-REP-02

Come organizzatore voglio un cruscotto delle mie vendite, per capire come vanno i miei eventi.

- Vedo biglietti venduti, vendite lorde, commissioni e ricavo netto, in totale e per evento.
- Filtro per evento e per periodo di acquisto.
- I numeri coincidono con gli ordini di US-27, al massimo con il ritardo fissato in DOC-01.
- Senza vendite vedo gli zeri e un messaggio, non un errore.

**Da provare:** con l'accesso vero di un gestore. Finora la pagina è stata vista con dati inventati.

#### US-29: Vedere il cruscotto della piattaforma

**Should** · traccia p. 7 · UC-REP-03

Come amministratore voglio sapere quanti eventi, biglietti e ingressi ci sono, per tenere sotto controllo
la piattaforma.

- Vedo eventi, biglietti venduti e ingressi registrati, in totale e per organizzatore.
- Filtro per organizzatore, stato dell'evento e periodo di svolgimento.
- Le bozze non contano, e una semplice verifica al varco non conta come ingresso.

**Da provare:** con l'accesso vero dell'amministratore.

#### US-30: Seguire vendite e commissioni

**Should** · traccia p. 7 · UC-REP-04, UC-ADM-04 (6a)

Come amministratore voglio seguire vendite lorde e commissioni, per sapere quanto incassa la piattaforma.

- Vedo vendite lorde e ricavi da commissione, in totale e per organizzatore.
- Filtro per organizzatore e per periodo di acquisto.
- Contano solo gli ordini Completati, ognuno con la commissione registrata al momento del pagamento.
- Scelto un organizzatore, vedo il dettaglio per evento.

**Da provare:** con l'accesso vero dell'amministratore.

### Amministrazione della piattaforma

#### US-31: Registrare un organizzatore

**Must** · traccia p. 7 · UC-ADM-01

Come amministratore voglio registrare un organizzatore e il suo gestore, per farlo vendere sulla
piattaforma.

- Il primo amministratore esiste già dall'installazione.
- L'organizzatore e l'account del gestore nascono insieme. Se qualcosa fallisce non resta nulla a metà.
- La password temporanea del gestore si vede una volta sola e va cambiata al primo accesso.
- Due organizzatori non possono avere la stessa denominazione, nemmeno cambiando le maiuscole.
- Vedo l'elenco, cerco per denominazione e modifico i dati.

#### US-32: Gestire le categorie di evento

**Must** · traccia p. 7 · UC-ADM-02

Come amministratore voglio gestire le categorie di evento, per tenere ordinato il catalogo.

- Al primo avvio alcune categorie esistono già.
- Aggiungo, rinomino, disattivo e riattivo. Due categorie non possono avere lo stesso nome.
- Una categoria disattivata non è più proposta, ma gli eventi già pubblicati la mantengono.
- Elimino una categoria solo se nessun evento già pubblicato la usa.

#### US-33: Impostare la commissione

**Must** · traccia p. 7 · UC-ADM-03

Come amministratore voglio impostare l'aliquota di commissione, per decidere quanto guadagna la
piattaforma.

- L'aliquota va da 0% a 99%, con al massimo due decimali. Si parte dal 5%.
- Prima di salvare devo confermare.
- La nuova aliquota vale per gli ordini pagati da quel momento. Quelli già pagati non cambiano.
- Lo storico dice chi l'ha cambiata, quando e da quanto a quanto. Nessuno lo può modificare.

#### US-34: Cercare tra gli eventi di tutti

**Must** · traccia p. 7 · UC-ADM-04

Come amministratore voglio cercare tra gli eventi di tutti gli organizzatori, per controllare che cosa c'è
sulla piattaforma.

- Vedo gli eventi Pubblicati, In corso e Conclusi di tutti. Le bozze non compaiono mai.
- Filtro per organizzatore, categoria, stato, date e testo.
- Apro il dettaglio in sola lettura.
- Da un evento passo alla pagina del suo organizzatore.

### Uso dal telefono

#### US-35: Usare il servizio dal telefono

**Must** · traccia p. 9 · vincolo «Interfacce per ruolo»

Come cliente voglio un'app sul telefono, per comprare e mostrare i biglietti ovunque mi trovi.

- Installo l'app dal browser e la apro dalla sua icona, a schermo intero.
- Dal telefono cerco, prenoto, pago e mostro il QR senza dover ingrandire la pagina.
- Senza connessione vedo un avviso chiaro, non una pagina di errore.

**Da provare:** su un telefono vero, dopo US-40. Senza HTTPS l'installazione non funziona.

#### US-36: Lavorare al varco dal telefono

**Must** · traccia p. 5 e p. 9 · vincolo «Interfacce per ruolo»

Come addetto voglio un'app con solo i miei eventi e il varco, per lavorare all'ingresso con il telefono.

- L'app mostra solo gli eventi assegnati e il varco.
- La fotocamera legge il QR sia dallo schermo di un telefono sia da un foglio stampato.
- Se la fotocamera non si apre posso scrivere il codice a mano.

**Da provare:** su un telefono vero, dopo US-40. Senza HTTPS il browser non apre la fotocamera.

### Qualità del servizio

#### US-37: Tenere separati i dati degli organizzatori

**Must** · traccia p. 8 · UC-ACC-02 (requisito speciale)

Come organizzatore voglio che nessun altro organizzatore veda o cambi i miei dati, per fidarmi della
piattaforma.

- Se chiedo i dati di un altro organizzatore, il sistema risponde come se non esistessero. Succede anche
  se scrivo a mano l'indirizzo della pagina.
- Il ruolo e l'organizzazione si controllano sul server a ogni richiesta, non solo nella pagina.
- Un test automatico lo prova per eventi, ordini, biglietti, staff e cruscotti.
- Nessun servizio legge il database di un altro servizio.

#### US-38: Comprare anche all'apertura delle vendite

**Must** · traccia p. 8 · attributo di qualità

Come cliente voglio riuscire a comprare anche quando siamo in tantissimi, per avere le stesse possibilità
degli altri.

- Una prova di carico usa il numero di utenti e il tempo di risposta fissati in DOC-01, e li rispetta.
- Durante la prova non si vende nemmeno un biglietto in più della quantità.
- Con più copie dei servizi più usati il sistema regge più richieste, e la prova lo dimostra con i numeri.

**Oggi:** i test provano che non si vende troppo, ma non quante richieste regge il sistema.

#### US-39: Continuare a comprare durante un guasto

**Must** · traccia p. 8 · attributo di qualità

Come cliente voglio che il sito funzioni anche se si rompe un pezzo, per non perdere il mio acquisto.

- Se si ferma una copia di un servizio, le altre rispondono e quella ferma riparte da sola.
- Se un servizio è fermo del tutto, vedo subito un messaggio chiaro e il resto del sito funziona.
- Se non risponde il servizio di pagamento o quello delle email, nessun ordine pagato si perde.
- Se si spegne una VM, il sistema si comporta come scritto nell'Architecture Document.

**Manca:** le prove con una copia ferma e con una VM spenta. C'è già il Circuit Breaker: se un servizio non
risponde, gli altri smettono di chiamarlo per un po' e danno subito un messaggio chiaro.

#### US-40: Usare una connessione cifrata

**Must** · traccia p. 8 · UC-ACC-02 (requisito speciale)

Come utente voglio una connessione cifrata, per non far leggere ad altri la mia password e i miei dati.

- Tutto il sito risponde in HTTPS. Chi arriva in HTTP viene portato su HTTPS.
- Il cookie che mi tiene collegato viaggia solo su HTTPS.
- I telefoni e i PC della dimostrazione riconoscono il certificato, senza avvisi di sicurezza.

**Oggi:** il gateway parla solo HTTP, quindi le password viaggiano in chiaro. `PIANO.md` prevede un
certificato creato con OpenSSL, come nel Lab 4.

## 6. Le storie tecniche

#### ST-01: Repo ufficiale e rami

**Must** · traccia p. 12, p. 13 e p. 15

Come gruppo vogliamo portare il codice nella repo ufficiale un pezzo alla volta, per rivederlo e saperlo
spiegare.

- Ogni storia ha il suo ramo. Entra nel ramo principale solo dopo la revisione di un'altra persona.
- Il README spiega il flusso dei rami e come si avvia il sistema.
- Esiste una copia su GitHub o GitLab da consegnare ai docenti.
- Nella storia di Git non ci sono password, chiavi o certificati privati.
- Restano fuori gli avanzi del progetto di partenza: il container di PostgreSQL, i nomi «eventflow», gli
  utenti e le raccolte di MongoDB che nessuno usa.

**Oggi:** la repo ufficiale esiste ma contiene solo il README.

#### ST-02: Un'immagine Docker per servizio

**Must** · traccia p. 9 e p. 12

Come gruppo vogliamo un'immagine per ogni servizio, per distribuirli e aggiornarli uno alla volta.

- Ogni servizio ha il suo Dockerfile e un'immagine che contiene solo quello che gli serve.
- Se cambia un servizio si ricostruisce solo la sua immagine.
- Un solo comando avvia tutto il sistema su un PC.

**Oggi:** le 13 immagini sono pronte, ma le modifiche non sono ancora salvate con un commit.

#### ST-03: Test automatici

**Must** · traccia p. 12

Come gruppo vogliamo test che girano da soli, per accorgerci subito se una modifica rompe qualcosa.

- Ogni servizio ha i suoi test. Le regole di concorrenza hanno test dedicati.
- Un test nel browser fa il percorso completo: acquisto, biglietto, ingresso al varco.
- Una raccolta Postman prova le API del percorso d'acquisto, come nel Lab 3.
- Ogni storia Must ha almeno un test che la prova, e la tabella dei casi di test lo dice.

**Manca:** i test nel browser (`tests/e2e`) cercano ancora i testi in russo del progetto di partenza. La
raccolta Postman non c'è.

#### ST-04: Controllo automatico a ogni push

**Must** · traccia p. 12

Come gruppo vogliamo che Jenkins controlli ogni modifica, per unire solo codice che funziona.

- Ogni push alla repo ufficiale fa partire la pipeline da solo, con l'hook di Git visto a lezione.
- La pipeline controlla lo stile, esegue i test e costruisce le immagini.
- Se un passo fallisce la pipeline si ferma e la modifica non viene unita.
- Il Jenkinsfile sta nella repo, insieme al codice.

**Oggi:** nella repo non c'è ancora. `PIANO.md` dice che forse se ne occupa un collega. Va chiarito subito,
perché le altre carte dello Sprint 1 ne hanno bisogno.

#### ST-05: Il sistema su Kubernetes

**Must** · traccia p. 8, p. 9 e p. 12

Come gruppo vogliamo far gestire i container a Kubernetes, per avere più copie dei servizi e farle
ripartire da sole.

- Ogni servizio ha il suo file di configurazione, con il numero di copie e i controlli di salute.
- Un servizio che si blocca viene riavviato da solo.
- Ogni servizio riceve solo i propri segreti.
- I dati di MongoDB e RabbitMQ restano dopo un riavvio.
- Tutto il sistema sta nella memoria delle due VM (16 GB ciascuna).

**Proposta:** K3s, la versione leggera di Kubernetes vista a lezione.

#### ST-06: Deploy automatico sulle VM

**Must** · traccia p. 12, p. 13 e p. 14

Come gruppo vogliamo che ogni versione approvata arrivi da sola sulle VM, per avere sempre online l'ultima
versione che funziona.

- Dopo i test la pipeline aggiorna il sistema sulle due VM, senza comandi a mano.
- L'aggiornamento cambia una copia alla volta, quindi il sito non si ferma.
- Se la nuova versione non parte, torna quella di prima.
- Il sito si apre dal campus e, da fuori, con la VPN.

#### ST-07: Preparare le VM con un comando

**Could** · traccia p. 12 (facoltativo)

Come gruppo vogliamo preparare le VM con uno script, per ricostruirle in fretta se si rompono.

- Un comando installa tutto il necessario su una VM Ubuntu Server 24.04 vuota.
- Lanciarlo una seconda volta non rompe nulla.

**Proposta:** Ansible, visto a lezione.

## 7. Le consegne

#### DOC-01: Requirements Document con gli attributi di qualità

**Must** · traccia p. 8 e p. 13

- Il documento contiene i casi d'uso e il capitolo degli attributi di qualità.
- Ogni scenario ha le sei parti viste a lezione, compresa la misura da rispettare.
- Ognuno dei quattro driver della traccia (p. 8) ha almeno uno scenario.
- Sono fissati i numeri che servono alle altre carte: utenti al picco, tempo di risposta, tempo dell'esito
  al varco, ritardo dei cruscotti.

**Manca:** tutto il capitolo degli attributi di qualità. La traccia lo chiede proprio in questo documento.

#### DOC-02: Architecture Document

**Must** · traccia p. 13

- Contiene le viste, i comportamenti e le interfacce del sistema.
- Spiega il perché delle scelte, compresa la disposizione sulle due VM.
- I diagrammi corrispondono al sistema che gira davvero.

**Manca:** i tempi massimi, la disposizione sulle VM e due diagrammi di sequenza (ingresso al varco e modifica
di un evento pubblicato).

#### DOC-03: Software Development Report

**Must** · traccia p. 13

- Descrive le pratiche DevOps, la pipeline e i casi di test.
- Racconta il metodo, con le foto della lavagna alla fine di ogni sprint.
- Dichiara il progetto di partenza e che cosa abbiamo cambiato (`docs/FONTI.md`).
- Riporta i risultati della prova di carico e delle prove di guasto.

#### DOC-04: Presentazione e consegna

**Must** · traccia p. 15 e p. 16

- Le slide durano circa 20 minuti: requisiti, architettura, scelte, processo di sviluppo e dimostrazione.
- L'email ai docenti contiene il numero del gruppo, il link a Google Drive con i tre documenti, il link al
  codice e il link al sistema.
- L'email parte almeno tre giorni lavorativi prima dello scritto.
- Ognuno sa spiegare le carte di cui è responsabile.

## 8. La traccia è coperta tutta?

Sì. Ogni richiesta della traccia ha almeno una carta. L'unica storia che la traccia non chiede è US-18.

| Traccia | Che cosa chiede | Carte |
|---|---|---|
| p. 3 | RF-CLI-01: registrarsi e accedere | US-01, US-02 |
| p. 3 | RF-CLI-02: cercare gli eventi, con prezzi e disponibilità | US-04, US-05 |
| p. 3 | RF-CLI-03: riservare i biglietti per un tempo limitato | US-07, US-08 |
| p. 3 | RF-CLI-04: comprare con un pagamento simulato | US-09 |
| p. 3 | RF-CLI-05: vedere e stampare i biglietti con il QR | US-12 |
| p. 4 | RF-CLI-06: pagare con un servizio esterno di prova | US-10 |
| p. 4 | RF-CLI-07: ricevere la conferma via email | US-11 |
| p. 4 | RF-CLI-08: scegliere i posti su una mappa | US-13 |
| p. 4 | RF-CLI-09: valutare e recensire gli eventi | US-06 |
| p. 4 | RF-CLI-10: accedere con Google | US-03 |
| p. 5 | RF-ORG-01: creare, modificare e pubblicare gli eventi | US-14, US-16, US-17 |
| p. 5 | RF-ORG-02: categorie, prezzi, quantità e periodi di vendita | US-15 |
| p. 5 | RF-ORG-03: vedere ordini e biglietti emessi | US-27 |
| p. 5 | RF-ORG-04: account dello staff e assegnazioni | US-22, US-23 |
| p. 6 | RF-ORG-05: cruscotto delle vendite | US-28 |
| p. 6 | RF-ORG-06: mappe dei posti | US-19 |
| p. 6 | RF-ORG-07: pagina pubblica e biglietti personalizzati | US-20, US-21 |
| p. 5 | RF-STF-01: vedere gli eventi assegnati | US-24 |
| p. 5 | RF-STF-02: leggere il QR e verificare il biglietto | US-25 |
| p. 5 | RF-STF-03: registrare l'ingresso una volta sola | US-26 |
| p. 7 | RF-ADM-01: registrare organizzatori e gestori | US-31 |
| p. 7 | RF-ADM-02: categorie di evento e commissione | US-32, US-33 |
| p. 7 | RF-ADM-03: cercare tra gli eventi di tutti | US-34 |
| p. 7 | RF-ADM-04: cruscotto della piattaforma | US-29 |
| p. 7 | RF-ADM-05: vendite lorde e commissioni | US-30 |
| p. 8 | Crescere e reggere i picchi | US-38, ST-05 |
| p. 8 | Restare disponibile durante i guasti | US-39, ST-05 |
| p. 8 | Restare coerente con richieste contemporanee | US-07, US-08, US-09, US-13, US-26 |
| p. 8 | Sicurezza e dati separati per organizzatore | US-02, US-37, US-40 |
| p. 9 | Architettura a microservizi | US-37, ST-02, ST-05 |
| p. 9 | Interfacce mobile per clienti e staff | US-35, US-36 |
| p. 12 | Controllo di versione | ST-01 |
| p. 12 | Pipeline CI/CD | ST-04, ST-06 |
| p. 12 | Test automatici | ST-03 |
| p. 12 | Docker | ST-02 |
| p. 12 | Kubernetes | ST-05 |
| p. 12 | Infrastructure-as-Code (facoltativo) | ST-07 |
| p. 13 | Requirements Document con attributi di qualità | DOC-01 |
| p. 13 | Architecture Document | DOC-02 |
| p. 13 | Sistema funzionante e codice sorgente | ST-01, ST-06 |
| p. 13 | Software Development Report | DOC-03 |
| p. 14 | Deploy sulle due VM | ST-06 |
| p. 15 | Email di consegna con i link | ST-01, DOC-04 |
| p. 16 | Presentazione e contributo personale | DOC-04 |

Le interfacce web per clienti, organizzatori e amministratori (p. 9) non hanno una carta propria: sono
dentro le storie di ogni ruolo.

## 9. Dove finiscono i punti aperti di PIANO.md

| Punto aperto | Carta |
|---|---|
| Mappa dei posti salvata per il luogo | US-19 |
| Togliere PostgreSQL, il nome «eventflow» e gli utenti e le raccolte di MongoDB inutilizzati | ST-01 |
| Test nel browser da riscrivere, compreso il varco; raccolta Postman | ST-03 |
| Eliminazioni che rispondono 200 invece di 204 | US-23, US-32 |
| Prova di Stripe con le chiavi vere | US-10 |
| Prova con due account sullo stesso posto | US-13 |
| Avvisi di variazione da provare con un gestore vero | US-18 |
| Cruscotti da provare con accessi veri | US-28, US-29, US-30 |
| App da provare su un telefono vero | US-35, US-36 |
| HTTPS sul gateway | US-40 |
| Jenkinsfile | ST-04, ST-06 |
| File di Kubernetes e segreti separati per servizio | ST-05 |
| Distribuzione sulle VM | ST-06 |
| Ritardo massimo dei cruscotti e tempo dell'esito al varco | DOC-01 |
| Architecture Document da completare | DOC-02 |
| Avvio senza Docker (`pnpm dev`), dove manca MongoDB | Proposta: Scartato, perché lavoriamo con Docker |
