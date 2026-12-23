# Architecture Document (bozza)

Bozza del documento di architettura da consegnare. Descrive quello che il codice fa oggi, sul ramo
`migrazione-mongodb`. Dove un dato non è deciso o non è misurato c'è scritto **DA DECIDERE** o
**DA VERIFICARE**: non vanno riempiti a caso.

## 1. Vista dei componenti

Diagramma: `docs/architettura/componenti.puml` (sorgente) e `componenti.png`.

- **Client:** Web Cliente (Next.js), Web Organizzatore e Amministratore (React, un'unica app),
  App Cliente e App Staff come PWA (il sito dei clienti e l'area degli addetti, installabili sul
  telefono). Parlano solo con l'API Gateway, in REST.
- **API Gateway (BFF):** unico punto d'ingresso. Legge la sessione, controlla ruolo e organizzatore,
  applica i limiti di richieste, inoltra ai servizi e porta gli aggiornamenti in tempo reale ai browser.
- **Microservizi:** Identity, Event, Reservation, Order, Payment, Ticket, Notification, Analytics,
  Review. Ognuno ha il suo database e il suo utente MongoDB: nessun servizio legge il database di un altro.
- **RabbitMQ:** un exchange di tipo topic. Ogni messaggio in uscita è scritto nella tabella outbox
  insieme al dato; ogni messaggio in entrata passa dalla tabella inbox, così è elaborato una volta sola.
- **Sistemi esterni:** Google (OpenID Connect), Stripe in modalità di prova (con webhook), server SMTP.

## 2. Perché queste scelte

**Un solo replica set MongoDB per tutti i servizi.** Ogni servizio ha un database e un utente suoi,
ma i database stanno nello stesso insieme di tre copie dei dati. Motivi: con due VM un cluster per
servizio costerebbe troppa memoria; la tolleranza ai guasti (un nodo può cadere senza perdere dati né
servizio) è la stessa; e l'isolamento è garantito dai permessi, perché ogni utente vede solo il suo
database. Compromesso: il guasto fisico è condiviso e un servizio molto carico può rallentare gli
altri. Se servisse, un servizio si sposta su un altro cluster cambiando solo il suo indirizzo di
connessione. Disposizione delle tre copie sulle due VM: **DA DECIDERE** nel passo 8 (DevOps).

**Chiamate sincrone di Notification verso Order, Reservation e Identity.** Restano sincrone perché
servono dati aggiornati al momento dell'invio: l'email di chi ha comprato (Order), chi ha posti in
quel momento (Reservation), gli indirizzi dei clienti (Identity). Copiarli in Notification con i
messaggi vorrebbe dire duplicare dati personali e rischiare indirizzi vecchi. Ogni chiamata passa da
un Circuit Breaker e i messaggi hanno i ritentativi con attesa crescente (5 secondi, 30 secondi,
2 minuti, 10 minuti, poi la coda degli errori, `.dlq`): se un servizio è fermo per qualche minuto
l'email arriva in ritardo; se resta fermo più di circa 13 minuti il messaggio finisce nella coda degli
errori, dove non si perde ma va ripreso a mano. Con il circuito aperto un tentativo fallisce subito,
ma i tentativi sono distanziati dall'attesa, non si consumano tutti insieme.

**Circuit Breaker.** Un'unica classe in `packages/service-runtime` con gli stati Closed, Open e
Half-Open. Dopo 5 guasti di fila (errore di rete, timeout, risposta 5xx) il circuito si apre e le
chiamate falliscono subito; dopo 10 secondi ne passa una di prova; se riesce il circuito si chiude.
I rifiuti 4xx sono risposte valide e non contano come guasti. Lo usano Order (verso Reservation e
Payment), Payment (verso il provider di pagamento), Notification (verso Order, Reservation e Identity) e il gateway (verso ogni servizio, uno
per servizio). Quando è aperto, il gateway e Order rispondono subito 503 con un messaggio chiaro. Un 503 risposto da
un servizio non conta come guasto (è vivo e dice che dipende da altro che non funziona, per esempio
Order quando Reservation è fermo). Limite noto: il gateway ha un circuito per servizio, non per rotta,
quindi un servizio che risponde 500 su una sola rotta può chiudere anche le altre per 10 secondi; il
circuito di Identity è lo stesso della lettura della sessione, quindi, se si apre, tutte le richieste
autenticate ricevono 503.
Lo stato è per copia del servizio. I numeri 5 e 10 secondi sono valori iniziali, non misurati.

**Provider di pagamento fermo.** Se il provider non apre il pagamento entro 8 secondi, Payment annuncia
un esito negativo con `notStarted`: Order annulla l'ordine (`PAGAMENTO_NON_AVVIATO`) e la prenotazione
torna Attiva con la sua scadenza (UC-ACQ-03, eccezione 6b). Nessun addebito è possibile, perché il
cliente riceve i dati per pagare solo dopo la creazione. Cinque corsie indipendenti controllano i
tentativi: un provider lento non ferma chi paga con un altro metodo.

**Più nomi per lo stesso sito.** Il sito può rispondere a più indirizzi, per esempio uno per macchina:
`PUBLIC_ORIGINS` li elenca e gateway, BFF e Identity accettano solo quelli. Il primo resta il principale:
è l'emittente dei token e compare nei link delle email. La sessione vale solo per il nome da cui si è
entrati, quindi chi cambia nome rifà l'accesso.

**Messaggi e non chiamate tra Event e Reservation.** La pubblicazione e le modifiche di una vendita
viaggiano con messaggi `vendita.*` e la risposta di Reservation torna con un altro messaggio: così
Event non resta bloccato se Reservation è fermo.

## 3. Comportamento

- Acquisto (UC-ACQ-03): `docs/architettura/acquisto.puml` e `acquisto.png`. Parte sincrona
  (Order → Reservation → Payment), esito del pagamento asincrono, emissione dei biglietti e email.
- Regole che il codice garantisce con un test dedicato: niente vendite oltre la capienza (controllo e
  riserva in un'unica operazione), un solo ingresso per biglietto anche con scansioni simultanee,
  una sola prenotazione attiva per cliente ed evento, rilascio dei posti una sola volta.
- Parametri: prenotazione 10 minuti, massimo 4 biglietti, attesa dell'esito del pagamento 10 minuti,
  commissione iniziale 5%, apertura dei varchi 120 minuti prima.

## 4. Interfacce

- **API pubblica (REST):** contratti OpenAPI per servizio in `services/*/openapi.json`, uniti in
  `apps/bff/openapi.json` (generato con `node scripts/generate-api.mjs`; il controllo `--check` fallisce
  se i file non coincidono).
- **API interne** (mai inoltrate dal gateway), descritte nei contratti dei servizi:
  `/internal/reservations/{id}/payment` e `/payment-outcome` (Reservation), `/internal/payment-attempts`
  (Payment), `/internal/orders/{id}/delivery-context` (Order), `/internal/events/{eventId}/holders`
  (Reservation), `/internal/users/contacts` (Identity).
- **Messaggi** (routing key `<entità>.<evento>`):
  - Event: `evento.creato`, `evento.pubblicato`, `evento.modificato`, `vendita.attivazione-richiesta`,
    `vendita.disponibilita-richiesta`, `vendita.modifica-richiesta`.
  - Reservation: `prenotazione.scaduta`, `vendita.attivata`, `vendita.attivazione-fallita`,
    `vendita.disponibilita-cambiata`, `vendita.modificata`, `vendita.modifica-rifiutata`.
  - Payment: `pagamento.esito`. Order: `ordine.pagato`, `ordine.completato`, `ordine.annullato`.
  - Ticket: `biglietti.emessi`, `ingresso.registrato`.
  - Identity: `organizzatore.registrato`, `organizzatore.modificato`, `addetto.creato`,
    `addetto.modificato`, `addetto.disattivato`, `addetto.riattivato`.
  - Notification: `avvisi.esito`. Solo tempo reale: `dati.invalidati`.
  - `prezzi.aggiornati`, citato in `CLAUDE.md`, nel codice non esiste: il suo posto è preso da
    `vendita.modificata`.

## 5. Scenari degli attributi di qualità

I requisiti rimandano a questa sezione per tre tempi massimi. **Il gruppo non li ha ancora fissati e
nessuno è stato misurato:** vanno decisi e poi provati.

| Scenario | Valore | Stato |
|---|---|---|
| Ritardo massimo dei cruscotti dell'organizzatore (UC-REP-02) e dell'amministratore (UC-REP-03, UC-REP-04) rispetto agli ordini completati | DA DECIDERE | Oggi i cruscotti si aggiornano con i messaggi `ordine.completato`; il tempo reale non è misurato |
| Tempo massimo per mostrare l'esito al varco (UC-ACS-02, UC-ACS-03) | DA DECIDERE | Non misurato |
| Picco di richieste all'apertura delle vendite | DA DECIDERE | Il test di concorrenza prova la correttezza (nessuna vendita oltre la capienza), non il carico |
| Guasto di un servizio | Il Circuit Breaker risponde 503 subito; i messaggi si ritentano | Provato con test unitari e sul gateway con Event fermato (503 in 5 ms dalla sesta richiesta, ripresa dopo il riavvio); Order e Notification: solo test unitari |
| Provider di pagamento irraggiungibile | Il cliente sa entro 10 secondi che il pagamento non è partito | Misurato il 23/12 con Stripe irraggiungibile: 8,4 secondi da solo, da 8,4 a 9,2 con otto acquisti insieme, fino all'ordine annullato e alla prenotazione di nuovo Attiva. Un pagamento simulato nello stesso momento si completa in 2,1 secondi |
| Richieste concorrenti sullo stesso posto o biglietto | Una sola riesce | Provato (test di concorrenza e dei varchi) |
| Accesso ai dati di un altro organizzatore | Rifiutato | Provato (test di isolamento tra organizzatori) |

## 6. Cose ancora da fare per la consegna

- Fissare e misurare i valori della sezione 5.
- Diagrammi di sequenza di verifica e registrazione dell'ingresso, e della modifica di un evento
  pubblicato (non ancora disegnati).
- Disposizione delle copie di MongoDB sulle due VM, Docker e Kubernetes (passo 8).
- Togliere PostgreSQL (passo 5) e rinominare il progetto, oggi ancora «eventflow» nei nomi dei pacchetti.
