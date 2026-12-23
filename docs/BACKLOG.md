# Backlog unico: user story e task

Gruppo 6, progetto SAES-OPS. Aggiornato al 22/12/2026.

Questo documento unisce il piano di Salvatore su Jira (esportato il 22/12) e le nostre `docs/USER-STORIES.md`.
Numeri, task e ore sono quelli di Jira. Dalle nostre storie arrivano le regole dei casi d'uso che mancavano, le carte
che mancavano e lo stato del codice nella repo di prova, che qui chiamiamo «brutta».

Il risultato sono **50 carte**: 45 user story (33 Must, 7 Should, 5 Could) e 5 consegne. I task sono
**182**: 164 vengono da Jira e 18 sono nuovi.

**La divisione tra sprint e persone è nuova.** Rispetta due regole: due persone non toccano mai lo stesso file nello
stesso sprint, e nessuno usa qualcosa che non è ancora scritto. È spiegata nelle sezioni 3 e 4.

**Jira non è stato modificato.** La sezione 2 dice che cosa riportarci.

## 1. Come si legge

- **I numeri sono quelli di Jira**, perché i nomi dei commit usano le sue chiavi (`SAES-…`). Le sigle di
  `USER-STORIES.md` non valgono più: la sezione 9 dice dove è finita ognuna.
- **＋** è un'aggiunta, **✎** una correzione, **⇄** un task spostato da un'altra storia.
- **Accanto a ogni task** c'è scritto quando si fa e chi lo fa. Un ✎ dopo il nome vuol dire che in Jira il task è di
  un'altra persona.
- **Accanto a ogni task** c'è anche lo stato nella brutta:
  - `c'è già`: il codice e i suoi test ci sono. Il lavoro è portarlo nella repo ufficiale, rivederlo e provarlo;
  - `in parte`: manca il pezzo scritto in corsivo;
  - `da fare`: non c'è nulla.
- Lo stato viene dalla lettura del codice e dei test. **I test non sono stati rilanciati.**
- I criteri di completamento dei singoli task restano in Jira e qui non sono ripetuti.
- Un criterio ＋ che non ha un task suo si prova nel task «Test» della stessa storia.

## 2. Che cosa cambia rispetto a Jira

### Correzioni

| Dove | In Jira | Qui | Perché |
|---|---|---|---|
| Consegna | 15/01 | 13/01 | L'appello è il 18, e la traccia vuole la consegna tre giorni lavorativi prima |
| Sprint | Quattro | Una base comune e tre sprint | Con la divisione di prima, unendo i primi due sprint di Jira, ci sarebbero 70 file in comune e 63 riferimenti a parti non ancora pronte. Qui sono zero |
| US-14 | Il periodo di vendita non c'è | Aggiunto, con un task | La traccia lo chiede tra i Must (p. 5) |
| US-13, US-32 | La copertina è in una storia Could del 13–15 gennaio | Il suo task passa in US-13 | La traccia la chiede tra i Must (p. 5) |
| US-44 | HTTPS arriva il 14–15 gennaio | Carta nuova, US-45: certificato nello Sprint 1, tutto il sito nello Sprint 2 | Senza HTTPS il telefono non apre la fotocamera e non installa l'app |
| US-28, US-22 | Il token tra servizi arriva l'8–9 gennaio | Il suo task passa in US-22 ed entra nella base | L'acquisto lo usa per bloccare la prenotazione |
| US-36 | Should, finisce il 15 gennaio | Must, nello Sprint 2 | Senza, un ordine può restare in attesa per sempre (UC-ACQ-03, 6c) |
| US-06 | Il traffico verso Identity sembra non passare dal gateway (US-07.4) | Criterio in più: gli indirizzi interni non si raggiungono da fuori | Altrimenti chiunque può provare a farsi dare un token da servizio |
| US-10 | La commissione ha una data di inizio | Vale subito, da 0% a 99% | UC-ADM-03 |
| US-07 | Dopo la registrazione si va alla pagina di accesso | Si è già dentro | UC-ACC-01, passo 7 |
| US-17 | Il catalogo mostra solo gli eventi pubblicati | Anche quelli In corso | UC-CAT-01 |
| US-38 | Mancano lordo, commissioni e filtri | Aggiunti | La traccia li chiede tra gli Should (p. 6) |
| US-41 | Mancano i conteggi di eventi, biglietti e ingressi | Aggiunti, con un task | La traccia li chiede tra gli Should (p. 7) |
| US-28 | Must | Should | Per la traccia l'email è Should (p. 4) |
| US-30, US-31 | Must | Should | La traccia non li chiede |
| TK-02 | Tutta la relazione il 15 gennaio | Un pezzo alla fine di ogni sprint | Il 15 la consegna è già scaduta |

### Task che cambiano persona

Sono 49 su 164. Quasi tutti cambiano perché toccano gli stessi file di un altro task: chi scrive un file in uno sprint
fa tutto quello che lo riguarda in quello sprint.

| In Jira | Qui | Task |
|---|---|---|
| Ferdinando | Ferdinando e Pasquale | US-25.2, US-32.3 |
| Ferdinando | Pasquale | US-27.1, US-27.3, US-44.3 |
| Gabriele | Ferdinando | US-10.2, US-26.2, US-26.3, US-26.4 |
| Gabriele | Pasquale | US-05.2 |
| Gabriele | Salvatore | US-05.3, US-43.4 |
| Pasquale | Ferdinando | US-08.5, US-11.2, US-12.2, US-42.1, US-42.3, US-42.4 |
| Pasquale | Gabriele | US-24.1, US-24.2, US-24.3 |
| Pasquale | Gabriele e Pasquale | US-42.2 |
| Pasquale | Gabriele, Pasquale e Salvatore | US-44.2 |
| Pasquale | Salvatore | US-07.4 |
| Salvatore | Ferdinando | US-06.1, US-06.2, US-17.1, US-17.2, US-17.5, US-21.1, US-21.2, US-21.3, US-37.2, US-41.1, US-41.2, US-41.3 |
| Salvatore | Ferdinando e Gabriele | US-30.3 |
| Salvatore | Gabriele | US-17.3, US-17.4, US-28.2, US-30.2, US-37.1, US-37.3 |
| Salvatore | Pasquale | US-01.4, US-22.5, US-31.1, US-31.2, US-31.3, US-45.1 |

### Carte da creare

- **US-45**, connessione cifrata (raccoglie il task di US-44 su HTTPS).
- **TK-04**, Requirements Document con gli attributi di qualità.
- **TK-05**, presentazione ed email di consegna.

### Altro da sistemare in Jira

- Creare i 18 task nuovi e aggiungere i 109 criteri segnati con ＋ dentro le carte. Lo fanno i file in
  [docs/jira](jira/LEGGIMI.md), insieme ai cambi di persona, di date e di priorità.
- In Jira un sotto-task ha un responsabile solo. Quindi i sei task fatti da più persone diventano più sotto-task, con una
  lettera in fondo: US-01.9b, US-25.2b, US-30.3b, US-32.3b, US-42.2b, US-44.2b e US-44.2c.
- Tenere tre sprint con le date della sezione 4. La base sta nel primo, con l'etichetta `base` sui suoi task.
- In Jira un sotto-task segue lo sprint della sua storia, ma qui molte storie durano più di uno sprint. Quindi la storia
  sta nello sprint del suo primo task, e ogni sotto-task ha un'etichetta con il suo sprint: `sprint-1`, `sprint-2` o
  `sprint-3`.
- Togliere «Sprint 2 (avviato per errore)» dalle 11 storie che lo hanno ancora.

## 3. Regole comuni

### I rami

1. **Un ramo a testa per ogni sprint**, aperto il primo giorno da `master`. Per esempio `sprint-1/gabriele`.
2. **Un commit per task**, con la sua chiave. Il push si fa sul proprio ramo, almeno una volta al giorno: così la
   pipeline prova quello che c'è.
3. **Durante lo sprint nessuno unisce niente in `master`** e nessuno prende codice dal ramo di un altro.
4. **Ognuno tocca solo le sue cartelle**, elencate nella sezione 4. Se serve una modifica altrove, la si scrive sulla
   lavagna e si fa nel giorno di unione.
5. **L'ultimo giorno dello sprint si uniscono i quattro rami**, uno alla volta. L'ordine non conta, perché non hanno file
   in comune. Poi si provano le parti insieme, si fa la dimostrazione e si aprono i rami nuovi.

All'inizio dello sprint ognuno apre il suo ramo:

```powershell
git checkout master
git pull
git checkout -b sprint-1/gabriele
```

- `git checkout master` va sul ramo comune.
- `git pull` scarica quello che è stato unito nello sprint precedente.
- `git checkout -b sprint-1/gabriele` crea il ramo personale e ci si sposta sopra.

Nel giorno di unione, per ogni ramo:

```powershell
git checkout master
git pull
git diff --name-only master...origin/sprint-1/gabriele
git merge --no-ff origin/sprint-1/gabriele
git push
```

- `git checkout master` e `git pull` partono dal `master` più recente.
- `git diff --name-only` elenca i file cambiati nel ramo: devono stare tutti nelle cartelle di quella persona.
- `git merge --no-ff` unisce il ramo e lascia traccia dell'unione nella storia.
- `git push` pubblica il risultato e fa partire la pipeline su `master`.

**Da sapere per l'orale.** Integrare una volta ogni cinque giorni è meno di quanto consiglia l'integrazione continua, che
vuole unioni frequenti. È una scelta: in cambio nessuno blocca gli altri. La pipeline a ogni push e il giorno di unione
servono a ridurre il rischio.

### I file che toccherebbero tutti

Alcuni file sono elenchi di tutto il sistema, quindi ogni storia li cambierebbe. Si trattano così:

| File | Regola |
|---|---|
| `packages/` | Entra intero nella base, poi non si tocca più |
| `packages/event-contracts` | È il vocabolario dei messaggi: solo nomi e campi, nessun codice dei servizi. È l'unico punto che nomina parti non ancora scritte, ed è voluto: chi manda e chi riceve devono usare le stesse parole |
| `apps/bff/openapi.json`, `packages/api-client/src/schema.ts` | Escono da Git: li crea la pipeline leggendo i servizi presenti (US-02.5) |
| `apps/bff` | Diviso in tre moduli, `gestione`, `pubblico` e `ingressi`, più il tempo reale (US-06.4). In ogni sprint ogni modulo ha una persona sola |
| Docker Compose, utenti di MongoDB, segreti | Ogni servizio ha il suo file nella sua cartella. Gli script leggono le cartelle presenti (US-02.5) |
| Chart | Un file di valori per componente |
| `package.json` di radice, `pnpm-lock.yaml` | Completi dalla base. Durante uno sprint non si aggiungono librerie |
| `styles.css` delle due app | Entrano interi con il telaio |
| `docs/FONTI.md` e gli altri documenti comuni | Li aggiorna una persona sola, nel giorno di unione |

**Da provare il primo giorno della base:** `pnpm install --frozen-lockfile`, cioè l'installazione che non può cambiare
l'elenco delle librerie, con i servizi ancora assenti. Se si lamenta, basta portare subito il `package.json` di ognuno.

### Definizione di Fatto

Una storia è Fatta quando:

1. codice e test sono in `master` e la pipeline è verde;
2. i criteri di accettazione sono stati provati nell'ambiente di verifica, e la versione è arrivata in produzione;
3. il contratto delle API e i documenti toccati sono aggiornati;
4. ＋ un'altra persona del gruppo ha rivisto il codice, nel giorno di unione e prima di unirlo;
5. ＋ se la storia tocca i dati di un organizzatore, un test prova che un altro organizzatore riceve 404 e che un
   ruolo sbagliato riceve 403. La separazione dei dati è uno dei quattro driver della traccia (p. 8).

Nello Sprint 1 il punto 2 si prova sul PC, con Docker Compose, perché il chart nasce in quello stesso sprint. I servizi
arrivano sul cluster all'inizio dello Sprint 2 (US-01.9).

### Lavagna

Le colonne sono Da fare, In corso (massimo un task a testa), In revisione (finito sul ramo, aspetta l'unione) e Fatto. Il
limite viene da Kanban, gli sprint da Scrum: insieme si chiamano Scrumban.

## 4. Gli sprint

| Periodo | Date | Che cosa succede |
|---|---|---|
| Base | 23/12 – 27/12 | Le parti che servono a tutti, a turno |
| Sprint 1 | 28/12 – 02/01 | Quattro rami, unione il 02/01 |
| Sprint 2 | 03/01 – 07/01 | Quattro rami, unione il 07/01 |
| Sprint 3 | 08/01 – 12/01 | Quattro rami, unione e prova generale il 12/01 |
| **Consegna** | **mercoledì 13/01** | Tre giorni lavorativi prima di lunedì 18: mercoledì 13, giovedì 14, venerdì 15 |

Si parte dal codice della brutta, portato nella repo ufficiale un task alla volta. PostgreSQL resta fuori (sezione 10).

### Base: quello che serve a tutti

Senza la base il primo giorno dello sprint nessuno potrebbe lavorare: a tutti servono le librerie comuni, l'accesso e il
gateway. Quindi queste parti si fanno prima, **a turno**: un turno comincia quando il precedente è in `master`. Nello
stesso turno ognuno lavora su cartelle diverse. Il ramo si chiama, per esempio, `base-2/gabriele`.

| Turno | Quando | Chi | Che cosa porta in `master` | Task |
|---|---|---|---|---|
| 1 | 23 – 24/12 | Salvatore | Configurazione della repo, `packages/telemetry`, `packages/service-runtime` | US-01.1 (configurazione), US-01.8, US-02.3, US-02.2, US-02.1 |
| 2 | 24 – 26/12 | Gabriele | `packages/event-contracts`, `messaging`, `mongo` | US-03.4, US-03.3, US-03.2, US-03.1, US-15.2 |
| 2 | 24 – 26/12 | Ferdinando | `packages/ui`, `packages/api-client` | US-04.2 |
| 2 | 24 – 26/12 | Pasquale | Circuit breaker e limiti, dentro `service-runtime` | US-20.1, US-20.2, US-20.3 |
| 2 | 24 – 26/12 | Salvatore | Elenchi automatici e Jenkinsfile minimo (compila e prova) | US-02.5, US-01.6 (prima parte) |
| 3 | 24 – 26/12 | Pasquale | `services/identity`: account, accesso, token, organizzatori | US-07.1, US-08.1, US-08.3, US-22.5, US-11.1, US-07.3, US-11.4 |
| 3 | 24 – 26/12 | Ferdinando | `apps/bff` diviso in tre moduli, `packages/seat-map` | US-06.1, US-06.4, US-06.2, US-33.1 |
| 3 | 24 – 26/12 | Gabriele | Telaio di `apps/storefront` | US-05.1 |
| 3 | 24 – 26/12 | Salvatore | Cluster: `infra/cluster` | US-01.1 (file del cluster), US-01.2, US-01.3 |
| 4 | 27/12 | Pasquale | Sessione nel gateway, pagine di registrazione e accesso | US-08.2, US-07.2, US-08.4, US-11.3 |
| 4 | 27/12 | Gabriele | `services/reservations`: solo la messa in vendita | US-15.1, US-15.4 |
| 5 | 27/12 | Ferdinando | Telaio di `apps/organizer` con l'accesso | US-04.1, US-08.5 |

La base cade a Natale ed è il punto più delicato: se slitta, slitta anche lo Sprint 1. Salvatore può lavorare al cluster
fino al 27/12, perché nessuno dei turni lo aspetta.

### Sprint 1: un evento va in vendita, e dietro le quinte si può comprare

Dimostrazione: un organizzatore crea e pubblica un evento dall'App Gestione. L'acquisto non ha ancora le pagine, quindi
si mostra con Postman, chiamando i servizi sul PC: si prenota, si paga e si ottiene il biglietto. Dopo 10 minuti una
prenotazione scade da sola. Anche l'organizzatore si crea con Postman, perché la pagina dell'amministratore arriva nello
Sprint 2.

**Salvatore**, ramo `sprint-1/salvatore`, circa 12 ore

- Trova già in `master`: librerie comuni, gateway, Identity, telaio dell'App Clienti, cluster.
- Fa, in quest'ordine: **Chart e rilascio automatico** (US-01.6, US-02.4, US-01.5); **Rilascio di gateway,
  Identity e App Clienti** (US-06.3, US-07.4, US-05.3); **Documenti** (TK-01.1, TK-02.1 (prima parte)).
- Tocca solo: `infra/chart/`, `Jenkinsfile`, `services/salute/`.

**Gabriele**, ramo `sprint-1/gabriele`, circa 24 ore

- Trova già in `master`: Identity con i token tra servizi, messa in vendita di Reservation, librerie comuni.
- Fa, in quest'ordine: **Reservation: prenotazioni, scadenze, modifiche** (US-18.1, US-34.1, US-18.5, US-18.4,
  US-19.1, US-19.3, US-22.2, US-26.1, US-42.2 (Reservation), US-30.2); **Payment: pagamento simulato**
  (US-23.1); **Order: commissione e acquisto** (US-10.1, US-10.3, US-22.1, US-28.2); **Ticket: solo
  l'emissione** (US-24.1, US-24.3, US-37.1); **Prove del percorso intero** (US-22.4, US-23.3, US-37.3);
  **Documenti** (TK-01.2).
- Tocca solo: `services/reservations/`, `services/payments/`, `services/orders/`, `services/tickets/`,
  `tests/reservations/`, `tests/payments/`, `tests/orders/`, `tests/tickets/`, `tests/purchase/`,
  `tests/helpers/reservations-service.mjs`, `tests/helpers/payments-service.mjs`, `tests/helpers/order*`,
  `tests/helpers/tickets-*`.

**Ferdinando**, ramo `sprint-1/ferdinando`, circa 21 ore

- Trova già in `master`: Identity con gli organizzatori, gateway, telaio dell'App Gestione, messa in vendita di
  Reservation.
- Fa, in quest'ordine: **Event: categorie, bozze, copertina, configurazione** (US-09.1, US-09.4, US-17.1,
  US-13.1, US-13.3, US-14.1, US-14.4, US-14.3); **Pagine dell'evento** (US-13.2, US-13.4, US-14.2);
  **Pubblicazione** (US-16.1, US-16.2, US-16.3); **Catalogo, solo il servizio** (US-17.2, US-17.5).
- Tocca solo: `services/events/`, `tests/events/`, `tests/publication*`, `tests/helpers/events-service.mjs`,
  `apps/organizer/`, `apps/bff/`.

**Pasquale**, ramo `sprint-1/pasquale`, circa 12 ore

- Trova già in `master`: Identity, telaio e accesso dell'App Clienti, cluster con cert-manager.
- Fa, in quest'ordine: **Identity: addetti e contatti** (US-12.1, US-12.3, US-42.2 (Identity)); **App Clienti
  installabile** (US-05.2); **Cluster: monitoraggio e certificato HTTPS** (US-01.4, US-45.1); **Requirements
  Document** (TK-04.1, TK-04.2).
- Tocca solo: `services/identity/`, `apps/storefront/`, `scripts/make-pwa-icons.mjs`, `infra/monitoraggio/`,
  `infra/https/`.

### Sprint 2: il cliente compra dal sito e si entra al varco

Dimostrazione: il cliente trova l'evento, prenota, paga e apre il biglietto. Un addetto lo legge con il telefono e
registra l'ingresso. La seconda volta lo stesso biglietto viene rifiutato. L'assegnazione dell'addetto si fa ancora con
Postman, perché la sua pagina arriva nello Sprint 3.

**Salvatore**, ramo `sprint-2/salvatore`, circa 13 ore

- Trova già in `master`: ordini completati, dati di consegna di Order, avvisi pubblicati dai servizi, chart,
  monitoraggio.
- Fa, in quest'ordine: **Prova del canary** (US-01.7); **Notification: email di conferma** (US-28.1, US-28.4);
  **Tempo reale nel gateway** (US-30.1, US-30.4); **Prove di carico e avvio delle prove nel browser** (US-43.1
  (catalogo e prenotazione), US-44.2 (avvio)); **Documenti** (TK-02.1 (seconda parte)).
- Tocca solo: `infra/chart/templates/`, `services/notification/`, `tests/notification/`, `tests/realtime/`,
  `tests/helpers/mailpit.mjs`, `tests/helpers/notif*`, `tests/helpers/realtime.mjs`, `tests/carico/`,
  `tests/e2e/sito.mjs`, `infra/chart/valori/notification.yaml`, `docs/EMAIL.md`, `apps/bff/src/realtime/`,
  `apps/bff/src/app.module.ts`, `apps/bff/realtime.openapi.json`, `apps/bff/tests/realtime*`,
  `apps/bff/tests/auth.integration.mjs`.

**Gabriele**, ramo `sprint-2/gabriele`, circa 20 ore

- Trova già in `master`: catalogo di Event, Reservation, Order, Payment e Ticket completi, telaio e accesso
  dell'App Clienti, chart.
- Fa, in quest'ordine: **Rilascio dei servizi d'acquisto** (US-01.9); **Catalogo e scheda dell'evento**
  (US-17.3, US-17.4); **Prenotazione** (US-15.3, US-18.3, US-18.2, US-19.2); **Pagamento e ordini** (US-22.3,
  US-23.2); **Biglietti e stampa** (US-24.2); **Pagamenti tardivi** (US-36.1, US-36.2, US-36.3); **Stripe**
  (US-35.1, US-35.2, US-35.3); **Raccolta Postman** (US-44.4).
- Tocca solo: `apps/storefront/`, `services/orders/`, `services/payments/`, `tests/orders/`, `tests/payments/`,
  `tests/helpers/order*`, `tests/helpers/stripe*`, `infra/chart/valori/acquisto.yaml`, `postman/`,
  `docs/STRIPE.md`, `apps/bff/src/pubblico.module.ts`, `apps/bff/src/public.*`, `apps/bff/src/search.*`,
  `apps/bff/src/orders.*`, `apps/bff/src/payment-webhooks.*`, `apps/bff/search.openapi.json`,
  `apps/bff/tests/orders*`, `apps/bff/tests/payment*`.

**Ferdinando**, ramo `sprint-2/ferdinando`, circa 19 ore

- Trova già in `master`: Event con la pubblicazione, modifiche di Reservation, commissione e ordini di Order,
  addetti di Identity, chart.
- Fa, in quest'ordine: **Rilascio di Event e App Gestione** (US-01.9 (Event), US-04.3); **Area amministratore**
  (US-11.2, US-09.2, US-09.3, US-10.2, US-21.1, US-21.2, US-21.3); **Modifica di un evento pubblicato**
  (US-25.1, US-26.2, US-25.2 (App Gestione), US-26.3, US-25.3, US-26.4); **Team e ordini del gestore** (US-12.2,
  US-37.2); **Mappa e pagina pubblica, solo il servizio** (US-33.2, US-32.2, US-32.4).
- Tocca solo: `services/events/`, `tests/events/`, `tests/venue-map*`, `tests/helpers/events-service.mjs`,
  `infra/tests/s3*`, `scripts/demo-events.mjs`, `infra/chart/valori/organizer.yaml`,
  `infra/chart/valori/events.yaml`, `apps/organizer/src/admin*`, `apps/organizer/src/app.tsx`,
  `apps/organizer/src/credentials.tsx`, `apps/organizer/src/event*`, `apps/organizer/src/organiz*`,
  `apps/organizer/src/percent.ts`, `apps/organizer/src/sale-change.tsx`, `apps/organizer/src/team.tsx`,
  `apps/organizer/tests/percent*`, `apps/bff/src/gestione.module.ts`, `apps/bff/src/events.*`,
  `apps/bff/src/covers.*`, `apps/bff/src/identity.*`, `apps/bff/tests/domain*`, `apps/bff/tests/routes*`.

**Pasquale**, ramo `sprint-2/pasquale`, circa 18 ore

- Trova già in `master`: emissione dei biglietti, eventi pubblicati, addetti di Identity, certificato HTTPS,
  monitoraggio, chart.
- Fa, in quest'ordine: **HTTPS su tutto il sito** (US-45.2); **Ticket: assegnazioni e ingressi** (US-27.1,
  US-27.3, US-29.1, US-29.4); **App Ingressi** (US-29.3, US-29.2, US-29.5); **Allarmi e cruscotti** (US-31.1,
  US-31.2, US-31.3).
- Tocca solo: `infra/https/`, `services/tickets/`, `tests/tickets/`, `tests/helpers/tickets-*`,
  `infra/monitoraggio/`, `infra/chart/valori/varchi.yaml`, `apps/organizer/staff.html`,
  `apps/organizer/public/`, `apps/organizer/src/staff-*`, `apps/organizer/src/check-in*`,
  `apps/organizer/tests/staff*`, `apps/organizer/vite.config.ts`, `apps/organizer/nginx.conf`,
  `apps/bff/src/ingressi.module.ts`, `apps/bff/src/check-in.*`.

### Sprint 3: il sistema regge, si completa e si consegna

Dimostrazione: una prova di carico, un servizio spento mentre il resto funziona, poi cruscotti, mappa dei posti e
recensioni.

**Salvatore**, ramo `sprint-3/salvatore`, circa 18 ore

- Trova già in `master`: tutti i servizi sul cluster, compresi quelli dei varchi.
- Fa, in quest'ordine: **Prove di carico e di guasto** (US-43.1 (varchi), US-43.2, US-43.3, US-43.4);
  **Documenti** (TK-01.3, TK-02.1 (chiusura), TK-02.2, TK-03.1, TK-05.2).
- Tocca solo: `tests/carico/`, `infra/chart/templates/`.

**Gabriele**, ramo `sprint-3/gabriele`, circa 15 ore

- Trova già in `master`: tempo reale nel gateway, mappa in Event e Reservation, pagine d'acquisto, avvio delle
  prove nel browser.
- Fa, in quest'ordine: **Aggiornamento automatico** (US-30.3 (App Clienti)); **Prove nel browser** (US-44.2
  (acquisto), US-44.2 (gestione)); **Stripe sul cluster** (US-35.4); **Posti sulla mappa** (US-34.2, US-34.3);
  **Documenti e consegna** (TK-02.3, TK-05.1).
- Tocca solo: `apps/storefront/app/sale-panel.tsx`, `apps/storefront/app/booking/sale-seats.tsx`,
  `apps/storefront/app/booking/seat*`, `apps/storefront/app/booking/use-live-updates.ts`,
  `apps/storefront/app/booking/order-details.tsx`, `apps/storefront/tests/seat*`, `infra/stripe/`,
  `tests/e2e/acquisto/`, `tests/e2e/gestione/`.

**Ferdinando**, ramo `sprint-3/ferdinando`, circa 20 ore

- Trova già in `master`: assegnazioni e ingressi di Ticket, ordini completati, Notification, tempo reale, mappa
  in Event.
- Fa, in quest'ordine: **Pagina dello staff dell'evento** (US-27.2); **Analytics e cruscotti** (US-38.1,
  US-41.1, US-41.4, US-38.2, US-41.2, US-38.3, US-41.3); **Avvisi di modifica** (US-42.1, US-42.3, US-42.4);
  **Aggiornamento automatico** (US-30.3 (App Gestione)); **Pagina dell'organizzatore** (US-32.3 (App Gestione));
  **Editor della mappa** (US-33.3, US-33.5, US-33.4); **Documenti e consegna** (TK-02.4).
- Tocca solo: `services/analytics/`, `services/notification/`, `services/events/`, `tests/analytics/`,
  `tests/notification/`, `tests/helpers/analytics*`, `infra/chart/valori/analytics.yaml`,
  `apps/organizer/src/admin*`, `apps/organizer/src/event*`, `apps/organizer/src/organiz*`,
  `apps/organizer/src/sale*`, `apps/organizer/src/seat-grid.tsx`, `apps/organizer/src/venue*`,
  `apps/organizer/src/report-format.ts`, `apps/organizer/src/use-live-updates.ts`,
  `apps/organizer/tests/venue*`, `apps/bff/src/events.*`, `apps/bff/tests/domain*`, `apps/bff/tests/routes*`.

**Pasquale**, ramo `sprint-3/pasquale`, circa 16 ore

- Trova già in `master`: ingressi registrati, scheda dell'evento, HTTPS, avvio delle prove nel browser.
- Fa, in quest'ordine: **Avviso di modifica nella scheda dell'evento** (US-25.2 (App Clienti)); **Collaudo su
  telefono e prove nel browser** (US-44.3, US-44.2 (accesso e varchi)); **Recensioni** (US-40.1, US-40.2,
  US-40.3); **Pagina pubblica e biglietto personalizzato** (US-32.3 (App Clienti)); **Accesso con Google**
  (US-39.1, US-39.2, US-39.3); **Documenti e consegna** (TK-02.5, TK-03.2).
- Tocca solo: `services/reviews/`, `services/identity/`, `tests/reviews/`, `tests/helpers/reviews*`,
  `tests/e2e/accesso-e-varchi/`, `infra/chart/valori/reviews.yaml`, `docs/GOOGLE.md`,
  `apps/organizer/src/api.ts`, `apps/bff/src/auth/`, `apps/bff/src/pubblico.module.ts`,
  `apps/bff/src/reviews.*`, `apps/bff/src/public.*`, `apps/bff/tests/reviews*`, `apps/storefront/app/events/`,
  `apps/storefront/app/organizers/`, `apps/storefront/app/catalog-api.ts`,
  `apps/storefront/app/booking/event-reviews.tsx`, `apps/storefront/app/booking/review-form.ts`,
  `apps/storefront/app/booking/ticket-print.tsx`, `apps/storefront/app/account.tsx`,
  `apps/storefront/app/auth-form.tsx`, `apps/storefront/app/identity-api.ts`,
  `apps/storefront/app/google-link.tsx`, `apps/storefront/app/profile-form.tsx`,
  `apps/storefront/app/collega-google/`, `apps/storefront/app/completa-profilo/`,
  `apps/storefront/tests/reviews*`, `apps/storefront/tests/google*`.

**Il percorso d'acquisto Must è finito il 07/01.** Dei Must restano per lo Sprint 3 la pagina con cui il gestore assegna gli
addetti (US-27.2), l'avviso di modifica nella scheda dell'evento (US-25.2) e il collaudo (US-43, US-44). Vanno fatti per
primi. Se il tempo non basta si tolgono prima le Could (US-39, US-32, US-40, US-33 e US-34), poi le Should. La consegna
vera e propria (TK-03 e TK-05.2) si fa il 13/01.

### Dove sta ogni storia

| Carta | Titolo | Priorità | Base | Sprint 1 | Sprint 2 | Sprint 3 |
|---|---|---|---|---|---|---|
| [US-01](#us-01-rilascio-continuo-dello-scheletro) | Rilascio continuo dello scheletro | Must | Salvatore | Pasquale, Salvatore | Salvatore, Ferdinando, Gabriele |  |
| [US-02](#us-02-avvio-comune-dei-servizi-configurazione-salute-telemetria) | Avvio comune dei servizi: configurazione, salute, telemetria | Must | Salvatore | Salvatore |  |  |
| [US-03](#us-03-persistenza-e-messaggi-affidabili-comuni) | Persistenza e messaggi affidabili comuni | Must | Gabriele |  |  |  |
| [US-04](#us-04-scheletro-dellapp-gestione) | Scheletro dell'App Gestione | Must | Ferdinando |  | Ferdinando |  |
| [US-05](#us-05-scheletro-dellapp-clienti) | Scheletro dell'App Clienti | Must | Gabriele | Pasquale, Salvatore |  |  |
| [US-06](#us-06-gateway-instradamento-verso-i-servizi) | Gateway: instradamento verso i servizi | Must | Ferdinando | Salvatore |  |  |
| [US-07](#us-07-registrarsi-come-cliente) | Registrarsi come cliente | Must | Pasquale | Salvatore |  |  |
| [US-08](#us-08-accedere-e-uscire) | Accedere e uscire | Must | Pasquale, Ferdinando |  |  |  |
| [US-09](#us-09-gestire-le-categorie-di-evento) | Gestire le categorie di evento | Must |  | Ferdinando | Ferdinando |  |
| [US-10](#us-10-configurare-la-commissione-della-piattaforma) | Configurare la commissione della piattaforma | Must |  | Gabriele | Ferdinando |  |
| [US-11](#us-11-registrare-un-organizzatore) | Registrare un organizzatore | Must | Pasquale |  | Ferdinando |  |
| [US-12](#us-12-gestire-gli-account-dello-staff) | Gestire gli account dello staff | Must |  | Pasquale | Ferdinando |  |
| [US-13](#us-13-creare-un-evento) | Creare un evento | Must |  | Ferdinando |  |  |
| [US-14](#us-14-configurare-le-categorie-di-biglietto) | Configurare le categorie di biglietto | Must |  | Ferdinando |  |  |
| [US-15](#us-15-vendite-e-disponibilità-in-reservation) | Vendite e disponibilità in Reservation | Must | Gabriele |  | Gabriele |  |
| [US-16](#us-16-pubblicare-un-evento) | Pubblicare un evento | Must |  | Ferdinando |  |  |
| [US-17](#us-17-cercare-e-consultare-gli-eventi) | Cercare e consultare gli eventi | Must |  | Ferdinando | Gabriele |  |
| [US-18](#us-18-prenotare-biglietti) | Prenotare biglietti | Must |  | Gabriele | Gabriele |  |
| [US-19](#us-19-far-scadere-le-prenotazioni) | Far scadere le prenotazioni | Must |  | Gabriele | Gabriele |  |
| [US-20](#us-20-circuit-breaker-e-limiti-delle-richieste) | Circuit breaker e limiti delle richieste | Must | Pasquale |  |  |  |
| [US-21](#us-21-cercare-e-consultare-gli-eventi-della-piattaforma) | Cercare e consultare gli eventi della piattaforma | Must |  |  | Ferdinando |  |
| [US-22](#us-22-completare-lacquisto-ordine-e-saga) | Completare l'acquisto: ordine e saga | Must | Pasquale | Gabriele | Gabriele |  |
| [US-23](#us-23-pagare-con-il-pagamento-simulato) | Pagare con il pagamento simulato | Must |  | Gabriele | Gabriele |  |
| [US-24](#us-24-consultare-e-stampare-i-propri-biglietti) | Consultare e stampare i propri biglietti | Must |  | Gabriele | Gabriele |  |
| [US-25](#us-25-modificare-un-evento) | Modificare un evento | Must |  |  | Ferdinando | Pasquale |
| [US-26](#us-26-modificare-categorie-e-disponibilità-di-un-evento-pubblicato) | Modificare categorie e disponibilità di un evento pubblicato | Must |  | Gabriele | Ferdinando |  |
| [US-27](#us-27-assegnare-lo-staff-agli-eventi) | Assegnare lo staff agli eventi | Must |  |  | Pasquale | Ferdinando |
| [US-28](#us-28-ricevere-la-conferma-dellacquisto-per-email) | Ricevere la conferma dell'acquisto per email | Should ✎ |  | Gabriele | Salvatore |  |
| [US-29](#us-29-controllare-gli-ingressi-ai-varchi) | Controllare gli ingressi ai varchi | Must |  |  | Pasquale |  |
| [US-30](#us-30-aggiornamenti-in-tempo-reale) | Aggiornamenti in tempo reale | Should ✎ |  | Gabriele | Salvatore | Gabriele, Ferdinando |
| [US-31](#us-31-allarmi-e-cruscotti-della-piattaforma) | Allarmi e cruscotti della piattaforma | Should ✎ |  |  | Pasquale |  |
| [US-32](#us-32-personalizzare-pagina-pubblica-locandine-e-biglietti) | Personalizzare pagina pubblica, locandine e biglietti | Could |  |  | Ferdinando | Pasquale, Ferdinando |
| [US-33](#us-33-configurare-la-mappa-dei-posti) | Configurare la mappa dei posti | Could | Ferdinando |  | Ferdinando | Ferdinando |
| [US-34](#us-34-selezionare-i-posti-sulla-mappa) | Selezionare i posti sulla mappa | Could |  | Gabriele |  | Gabriele |
| [US-35](#us-35-pagare-con-carta-tramite-stripe) | Pagare con carta tramite Stripe | Should |  |  | Gabriele | Gabriele |
| [US-36](#us-36-gestire-esiti-tardivi-e-pagamenti-senza-risposta) | Gestire esiti tardivi e pagamenti senza risposta | Must ✎ |  |  | Gabriele |  |
| [US-37](#us-37-consultare-ordini-e-biglietti-dei-propri-eventi) | Consultare ordini e biglietti dei propri eventi | Must |  | Gabriele | Ferdinando |  |
| [US-38](#us-38-consultare-il-cruscotto-vendite) | Consultare il cruscotto vendite | Should |  |  |  | Ferdinando |
| [US-39](#us-39-accedere-con-google) | Accedere con Google | Could |  |  |  | Pasquale |
| [US-40](#us-40-valutare-e-recensire-un-evento) | Valutare e recensire un evento | Could |  |  |  | Pasquale |
| [US-41](#us-41-cruscotto-della-piattaforma-vendite-lorde-e-commissioni) | Cruscotto della piattaforma, vendite lorde e commissioni | Should |  |  |  | Ferdinando |
| [US-42](#us-42-avvisare-i-clienti-delle-modifiche-agli-eventi) | Avvisare i clienti delle modifiche agli eventi | Should |  | Pasquale, Gabriele |  | Ferdinando |
| [US-43](#us-43-prove-di-carico-e-di-guasto) | Prove di carico e di guasto | Must |  |  | Salvatore | Salvatore |
| [US-44](#us-44-collaudo-finale) | Collaudo finale | Must |  |  | Salvatore, Gabriele | Gabriele, Pasquale |
| [US-45](#us-45-usare-una-connessione-cifrata) | Usare una connessione cifrata ＋ | Must |  | Pasquale | Pasquale |  |

### Come è stata controllata questa divisione

Uno script ha confrontato il piano con il codice vero della brutta: 654 file, 1898 collegamenti tra file, 175 indirizzi
chiamati dalle pagine e 308 dipendenze tra task. Non ha trovato file in comune nello stesso sprint né riferimenti a
parti non ancora scritte. Poi la base e i tre sprint sono stati simulati con Git in una cartella a parte, portando i file
della brutta: 24 unioni, nessun conflitto.

La prova dice che i file non si sovrappongono. Non dice che il codice funziona: quello lo dicono i test, nel giorno di
unione.

## 5. Quanto lavoro resta davvero

Jira prevede 511 ore e descrive quasi tutto come da realizzare. Però 123 dei 164 task ci sono già nella brutta, e valgono
**414 ore su 511**. Non diventano zero, perché il codice va portato, rivisto, provato e capito.

Questa è una stima nostra, da correggere dopo lo Sprint 1. Per un task già scritto conta un terzo delle ore di Jira, per
uno scritto in parte il 60%, per uno da fare tutte.

| Chi | Base | Sprint 1 | Sprint 2 | Sprint 3 | Totale |
|---|---|---|---|---|---|
| Salvatore | 20 | 12 | 13 | 18 | 62 |
| Gabriele | 10 | 24 | 20 | 15 | 69 |
| Ferdinando | 8 | 21 | 19 | 20 | 68 |
| Pasquale | 15 | 12 | 18 | 16 | 62 |
| **Totale** | **53** | **69** | **68** | **70** | **260** |

Lo Sprint 1 di Gabriele è il più carico, perché contiene tutti i servizi dell'acquisto: stanno insieme perché ognuno usa
il precedente. Se il tempo non basta, US-42.2 si può rimandare al suo Sprint 2 senza conseguenze. Il secondo da rimandare
è US-26.1, ma in quel caso US-25 e US-26 slittano allo Sprint 3.

## 6. Da decidere insieme

| Punto | Proposta | Perché |
|---|---|---|
| La nuova divisione | Approvarla in quattro prima del 23/12 | 49 task cambiano persona. Pasquale prende monitoraggio e HTTPS, così Salvatore non resta solo sulle VM |
| Dockerfile | Tenere i 13 già pronti, uno per cartella | Jira ne chiede uno unico per tutti (US-01.6). Quelli separati ci sono già, e ognuno porta il suo insieme al servizio |
| Nome «eventflow» | Deciderlo prima del primo commit della base | È quello del progetto di partenza. Compare in 395 file, comprese le metriche citate in Jira |
| Spegnere una VM | Chiedere a Salvatore dove stanno le copie. Se non c'è una terza macchina, scrivere il limite nell'Architecture Document | US-01.5 e US-43 promettono che il sistema regge. MongoDB, RabbitMQ e la gestione di Kubernetes lavorano solo con la maggioranza delle copie accesa: con due VM, se si spegne quella che ne ha di più, si fermano |
| Quanti gateway | Sul cluster uno solo: Traefik davanti e `apps/bff` dietro. `apps/gateway` resta per l'avvio sul PC | `apps/gateway` fa in gran parte lo stesso lavoro. Sul cluster vanno rifatti il blocco degli indirizzi interni e la lettura dell'indirizzo vero del visitatore, che serve ai limiti di accesso |
| Strumenti in più | Tenere solo quelli che qualcuno sa spiegare | Argo Rollouts, Prometheus, Grafana, Loki, Tempo, cert-manager, Traefik e k6 non compaiono nelle slide e nei laboratori che abbiamo. Il rilascio canary invece è spiegato nelle slide |
| Nome del metodo | Scrumban, scritto uguale ovunque | Jira parla di Scrum (TK-02), noi siamo partiti dalla lavagna Kanban. Nella relazione deve comparire un nome solo |

Sono invece già decisi: l'appello del 18/01, un ramo a testa per sprint e la partenza dal codice della brutta senza
PostgreSQL.

## 7. Le storie e i task

#### US-01: Rilascio continuo dello scheletro

**Must** · SAES-9 · Piattaforma e rilascio continuo · 8 punti · si chiude il 07/01

Come team di sviluppo, voglio che ogni modifica unita a master arrivi in produzione dopo le prove, con canary e
ritorno automatico, così che il rilascio non dipenda da passaggi manuali e ogni story finisca in produzione.

**Criteri di accettazione**

- Il repository ufficiale contiene la configurazione del cluster in infra/cluster, un commit per componente.
- Un push su un ramo esegue compilazione, test unitari e d'integrazione con MongoDB, RabbitMQ, Mailpit e S3 usa
  e getta.
- Un'unione in master costruisce solo le immagini cambiate, rilascia in verifica, esegue helm test e rilascia in
  produzione.
- Il servizio salute risponde con lo SHA del commit dai quattro punti di ingresso.
- Una seconda versione passa dal 10% per 15 minuti; un abort riporta il traffico alla versione stabile.
- ＋ Nella storia di Git non ci sono password, chiavi o certificati privati.
- ＋ Se un passo della pipeline fallisce, la modifica non viene unita.
- ＋ Ogni servizio riceve solo i propri segreti.
- ＋ I dati di MongoDB e RabbitMQ restano dopo un riavvio.
- ＋ Tutto il sistema, compreso il monitoraggio, sta nelle due VM (16 GB di memoria e 48 GB di disco ciascuna).
- ＋ Il README spiega i rami e come si avvia tutto il sistema su un PC con un solo comando.

**Task**

- [ ] **US-01.1 Configurazione del repository e file del cluster già applicati** (SAES-10, 4 h, `da fare`, base:
  Salvatore): definire .gitattributes, .editorconfig e .gitignore e scrivere il README con la struttura del
  repository; versionare in infra/cluster i manifest di nodi, CoreDNS, Traefik, MongoDB, RabbitMQ, registro
  delle immagini, Jenkins e repository git, un commit per componente.
- [ ] **US-01.2 Namespace, segreti, utenti MongoDB e RabbitMQ** (SAES-11, 4 h, `in parte`, base: Salvatore):
  creare namespace e classi di priorità; scrivere gli script che generano i Secret senza mostrarne il contenuto;
  creare un utente MongoDB per servizio e ambiente, con permessi sul solo proprio database, e gli utenti
  RabbitMQ per ambiente. _Gli script per gli utenti di MongoDB e per i segreti ci sono, ma per Docker Compose._
- [ ] **US-01.3 Permessi di rilascio, autorità interna, Argo Rollouts** (SAES-12, 3 h, `da fare`, base:
  Salvatore): creare il ServiceAccount rilascio con permessi nei soli namespace verifica e produzione;
  installare cert-manager con un'autorità di certificazione interna; installare Argo Rollouts con l'integrazione
  Traefik.
- [ ] **US-01.4 Monitoraggio, archivio dei file, Mailpit** (SAES-13, 4 h, `in parte`, Sprint 1: Pasquale ✎):
  installare Prometheus, il collettore OpenTelemetry, Loki e Tempo; installare l'archivio compatibile S3 con un
  bucket per ambiente; installare Mailpit nel namespace verifica. _Archivio S3 e Mailpit ci sono in Docker
  Compose, il monitoraggio no._
- [ ] **US-01.5 Automazione della riserva e prova di guasto** (SAES-14, 3 h, `da fare`, Sprint 1: Salvatore):
  definire il carico di riserva e lo script che lo gestisce; spegnere un server e osservare la ridistribuzione
  dei pod.
- [ ] **US-01.6 Ramo scheletro: servizio salute, Dockerfile, chart, Jenkinsfile** (SAES-15, 4 h, `in parte`,
  base: Salvatore, poi Sprint 1: Salvatore): realizzare il servizio salute con test unitari e d'integrazione;
  scrivere un Dockerfile parametrico unico per tutti i servizi; scrivere il chart Helm con i valori per verifica
  e produzione; scrivere il Jenkinsfile: prove, costruzione delle sole immagini cambiate, rilascio in verifica,
  helm test, rilascio in produzione. _Ci sono le immagini Docker; mancano servizio di prova, chart e
  Jenkinsfile._
- [ ] **US-01.7 Prova del canary e del ritorno indietro** (SAES-16, 2 h, `da fare`, Sprint 2: Salvatore):
  rilasciare una seconda versione di salute; osservare il passo al 10% e l'analisi delle metriche; interrompere
  il rilascio con un abort.
- [ ] ＋ **US-01.8 Togliere gli avanzi del progetto di partenza** (da stimare, `da fare`, base: Salvatore):
  lasciare fuori PostgreSQL, i programmi che travasavano i vecchi dati e gli utenti e le raccolte di MongoDB che
  nessuno usa; decidere se tenere il nome «eventflow».
- [ ] ＋ **US-01.9 Rilascio degli altri servizi** (da stimare, `da fare`, Sprint 2: Ferdinando e Gabriele):
  aggiungere al chart un file di valori per ogni servizio che i task di Jira non nominano: Event, Reservation,
  Order, Payment e Ticket.

**Nota.** ✎ Il task 6 chiede un Dockerfile unico per tutti i servizi. La proposta è usare i 13 già pronti, uno
per cartella (sezione 6). Il task 1 dice che il cluster è «già in funzione» sulle macchine: da qui non si può
controllare.

Riferimenti: DC-25, DC-26, DC-46..DC-55, QA-DEP-01, CRN-6, CRN-8.

#### US-02: Avvio comune dei servizi: configurazione, salute, telemetria

**Must** · SAES-17 · Piattaforma e rilascio continuo · 5 punti · si chiude il 02/01

Come sviluppatore di un servizio, voglio un avvio comune con configurazione validata, sonde di salute e
telemetria, così che ogni servizio parta e si osservi allo stesso modo senza ripetere codice.

**Criteri di accettazione**

- Un servizio con una variabile mancante non parte e il log indica la variabile.
- /health/live e /health/ready rispondono; ready è falso senza database.
- Le richieste producono la metrica eventflow_http_requests con metodo, rotta e stato e una traccia OTLP.
- Il controllo dei confini (check:boundaries) fallisce se un servizio importa un altro servizio.

**Task**

- [ ] **US-02.1 Pacchetto service-runtime: avvio, configurazione, salute, HTTP** (SAES-18, 6 h, `c'è già`, base:
  Salvatore): realizzare l'avvio NestJS con validazione delle variabili d'ambiente; realizzare le sonde
  /health/live e /health/ready; definire impostazioni HTTP comuni e tipo di carico (API o elaborazione);
  scrivere i test unitari del pacchetto.
- [ ] **US-02.2 Pacchetto telemetry: metriche, tracce, oscuramento dei dati** (SAES-19, 4 h, `c'è già`, base:
  Salvatore): definire le metriche eventflow_http_requests ed eventflow_http_request_duration; esportare le
  tracce con OTLP; oscurare i campi sensibili in log e attributi delle tracce.
- [ ] **US-02.3 Strumenti comuni del monorepo** (SAES-20, 3 h, `c'è già`, base: Salvatore): configurare
  TypeScript, ESLint e Prettier di base; fissare la versione di Node e le impostazioni di pnpm; scrivere il
  controllo check:boundaries con i suoi test.
- [ ] **US-02.4 Integrazione di salute con il pacchetto** (SAES-21, 1 h, `da fare`, Sprint 1: Salvatore):
  sostituire in salute le sonde scritte a mano con quelle del pacchetto comune.
- [ ] ＋ **US-02.5 Elenchi che si riempiono da soli** (da stimare, `da fare`, base: Salvatore): far leggere le
  cartelle presenti agli script che oggi hanno l'elenco dei servizi scritto a mano (Docker Compose, MongoDB,
  segreti, API); togliere da Git i due file generati, `apps/bff/openapi.json` e
  `packages/api-client/src/schema.ts`, e farli creare dalla pipeline.

**Nota.** Sono i pacchetti `service-runtime` e `telemetry`, più il controllo `check:boundaries`.

Riferimenti: DC-24, DC-28, CRN-2, CRN-3, CRN-8.

#### US-03: Persistenza e messaggi affidabili comuni

**Must** · SAES-22 · Piattaforma e rilascio continuo · 5 punti · si chiude il 27/12

Come sviluppatore di un servizio, voglio client MongoDB, transazioni ripetibili, outbox, inbox e broker con
ritentativi già pronti, così che nessun messaggio vada perso o elaborato due volte e le regole di consistenza
siano uguali ovunque.

**Criteri di accettazione**

- Una transazione in conflitto viene ripetuta; write concern e read concern majority.
- Un messaggio scritto nella raccolta di uscita viene pubblicato con conferma anche dopo un riavvio.
- Un messaggio già elaborato viene ignorato (inbox).
- Un consumatore che fallisce riceve il messaggio dopo 5 s, 30 s, 2 min, 10 min, poi va nella coda .dlq.
- La busta del messaggio è validata (eventId, eventType, versione, traceparent, produttore).

**Task**

- [ ] **US-03.1 Pacchetto mongo: client, modulo, schema, transazioni** (SAES-23, 4 h, `c'è già`, base:
  Gabriele): realizzare il client con write concern e read concern majority; realizzare il modulo NestJS e
  l'applicazione di schema e indici; realizzare l'esecuzione delle transazioni con ripetizione in caso di
  conflitto; predisporre gli strumenti per i test d'integrazione.
- [ ] **US-03.2 Raccolta di uscita, relay e registro dei messaggi elaborati** (SAES-24, 4 h, `c'è già`, base:
  Gabriele): realizzare la raccolta di uscita, scritta nella stessa transazione del dato; realizzare il relay
  che pubblica con conferma del broker; realizzare il registro dei messaggi elaborati.
- [ ] **US-03.3 Broker con code quorum, ritentativi e dead letter** (SAES-25, 5 h, `c'è già`, base: Gabriele):
  dichiarare l'exchange e una coda quorum per ogni consumatore; dichiarare le code di ritentativo a 5 s, 30 s, 2
  min e 10 min e la coda .dlq; realizzare il consumatore con conferma esplicita.
- [ ] **US-03.4 Busta dei messaggi** (SAES-26, 2 h, `c'è già`, base: Gabriele): definire lo schema della busta:
  eventId, eventType, versione, traceparent, produttore, istante; realizzare la costruzione di messaggi
  tipizzati; scrivere i test dello schema.

**Nota.** Sono i pacchetti `mongo`, `messaging` ed `event-contracts`. I tempi dei ritentativi e la coda `.dlq`
sono gli stessi.

Riferimenti: DC-5, DC-15..DC-18, DC-40, CRN-1.

#### US-04: Scheletro dell'App Gestione

**Must** · SAES-27 · Catalogo ed eventi · 3 punti · si chiude il 07/01

Come organizzatore o amministratore, voglio un'applicazione di gestione installabile con navigazione e messaggi
comuni, così che le funzioni di gestione abbiano un posto dove comparire.

**Criteri di accettazione**

- L'app risponde su /organizer/ con la navigazione vuota e il marchio.
- I componenti comuni (pulsanti, campi, avvisi) vengono dal pacchetto ui.
- L'immagine organizer viene costruita e rilasciata dalla pipeline.

**Task**

- [ ] **US-04.1 Applicazione React con Vite, base /organizer/** (SAES-28, 4 h, `c'è già`, base: Ferdinando):
  creare il progetto Vite con percorso base /organizer/; realizzare la cornice con marchio e navigazione;
  realizzare la visualizzazione degli avvisi all'utente.
- [ ] **US-04.2 Pacchetto ui e client dell'API** (SAES-29, 3 h, `c'è già`, base: Ferdinando): realizzare il
  pacchetto ui con pulsanti, campi e avvisi; realizzare il pacchetto api-client con identificativi e client
  HTTP; usare i due pacchetti nell'App Gestione.
- [ ] **US-04.3 Abilitazione nel chart** (SAES-30, 1 h, `da fare`, Sprint 2: Ferdinando): abilitare
  l'applicazione nei valori del chart; verificare la rotta di Traefik.

**Nota.** È `apps/organizer`.

Riferimenti: DC-8.

#### US-05: Scheletro dell'App Clienti

**Must** · SAES-31 · Prenotazione e acquisto · 3 punti · si chiude il 02/01

Come cliente, voglio un sito installabile sul telefono con intestazione, pagina iniziale e pagina di errore,
così che possa trovare la piattaforma e installarla.

**Criteri di accettazione**

- La pagina iniziale risponde su / generata dal server.
- Il manifest e il service worker permettono l'installazione; offline compare la pagina dedicata.
- L'immagine storefront viene costruita e rilasciata dalla pipeline.

**Task**

- [ ] **US-05.1 Applicazione Next.js con layout e intestazione** (SAES-32, 4 h, `c'è già`, base: Gabriele):
  realizzare layout, intestazione e pagina iniziale; realizzare le pagine di errore e di risorsa non trovata;
  realizzare la formattazione di date e prezzi con i suoi test; configurare la strumentazione per la telemetria.
- [ ] **US-05.2 Installazione come app (PWA)** (SAES-33, 2 h, `c'è già`, Sprint 1: Pasquale ✎): realizzare
  manifest, icone, service worker e pagina offline; scrivere i test dell'installazione.
- [ ] **US-05.3 Abilitazione nel chart** (SAES-34, 1 h, `da fare`, Sprint 1: Salvatore ✎): abilitare
  l'applicazione nei valori del chart; verificare la rotta di Traefik.

**Nota.** È `apps/storefront`. L'installazione sul telefono si prova dopo US-45, perché richiede HTTPS.

Riferimenti: DC-8.

#### US-06: Gateway: instradamento verso i servizi

**Must** · SAES-35 · Gateway e tempo reale · 5 punti · si chiude il 02/01

Come applicazione client, voglio un solo indirizzo che inoltri le richieste al servizio giusto, in tre gruppi di
repliche, così che il picco dei clienti non tocchi gestione e varchi.

**Criteri di accettazione**

- Le richieste /api passano dal Gateway Pubblico, /api/v1/organizations|admin|staff dal Gateway Gestione,
  /api/v1/check-in dal Gateway Ingressi.
- Il gateway espone /health/* e la documentazione OpenAPI unificata.
- Una risposta lenta di un servizio non blocca il gateway oltre il tempo massimo.
- ＋ Da fuori non si raggiungono gli indirizzi interni: `/internal/…`, `/api/v1/identity/service-token` e
  `/api/v1/identity/admin`.

**Task**

- [ ] **US-06.1 Applicazione bff: avvio, salute, inoltro** (SAES-36, 5 h, `c'è già`, base: Ferdinando ✎):
  realizzare l'applicazione NestJS del gateway con le sonde di salute; costruire gli indirizzi dei servizi dalla
  configurazione; inoltrare le richieste con tempo massimo e limite di dimensione della risposta; scrivere i
  test delle rotte.
- [ ] **US-06.2 Archivio del gateway e contratto OpenAPI unificato** (SAES-37, 3 h, `c'è già`, base: Ferdinando
  ✎): realizzare l'archivio del gateway su MongoDB; generare il contratto unificato e il client tipizzato;
  scrivere il test che confronta contratto e rotte.
- [ ] **US-06.3 Tre gruppi del gateway nel chart** (SAES-38, 2 h, `da fare`, Sprint 1: Salvatore): abilitare nel
  chart i tre gruppi di repliche del gateway con le rispettive rotte; provare i prefissi da ciascun punto di
  ingresso.
- [ ] ＋ **US-06.4 Gateway diviso in tre moduli** (da stimare, `da fare`, base: Ferdinando): dividere le rotte
  nei moduli `gestione`, `pubblico` e `ingressi`, ognuno con le sue rotte e i suoi indirizzi: sono gli stessi
  tre gruppi di US-06.3.

**Nota.** È `apps/bff`. Il criterio ＋ oggi lo garantisce il secondo gateway della brutta, `apps/gateway`. In
Jira davanti c'è Traefik e la rotta `/api/v1/identity` nasce prima del gateway (US-07.4): il blocco va quindi
rifatto lì (sezione 6).

Riferimenti: DC-2, DC-58, QA-PRF-01, QA-PRF-03.

#### US-07: Registrarsi come cliente

**Must** · SAES-39 · Accesso e identità · 5 punti · si chiude il 02/01

Come visitatore, voglio creare un account con email e password, così che possa prenotare e acquistare biglietti.

**Criteri di accettazione**

- Con dati validi l'account viene creato con ruolo cliente e la password è salvata con scrypt.
- Un'email già usata viene rifiutata con un messaggio che non rivela altri dati.
- Password troppo corta o email non valida: errore sul campo.
- Oltre 5 registrazioni al minuto dallo stesso indirizzo: risposta 429.
- ＋ Inserisco nome, cognome, email e una password di almeno 8 caratteri.
- ＋ Finita la registrazione sono già dentro, come cliente. Se stavo scegliendo dei biglietti, torno a quella
  scelta.
- ＋ Se l'email è già registrata, il sito mi propone di accedere.

**Task**

- [ ] **US-07.1 Servizio identity: Better Auth con email e password** (SAES-40, 6 h, `c'è già`, base: Pasquale):
  realizzare il servizio identity con Better Auth: email e password, JWT con JWKS, ruoli; validare gli input
  della registrazione; definire raccolte e indici di utenti, account, sessioni e limiti; limitare le
  registrazioni per indirizzo.
- [ ] **US-07.2 Pagina di registrazione** (SAES-41, 3 h, `c'è già`, base: Pasquale): realizzare la pagina di
  registrazione con il modulo e la chiamata all'API; mostrare gli errori accanto al campo interessato.
- [ ] **US-07.3 Test d'integrazione** (SAES-42, 2 h, `c'è già`, base: Pasquale): scrivere i test d'integrazione
  degli account su MongoDB; scrivere i test della configurazione.
- [ ] **US-07.4 Rotta /api/v1/identity e abilitazione nel chart** (SAES-43, 1 h, `da fare`, Sprint 1: Salvatore
  ✎): abilitare identity nel chart; verificare la rotta /api/v1/identity.

**Nota.** ✎ In Jira il task US-07.2 porta alla pagina di accesso dopo la registrazione. Per UC-ACC-01 (passo 7)
la sessione si apre subito, e il codice fa già così.

Riferimenti: UC-ACC-01, RF-CLI-01, QA-SIC-01, QA-SIC-02, DC-31, DC-36, DC-37.

#### US-08: Accedere e uscire

**Must** · SAES-44 · Accesso e identità · 8 punti · si chiude il 27/12

Come utente registrato, voglio accedere, restare collegato al massimo 8 ore e uscire, così che le mie operazioni
siano protette e la sessione non resti aperta.

**Criteri di accettazione**

- Credenziali corrette: sessione con cookie saes.session_token; errate: messaggio generico.
- Dopo 30 minuti di inattività o 8 ore la sessione scade e l'app riporta all'accesso.
- Il gateway verifica la sessione a ogni richiesta e inoltra ai servizi un token RS256 di 5 minuti.
- Una richiesta che modifica dati da un'origine estranea viene rifiutata (CSRF).
- Oltre 10 tentativi di accesso al minuto dallo stesso indirizzo: 429.
- ＋ Dopo l'accesso arrivo nell'area del mio ruolo, oppure alla pagina che avevo chiesto, se posso vederla.
- ＋ Un account disattivato riceve lo stesso messaggio di una password sbagliata.

**Task**

- [ ] **US-08.1 Inattività della sessione e limite dei tentativi** (SAES-45, 4 h, `c'è già`, base: Pasquale):
  registrare l'attività di ogni sessione; far scadere la sessione dopo 30 minuti di inattività o 8 ore
  dall'accesso; limitare i tentativi di accesso per indirizzo.
- [ ] **US-08.2 Sessione e CSRF nel gateway** (SAES-46, 6 h, `c'è già`, base: Pasquale): realizzare il modulo di
  autenticazione del gateway con verifica della sessione presso identity; emettere verso i servizi un token
  RS256 valido 5 minuti; controllare l'origine delle richieste che modificano dati (CSRF); scrivere i test
  unitari e d'integrazione.
- [ ] **US-08.3 Verifica del token nei servizi** (SAES-47, 2 h, `c'è già`, base: Pasquale): verificare firma,
  scadenza e destinatario del token con le chiavi JWKS; esporre ai controller il contesto dell'utente.
- [ ] **US-08.4 Accesso e account nell'App Clienti** (SAES-48, 4 h, `c'è già`, base: Pasquale): realizzare la
  pagina di accesso e il menu dell'account; realizzare il cambio della password; riportare all'accesso quando la
  sessione scade per inattività.
- [ ] **US-08.5 Accesso all'App Gestione** (SAES-49, 2 h, `c'è già`, base: Ferdinando ✎): realizzare il modulo
  di accesso dell'App Gestione; proteggere le pagine in base al ruolo.

Riferimenti: UC-ACC-02, RF-CLI-01, QA-SIC-01, QA-SIC-02, DC-7, DC-31, DC-36.

#### US-09: Gestire le categorie di evento

**Must** · SAES-50 · Catalogo ed eventi · 5 punti · si chiude il 07/01

Come amministratore, voglio creare, rinominare, disattivare e riattivare le categorie di evento, così che gli
organizzatori classifichino gli eventi in modo uniforme.

**Criteri di accettazione**

- Le categorie iniziali vengono create alla prima installazione.
- Nome duplicato rifiutato; una categoria usata non si cancella ma si disattiva.
- Le categorie disattivate non compaiono tra quelle selezionabili.
- Solo l'amministratore accede alle operazioni.
- ＋ Una categoria disattivata resta sugli eventi già pubblicati che la usano.

**Task**

- [ ] **US-09.1 Servizio events: base e categorie** (SAES-51, 6 h, `c'è già`, Sprint 1: Ferdinando): realizzare
  l'avvio del servizio con configurazione e controllo dei ruoli; definire la raccolta delle categorie con indice
  unico sul nome; realizzare creazione, modifica e disattivazione; creare le categorie iniziali alla prima
  installazione e documentare le operazioni nel contratto OpenAPI.
- [ ] **US-09.2 Rotte di amministrazione nel gateway** (SAES-52, 1 h, `c'è già`, Sprint 2: Ferdinando):
  aggiungere al gateway le rotte di amministrazione delle categorie e l'elenco delle categorie selezionabili.
- [ ] **US-09.3 Area amministratore e pagina delle categorie** (SAES-53, 4 h, `c'è già`, Sprint 2: Ferdinando):
  realizzare l'area amministratore con la sua navigazione; realizzare la pagina con elenco, creazione, modifica
  e disattivazione delle categorie.
- [ ] **US-09.4 Test d'integrazione** (SAES-54, 2 h, `c'è già`, Sprint 1: Ferdinando): scrivere i test
  d'integrazione dell'installazione e delle operazioni sulle categorie.

**Nota.** Eliminare una categoria oggi risponde 200. Nel Lab 2 la risposta è 204: da allineare.

Riferimenti: UC-ADM-02, RF-ADM-02, QA-SIC-01, DC-7, DC-33.

#### US-10: Configurare la commissione della piattaforma

**Must** · SAES-55 · Prenotazione e acquisto · 3 punti · si chiude il 07/01

Come amministratore, voglio impostare la percentuale di commissione, così che ogni ordine applichi l'aliquota in
vigore e resti la storia delle aliquote.

**Criteri di accettazione**

- ✎ La commissione è tra 0% e 99%, con al massimo due decimali.
- Una nuova aliquota non cambia gli ordini già fatti.
- Lo storico delle aliquote è consultabile.
- ＋ Si parte dal 5%.
- ＋ Prima di salvare devo confermare.
- ＋ Lo storico dice chi ha cambiato l'aliquota, quando e da quanto a quanto. Nessuno lo può modificare.

**Task**

- [ ] **US-10.1 Servizio orders: base e commissione** (SAES-56, 5 h, `c'è già`, Sprint 1: Gabriele): realizzare
  l'avvio del servizio orders; definire la raccolta delle aliquote con il loro storico; validare l'aliquota tra
  0 e il massimo configurato, con due decimali; documentare le operazioni nel contratto OpenAPI.
- [ ] **US-10.2 Pagina della commissione nell'area amministratore** (SAES-57, 3 h, `c'è già`, Sprint 2:
  Ferdinando ✎): realizzare la pagina con aliquota corrente e storico; realizzare la conversione delle
  percentuali con i suoi test; aggiungere al gateway la rotta della commissione.
- [ ] **US-10.3 Test d'integrazione** (SAES-58, 2 h, `c'è già`, Sprint 1: Gabriele): scrivere i test
  d'integrazione dell'aliquota e del suo storico.

**Nota.** ✎ In Jira la commissione ha una «data di inizio validità». Per UC-ADM-03 la nuova aliquota vale
subito, da 0% a 99%.

Riferimenti: UC-ADM-03, RF-ADM-02, QA-SIC-01.

#### US-11: Registrare un organizzatore

**Must** · SAES-62 · Accesso e identità · 5 punti · si chiude il 07/01

Come amministratore, voglio registrare un organizzatore con il suo referente e una password temporanea, così che
possa iniziare a creare i propri eventi.

**Criteri di accettazione**

- L'organizzatore e il suo account vengono creati; la password temporanea va cambiata al primo accesso.
- Il primo amministratore viene creato all'installazione da ADMIN_EMAIL.
- Viene pubblicato organizzatore.registrato; una modifica pubblica organizzatore.modificato.
- Ricerca ed elenco degli organizzatori per l'amministratore.
- ＋ L'organizzatore e il suo account nascono insieme. Se qualcosa fallisce non resta nulla a metà.
- ＋ Due organizzatori non possono avere la stessa denominazione, nemmeno cambiando le maiuscole.

**Task**

- [ ] **US-11.1 Organizzatori in Identity, con outbox** (SAES-63, 5 h, `c'è già`, base: Pasquale): realizzare
  creazione, modifica e ricerca degli organizzatori; creare il loro account con password temporanea; creare il
  primo amministratore da ADMIN_EMAIL all'installazione; pubblicare organizzatore.registrato e
  organizzatore.modificato tramite la raccolta di uscita.
- [ ] **US-11.2 Pagina degli organizzatori** (SAES-64, 4 h, `c'è già`, Sprint 2: Ferdinando ✎): realizzare la
  pagina con ricerca, elenco, creazione e modifica; aggiungere al gateway le rotte di amministrazione degli
  organizzatori.
- [ ] **US-11.3 Cambio obbligatorio della password temporanea** (SAES-65, 2 h, `c'è già`, base: Pasquale):
  riconoscere nel gateway lo stato di password da cambiare; reindirizzare l'utente alla pagina di cambio della
  password.
- [ ] **US-11.4 Test** (SAES-66, 2 h, `c'è già`, base: Pasquale): scrivere i test d'integrazione di
  organizzatori, primo amministratore e messaggi pubblicati.

Riferimenti: UC-ADM-01, RF-ADM-01, DC-13, DC-33.

#### US-12: Gestire gli account dello staff

**Must** · SAES-67 · Accesso e identità · 5 punti · si chiude il 07/01

Come organizzatore, voglio creare, rinominare, disattivare e riattivare gli addetti ai varchi, così che abbia il
personale pronto per gli ingressi.

**Criteri di accettazione**

- L'addetto viene creato con password temporanea e appartiene a un solo organizzatore.
- Un organizzatore non vede né modifica gli addetti di un altro.
- La disattivazione chiude subito le sessioni dell'addetto.
- Vengono pubblicati addetto.creato/modificato/disattivato/riattivato.
- ＋ Ogni addetto ha un codice identificativo unico. Codice ed email non cambiano mai.
- ＋ Un addetto si può riattivare, ma non eliminare.

**Task**

- [ ] **US-12.1 Staff in Identity** (SAES-68, 4 h, `c'è già`, Sprint 1: Pasquale): realizzare creazione con
  password temporanea, modifica, disattivazione e riattivazione; chiudere le sessioni dell'addetto alla
  disattivazione; pubblicare addetto.creato, addetto.modificato, addetto.disattivato e addetto.riattivato.
- [ ] **US-12.2 Pagina del team** (SAES-69, 3 h, `c'è già`, Sprint 2: Ferdinando ✎): realizzare la pagina del
  team; aggiungere le rotte dello staff al Gateway Gestione.
- [ ] **US-12.3 Test** (SAES-70, 2 h, `c'è già`, Sprint 1: Pasquale): scrivere i test d'integrazione degli
  addetti.

Riferimenti: UC-STF-01, RF-ORG-04, QA-SIC-01, DC-33.

#### US-13: Creare un evento

**Must** · SAES-71 · Catalogo ed eventi · 5 punti · si chiude il 02/01

Come organizzatore, voglio creare la bozza di un evento con titolo, descrizione, categoria, luogo, data e ora,
così che possa prepararlo prima di metterlo in vendita.

**Criteri di accettazione**

- La bozza appartiene all'organizzatore dell'utente; un altro organizzatore riceve 404.
- Data e ora sono interpretate nel fuso del luogo e salvate in UTC; la fine segue l'inizio.
- L'elenco mostra le bozze con stato calcolato.
- ＋ Posso salvare una bozza incompleta e riprenderla più tardi.
- ＋ Inserisco anche l'immagine di copertina. Un file non ammesso è rifiutato.
- ＋ Posso riusare un luogo già inserito.

**Task**

- [ ] **US-13.1 Bozze e luoghi** (SAES-72, 5 h, `c'è già`, Sprint 1: Ferdinando): realizzare elenco, lettura e
  creazione delle bozze; realizzare l'elenco dei luoghi; calcolare lo stato dell'evento nella vista; definire
  raccolte, schemi dell'evento e messaggio evento.creato.
- [ ] **US-13.2 Elenco e modulo dell'evento** (SAES-73, 5 h, `c'è già`, Sprint 1: Ferdinando): realizzare
  l'elenco degli eventi con stato; realizzare il modulo con luogo, data e ora nel fuso del luogo; realizzare il
  riepilogo dell'evento; scrivere i test della gestione dei fusi orari.
- [ ] **US-13.3 Test** (SAES-74, 2 h, `c'è già`, Sprint 1: Ferdinando): scrivere i test d'integrazione di bozze,
  luoghi e appartenenza all'organizzatore.
- [ ] ⇄ **US-13.4 Locandine e immagini su S3** (SAES-183, era US-32.1, 4 h, `c'è già`, Sprint 1: Ferdinando):
  realizzare il caricamento con controllo di formato e dimensione; definire i contratti; aggiungere la rotta di
  caricamento al gateway.

**Nota.** ⇄ US-13.4 in Jira è in US-32, cioè in una storia Could di metà gennaio. La traccia però chiede la
copertina tra i Must (p. 5).

Riferimenti: UC-EVT-01, RF-ORG-01, DC-33.

#### US-14: Configurare le categorie di biglietto

**Must** · SAES-75 · Catalogo ed eventi · 5 punti · si chiude il 02/01

Come organizzatore, voglio definire le categorie di biglietto con prezzo e quantità, così che l'evento sia
pronto per la vendita.

**Criteri di accettazione**

- Ogni categoria ha nome, prezzo in centesimi (fino al massimo configurato) e quantità.
- La configurazione si salva anche incompleta (bozza) e si valida per la pubblicazione.
- Le categorie senza posto numerato usano un contatore.
- ＋ Ogni categoria ha un periodo di vendita, che si chiude entro l'inizio dell'evento.
- ＋ Il prezzo può essere zero, la quantità è almeno uno.

**Task**

- [ ] **US-14.1 Configurazione dell'evento** (SAES-76, 5 h, `c'è già`, Sprint 1: Ferdinando): definire lo schema
  completo e lo schema parziale della configurazione; separare i dati della bozza da quelli destinati alla
  vendita; realizzare le operazioni di salvataggio della configurazione.
- [ ] **US-14.2 Pagina di configurazione** (SAES-77, 5 h, `c'è già`, Sprint 1: Ferdinando): realizzare la pagina
  con categorie, prezzi e quantità; indicare cosa manca per poter pubblicare.
- [ ] **US-14.3 Test** (SAES-78, 2 h, `c'è già`, Sprint 1: Ferdinando): scrivere i test d'integrazione dei casi
  di configurazione.
- [ ] ＋ **US-14.4 Periodo di vendita per categoria** (da stimare, `c'è già`, Sprint 1: Ferdinando): salvarlo e
  controllarlo nel servizio; metterlo nella pagina di configurazione; scrivere i test.

**Nota.** ✎ Il periodo di vendita non compare in nessun ticket di Jira, ma la traccia lo chiede tra i Must (p.
5).

Riferimenti: UC-EVT-03, RF-ORG-02.

#### US-15: Vendite e disponibilità in Reservation

**Must** · SAES-79 · Prenotazione e acquisto · 5 punti · si chiude il 07/01

Come sistema di vendita, voglio ricevere da Event i posti e le categorie da mettere in vendita e confermarne
l'attivazione, così che l'assegnazione dei posti sia decisa da un solo servizio.

**Criteri di accettazione**

- vendita.attivazione-richiesta crea vendita e contatori in una transazione.
- Una configurazione non valida risponde con vendita.attivazione-fallita e il motivo.
- Lo stato pubblico della vendita (/api/v1/sales/{id}) mostra le disponibilità per categoria.
- Messaggi duplicati non creano due vendite.

**Task**

- [ ] **US-15.1 Servizio reservations: base e vendite** (SAES-80, 6 h, `c'è già`, base: Gabriele): realizzare
  l'avvio del servizio reservations; definire le raccolte di vendite, contatori e posti; consumare
  vendita.attivazione-richiesta e creare vendita e contatori in transazione; rispondere con l'esito e realizzare
  la lettura dello stato pubblico.
- [ ] **US-15.2 Contratti della vendita** (SAES-81, 2 h, `c'è già`, base: Gabriele): definire gli schemi di
  vendita.attivazione-richiesta, vendita.attivata, vendita.attivazione-fallita e dello stato pubblico.
- [ ] **US-15.3 Rotta pubblica sales nel gateway** (SAES-82, 1 h, `c'è già`, Sprint 2: Gabriele): aggiungere al
  Gateway Pubblico la rotta /api/v1/sales/{id}.
- [ ] **US-15.4 Test** (SAES-83, 2 h, `c'è già`, base: Gabriele): scrivere i test d'integrazione di schema,
  attivazione e duplicati.

Riferimenti: DC-14, DC-20, DC-13.

#### US-16: Pubblicare un evento

**Must** · SAES-94 · Catalogo ed eventi · 8 punti · si chiude il 02/01

Come organizzatore, voglio pubblicare un evento completo e vedere l'esito, così che i clienti possano trovarlo e
acquistare.

**Criteri di accettazione**

- La pubblicazione verifica completezza e versione della bozza.
- L'evento diventa Pubblicato solo dopo vendita.attivata; con vendita.attivazione-fallita resta Bozza con il
  motivo.
- Con Reservation fermo la richiesta resta in coda e si completa al suo ritorno; l'organizzatore può ripetere.
- Viene pubblicato evento.pubblicato; da qui la disponibilità del catalogo segue vendita.disponibilita-cambiata.
- ＋ Prima di confermare vedo un riepilogo. Se intanto la bozza è cambiata, devo rivederlo.
- ＋ Un evento pubblicato non può tornare in Bozza.
- ＋ Gli stati In corso e Concluso scattano da soli, nel fuso orario del luogo.

**Task**

- [ ] **US-16.1 Servizio di pubblicazione** (SAES-95, 6 h, `c'è già`, Sprint 1: Ferdinando): controllare
  completezza e versione della bozza; inviare vendita.attivazione-richiesta e gestire gli esiti; pubblicare
  evento.pubblicato; aggiornare la disponibilità del catalogo da vendita.disponibilita-cambiata.
- [ ] **US-16.2 Pagina della pubblicazione** (SAES-96, 4 h, `c'è già`, Sprint 1: Ferdinando): realizzare la
  pagina con controlli mancanti, stato della richiesta e motivo dell'eventuale rifiuto; permettere di ripetere
  la pubblicazione.
- [ ] **US-16.3 Test** (SAES-97, 3 h, `c'è già`, Sprint 1: Ferdinando): scrivere i test d'integrazione della
  pubblicazione; scrivere i test con reservations non disponibile.

Riferimenti: UC-EVT-04, RF-ORG-01, DC-20.

#### US-17: Cercare e consultare gli eventi

**Must** · SAES-84 · Catalogo ed eventi · 8 punti · si chiude il 07/01

Come visitatore, voglio vedere gli eventi in evidenza, cercarli per testo, categoria, luogo e data e aprire il
dettaglio, così che scelga l'evento da acquistare.

**Criteri di accettazione**

- ✎ Il catalogo mostra solo eventi Pubblicati e In corso; il dettaglio legge la disponibilità dallo stato
  pubblico della vendita.
- Le risposte del catalogo sono conservabili 15 s nel browser e 30 s nelle cache condivise.
- Ricerca con suggerimenti dopo 2 caratteri; nessun risultato: messaggio.
- Il dettaglio mostra data, luogo, organizzatore (copia da organizzatore.*), categorie e prezzi.
- ＋ Gli eventi sono in ordine di data, con copertina e prezzo minimo. Le bozze non compaiono mai.
- ＋ Filtro anche per organizzatore.
- ＋ Per ogni categoria vedo il periodo di vendita. Se è esaurita, chiusa o non ancora in vendita non si può
  scegliere.
- ＋ Il link diretto a un evento pubblicato si apre senza passare dal catalogo.

**Task**

- [ ] **US-17.1 Copia degli organizzatori in Events** (SAES-85, 3 h, `c'è già`, Sprint 1: Ferdinando ✎):
  consumare organizzatore.registrato e organizzatore.modificato; aggiornare la copia in modo idempotente.
- [ ] **US-17.2 Vista di lettura del catalogo** (SAES-86, 5 h, `c'è già`, Sprint 1: Ferdinando ✎): realizzare la
  vista con i soli eventi pubblicati; realizzare ricerca testuale e suggerimenti; impostare le intestazioni di
  cache; definire i contratti della ricerca.
- [ ] **US-17.3 Ricerca nel gateway** (SAES-87, 2 h, `c'è già`, Sprint 2: Gabriele ✎): aggiungere al gateway le
  rotte di ricerca e degli eventi pubblici.
- [ ] **US-17.4 Pagine del catalogo** (SAES-88, 6 h, `c'è già`, Sprint 2: Gabriele ✎): realizzare la pagina
  iniziale con gli eventi in evidenza; realizzare elenco e scheda dell'evento; realizzare la casella di ricerca
  con suggerimenti; mostrare nel dettaglio data, luogo, organizzatore, categorie e prezzi.
- [ ] **US-17.5 Test** (SAES-89, 2 h, `in parte`, Sprint 1: Ferdinando ✎): scrivere i test d'integrazione del
  catalogo; scrivere la prova end-to-end della consultazione. _Ci sono i test d'integrazione; la prova nel
  browser è da riscrivere (US-44.2)._

**Nota.** ✎ Per UC-CAT-01 il catalogo mostra anche gli eventi In corso.

Riferimenti: UC-CAT-01, RF-CLI-02, QA-PRF-01, QA-PRF-02, DC-6.

#### US-18: Prenotare biglietti

**Must** · SAES-98 · Prenotazione e acquisto · 8 punti · si chiude il 07/01

Come cliente, voglio prenotare una quantità di biglietti per categoria e vedere quanto tempo ho per pagare, così
che i biglietti siano miei mentre completo l'acquisto.

**Criteri di accettazione**

- Al massimo 4 biglietti per prenotazione e una sola prenotazione attiva per cliente ed evento.
- Con cento richieste contemporanee per l'ultimo biglietto una sola riesce, le altre ricevono subito il rifiuto.
- La stessa richiesta ripetuta (Idempotency-Key) restituisce la stessa prenotazione.
- La prenotazione mostra la scadenza a 10 minuti e l'ora del server.
- Il cliente può annullare la propria prenotazione.
- ＋ Ottengo tutti i biglietti chiesti o nessuno. Se non bastano, vedo la disponibilità aggiornata.
- ＋ Se ho già una prenotazione per l'evento la riuso, la sostituisco o la annullo.
- ＋ Se prezzo, data o luogo cambiano mentre scelgo, vedo la differenza e devo confermare di nuovo.

**Task**

- [ ] **US-18.1 Prenotazione a quantità** (SAES-99, 6 h, `c'è già`, Sprint 1: Gabriele): verificare i limiti
  della prenotazione; decrementare i contatori con aggiornamento condizionato in transazione; gestire la chiave
  di idempotenza; realizzare lettura e annullamento della prenotazione.
- [ ] **US-18.2 Pannello di vendita e prenotazione attiva** (SAES-100, 5 h, `c'è già`, Sprint 2: Gabriele):
  realizzare il pannello di vendita con la scelta delle quantità; realizzare la pagina della prenotazione con
  dettagli, conto alla rovescia e avvisi; permettere l'annullamento dalla pagina.
- [ ] **US-18.3 Rotte delle prenotazioni nel gateway** (SAES-101, 1 h, `c'è già`, Sprint 2: Gabriele):
  aggiungere al gateway le rotte di creazione, lettura e annullamento.
- [ ] **US-18.4 Test di concorrenza e d'integrazione** (SAES-102, 3 h, `c'è già`, Sprint 1: Gabriele): scrivere
  i test d'integrazione della prenotazione; scrivere la prova di concorrenza sull'ultimo biglietto.
- [ ] ＋ **US-18.5 Variazioni e prenotazione già aperta** (da stimare, `c'è già`, Sprint 1: Gabriele): far
  confermare le variazioni di prezzo, data e luogo; gestire riuso e sostituzione della prenotazione; scrivere i
  test.

Riferimenti: UC-ACQ-01, RF-CLI-03, QA-DSP-02, QA-PRF-01, DC-14, DC-15, DC-18.

#### US-19: Far scadere le prenotazioni

**Must** · SAES-103 · Prenotazione e acquisto · 5 punti · si chiude il 07/01

Come cliente in attesa, voglio che i biglietti non pagati tornino in vendita alla scadenza, così che nessuno
blocchi i posti senza comprarli.

**Criteri di accettazione**

- Ogni replica controlla ogni 5 s le prenotazioni scadute; ogni scadenza avviene una sola volta.
- Posti e contatori tornano disponibili nella stessa transazione.
- Viene pubblicato prenotazione.scaduta.
- Una prenotazione oltre la scadenza è considerata scaduta anche prima del controllo.
- ＋ I biglietti liberati si possono prenotare solo se le vendite sono ancora aperte.

**Task**

- [ ] **US-19.1 Scadenzario e rilascio dei posti** (SAES-104, 5 h, `c'è già`, Sprint 1: Gabriele): realizzare lo
  scadenzario che su ogni replica controlla ogni 5 secondi, con presa in carico esclusiva; rilasciare posti e
  contatori in transazione; pubblicare prenotazione.scaduta; considerare scaduta in lettura una prenotazione
  oltre il termine.
- [ ] **US-19.2 Scadenza nell'interfaccia** (SAES-105, 2 h, `c'è già`, Sprint 2: Gabriele): mostrare lo stato
  scaduto nel conto alla rovescia; riportare il cliente alla scelta dei biglietti.
- [ ] **US-19.3 Test** (SAES-106, 2 h, `c'è già`, Sprint 1: Gabriele): scrivere i test d'integrazione del ciclo
  di vita della prenotazione.

Riferimenti: UC-ACQ-04, RF-CLI-03, CRN-5, DC-10, DC-19.

#### US-20: Circuit breaker e limiti delle richieste

**Must** · SAES-107 · Gateway e tempo reale · 3 punti · si chiude il 27/12

Come cliente durante il picco, voglio che un servizio in difficoltà non trascini con sé gli altri, così che le
funzioni non coinvolte restino disponibili.

**Criteri di accettazione**

- Dopo 5 errori consecutivi verso una dipendenza il circuito si apre per 10 s e risponde subito.
- Il gateway limita le richieste concorrenti e risponde 429/503 invece di accumularle.
- La metrica eventflow_dependency_up riflette lo stato di ogni dipendenza.
- ＋ Se un servizio è fermo vedo subito un messaggio chiaro, e il resto del sito funziona.

**Task**

- [ ] **US-20.1 Circuit breaker comune** (SAES-108, 3 h, `c'è già`, base: Pasquale): realizzare il circuit
  breaker con soglia di 5 errori e apertura di 10 secondi; usarlo nei client HTTP del gateway; scrivere i test.
- [ ] **US-20.2 Ammissione delle richieste** (SAES-109, 2 h, `c'è già`, base: Pasquale): realizzare il controllo
  di ammissione configurabile con EVENTFLOW_HTTP_CONCURRENCY; rispondere 429 o 503 oltre il limite; scrivere i
  test.
- [ ] **US-20.3 Metrica delle dipendenze** (SAES-110, 1 h, `in parte`, base: Pasquale): definire la metrica
  eventflow_dependency_up aggiornata dal circuit breaker. _La metrica segue solo RabbitMQ, non il circuit
  breaker._

Riferimenti: DC-39, QA-DSP-03, QA-PRF-01.

#### US-21: Cercare e consultare gli eventi della piattaforma

**Must** · SAES-90 · Catalogo ed eventi · 3 punti · si chiude il 07/01

Come amministratore, voglio cercare tra tutti gli eventi della piattaforma e aprirne il dettaglio, così che
possa controllare cosa viene venduto.

**Criteri di accettazione**

- Ricerca per titolo, organizzatore, stato e periodo.
- Il dettaglio mostra configurazione e stato della vendita.
- Solo l'amministratore accede.
- ＋ Le bozze non compaiono mai.
- ＋ Filtro anche per categoria di evento.
- ＋ Il dettaglio è in sola lettura. Da un evento passo alla pagina del suo organizzatore.

**Task**

- [ ] **US-21.1 Ricerca degli eventi della piattaforma** (SAES-91, 3 h, `c'è già`, Sprint 2: Ferdinando ✎):
  realizzare la ricerca per titolo, organizzatore, stato e periodo; realizzare il dettaglio con configurazione e
  stato della vendita; controllare il ruolo di amministratore.
- [ ] **US-21.2 Pagina dell'amministratore** (SAES-92, 3 h, `c'è già`, Sprint 2: Ferdinando ✎): realizzare la
  pagina degli eventi con filtri e dettaglio; aggiungere al gateway le rotte di amministrazione degli eventi.
- [ ] **US-21.3 Test** (SAES-93, 1 h, `c'è già`, Sprint 2: Ferdinando ✎): scrivere i test d'integrazione dei
  casi dell'amministratore.

Riferimenti: UC-ADM-04, RF-ADM-03.

#### US-22: Completare l'acquisto: ordine e saga

**Must** · SAES-111 · Prenotazione e acquisto · 8 punti · si chiude il 07/01

Come cliente con una prenotazione, voglio avviare il pagamento e sapere quando l'ordine è completato, così che
ottenga i biglietti.

**Criteri di accettazione**

- Un solo ordine per prenotazione; la prenotazione passa a In pagamento.
- Con esito accettato entro l'attesa la prenotazione diventa Convertita e l'ordine Pagato, poi Completato con
  biglietti.emessi.
- Con esito rifiutato l'ordine viene annullato e la prenotazione torna Attiva se non scaduta.
- Totale zero: l'ordine passa subito a Pagato.
- L'ordine registra lordo, aliquota, commissione e netto; nome ed email sono cifrati.
- ＋ Mentre il pagamento è in corso i biglietti restano riservati, al massimo per 2 minuti.
- ＋ Se pagamento e scadenza arrivano insieme vale un solo esito. Un biglietto venduto non torna in vendita.
- ＋ Se data, ora o luogo sono cambiati dopo la prenotazione, devo confermarli prima di pagare.

**Task**

- [ ] **US-22.1 Avvio dell'acquisto e transizioni dell'ordine** (SAES-112, 6 h, `c'è già`, Sprint 1: Gabriele):
  creare l'ordine dalla prenotazione; calcolare lordo, aliquota, commissione e netto e cifrare nome ed email;
  realizzare le transizioni Pagato, Completato e Annullato da pagamento.esito, prenotazione.scaduta e
  biglietti.emessi; realizzare le letture dell'ordine e gli avvisi in tempo reale.
- [ ] **US-22.2 Transizioni interne di Reservation** (SAES-113, 3 h, `c'è già`, Sprint 1: Gabriele): realizzare
  le operazioni interne per In pagamento, Convertita e ritorno ad Attiva.
- [ ] **US-22.3 Pagine dell'ordine** (SAES-114, 4 h, `c'è già`, Sprint 2: Gabriele): realizzare il pannello di
  pagamento con il riepilogo; realizzare elenco e dettaglio degli ordini.
- [ ] **US-22.4 Test** (SAES-115, 3 h, `c'è già`, Sprint 1: Gabriele): scrivere i test d'integrazione
  dell'acquisto e delle letture dell'ordine.
- [ ] ⇄ **US-22.5 Token di servizio** (SAES-159, era US-28.3, 3 h, `c'è già`, base: Pasquale ✎): emettere in
  identity token di servizio (client credentials); realizzare il client comune che ottiene e rinnova il token.

**Nota.** ⇄ US-22.5 in Jira è in US-28, prevista l'8 e il 9 gennaio. Le operazioni interne di US-22.2 però
accettano solo chiamate con quel token, quindi entra già nella base. La parte di Order che ascolta
`biglietti.emessi` si scrive dopo US-24.1.

Riferimenti: UC-ACQ-03, RF-CLI-04, QA-DSP-02, DC-14, DC-17, DC-18.

#### US-23: Pagare con il pagamento simulato

**Must** · SAES-129 · Prenotazione e acquisto · 5 punti · si chiude il 07/01

Come cliente, voglio pagare con il metodo simulato e vedere l'esito, così che possa completare l'acquisto in
ambiente di prova.

**Criteri di accettazione**

- Il tentativo ha una scadenza di 2 minuti; la conferma simulata produce pagamento.esito.
- Esiti duplicati non producono due ordini pagati.
- Lo stato del pagamento è consultabile e la pagina si aggiorna.

**Task**

- [ ] **US-23.1 Servizio payments con adattatore simulato** (SAES-130, 6 h, `c'è già`, Sprint 1: Gabriele):
  realizzare il servizio payments; creare tentativi con scadenza a 2 minuti; realizzare il registro dei
  fornitori con l'adattatore simulato; produrre pagamento.esito e realizzare la lettura dello stato.
- [ ] **US-23.2 Pagamento simulato nell'App Clienti** (SAES-131, 3 h, `c'è già`, Sprint 2: Gabriele): realizzare
  il pannello del pagamento simulato; aggiornare lo stato con interrogazione periodica di riserva; scrivere i
  test.
- [ ] **US-23.3 Test** (SAES-132, 2 h, `c'è già`, Sprint 1: Gabriele): scrivere i test d'integrazione dei
  tentativi; scrivere il test del percorso dalla prenotazione al pagamento.

Riferimenti: UC-ACQ-03, RF-CLI-04, QA-INT-01, DC-38.

#### US-24: Consultare e stampare i propri biglietti

**Must** · SAES-116 · Biglietti e varchi · 8 punti · si chiude il 07/01

Come cliente che ha acquistato, voglio vedere i miei biglietti con il QR, stamparli e copiarne il codice, così
che possa entrare all'evento.

**Criteri di accettazione**

- I biglietti vengono emessi una sola volta per ordine e riga quando arriva ordine.pagato.
- Il QR contiene una credenziale casuale di 192 bit; nel database ci sono solo l'impronta SHA-256 e la copia
  cifrata.
- Solo il proprietario vede i propri biglietti.
- Il biglietto si stampa in formato A4 e si apre dal telefono.
- ＋ La stampa contiene lo stesso QR e, sotto, il codice completo in chiaro.
- ＋ Un biglietto già usato mostra la data e l'ora dell'ingresso.
- ＋ Se l'ordine è pagato ma i biglietti non sono pronti, leggo «Biglietti in preparazione».
- ＋ Ogni biglietto mostra evento, data, luogo, categoria, stato e, se c'è, il posto.

**Task**

- [ ] **US-24.1 Servizio tickets: emissione e credenziali** (SAES-117, 6 h, `c'è già`, Sprint 1: Gabriele ✎):
  realizzare il servizio tickets; consumare ordine.pagato ed emettere i biglietti in modo idempotente per ordine
  e riga; generare una credenziale casuale di 192 bit e conservarne impronta SHA-256 e copia cifrata; realizzare
  le letture del proprietario e pubblicare biglietti.emessi.
- [ ] **US-24.2 Pagine dei biglietti** (SAES-118, 5 h, `c'è già`, Sprint 2: Gabriele ✎): realizzare elenco e
  scheda del biglietto con il QR; realizzare la versione stampabile A4 e la vista per telefono.
- [ ] **US-24.3 Test** (SAES-119, 2 h, `c'è già`, Sprint 1: Gabriele ✎): scrivere i test d'integrazione
  dell'emissione e delle API dei biglietti.

Riferimenti: UC-ACQ-05, RF-CLI-05, QA-SIC-01, QA-SIC-02, DC-35.

#### US-25: Modificare un evento

**Must** · SAES-125 · Catalogo ed eventi · 5 punti · si chiude il 12/01

Come organizzatore, voglio modificare la bozza e, per un evento pubblicato, data, ora e luogo, così che le
informazioni restino corrette.

**Criteri di accettazione**

- Le modifiche ammesse dipendono dallo stato (Bozza, Pubblicato, In corso, Concluso).
- Una modifica di data, ora o luogo pubblica evento.modificato con valori prima e dopo.
- I clienti che aprono l'evento vedono la variazione evidenziata.
- ＋ In Bozza e Pubblicato cambio tutto, In corso solo descrizione e copertina, Concluso niente.
- ＋ Se cambio data, ora o luogo di un evento pubblicato vedo il prima e il dopo e devo confermare. Il nuovo
  inizio è nel futuro e dopo la chiusura delle vendite.
- ＋ I biglietti già emessi restano validi, con lo stesso codice.

**Task**

- [ ] **US-25.1 Modifica della bozza e dell'evento pubblicato** (SAES-126, 4 h, `c'è già`, Sprint 2:
  Ferdinando): realizzare la modifica con controllo di appartenenza e di stato; pubblicare evento.modificato con
  i valori prima e dopo per data, ora e luogo.
- [ ] **US-25.2 Modifica nell'App Gestione e avviso nell'App Clienti** (SAES-127, 3 h, `in parte`, Sprint 2:
  Ferdinando, poi Sprint 3: Pasquale ✎): realizzare la modalità di modifica nel modulo dell'evento; mostrare la
  variazione nella scheda dell'evento dell'App Clienti. _La variazione si vede mentre si prenota o si paga, non
  aprendo la scheda dell'evento._
- [ ] **US-25.3 Test** (SAES-128, 2 h, `c'è già`, Sprint 2: Ferdinando): scrivere i test d'integrazione delle
  modifiche per stato.

Riferimenti: UC-EVT-02, RF-ORG-01, DC-3.

#### US-26: Modificare categorie e disponibilità di un evento pubblicato

**Must** · SAES-146 · Prenotazione e acquisto · 5 punti · si chiude il 07/01

Come organizzatore, voglio cambiare prezzi e quantità o sospendere e riprendere la vendita di un evento
pubblicato, così che possa adattare la vendita senza ripubblicare.

**Criteri di accettazione**

- La modifica passa da vendita.modifica-richiesta con versione; esito vendita.modificata o
  vendita.modifica-rifiutata.
- Una modifica che toccherebbe biglietti prenotati viene rifiutata per intero con l'elenco.
- Sospensione e ripresa con vendita.disponibilita-richiesta.
- Le richieste senza risposta vengono ripetute.
- ＋ Il prezzo nuovo vale solo per le prenotazioni successive.
- ＋ Una categoria con biglietti venduti o riservati non si elimina: posso solo chiuderne le vendite.

**Task**

- [ ] **US-26.1 Modifiche della vendita in Reservation** (SAES-147, 4 h, `c'è già`, Sprint 1: Gabriele):
  consumare vendita.modifica-richiesta con controllo della versione; rifiutare per intero una modifica che tocca
  biglietti prenotati; gestire sospensione e ripresa con vendita.disponibilita-richiesta; completare i contratti
  della vendita.
- [ ] **US-26.2 Richieste di modifica in Events** (SAES-148, 3 h, `c'è già`, Sprint 2: Ferdinando ✎): inviare le
  richieste di modifica e di disponibilità; gestire gli esiti; ripetere le richieste rimaste senza risposta.
- [ ] **US-26.3 Modifica della vendita nell'App Gestione** (SAES-149, 2 h, `c'è già`, Sprint 2: Ferdinando ✎):
  realizzare la pagina di modifica di categorie e disponibilità con esito e motivi del rifiuto.
- [ ] **US-26.4 Test** (SAES-150, 2 h, `c'è già`, Sprint 2: Ferdinando ✎): scrivere i test d'integrazione di
  modifica, rifiuto, sospensione e ripresa.

Riferimenti: UC-EVT-03, RF-ORG-02, DC-20.

#### US-27: Assegnare lo staff agli eventi

**Must** · SAES-133 · Biglietti e varchi · 5 punti · si chiude il 12/01

Come organizzatore, voglio assegnare e revocare gli addetti per ciascun evento, così che solo il personale
previsto controlli gli ingressi.

**Criteri di accettazione**

- Si assegnano solo addetti attivi dello stesso organizzatore.
- La revoca ha effetto dalla richiesta successiva dell'addetto.
- Ticket tiene la copia di eventi e addetti dai messaggi evento.* e addetto.*.
- ＋ Assegno addetti solo a eventi non conclusi. Posso farlo anche su una bozza: loro la vedono dopo la
  pubblicazione.
- ＋ Un addetto disattivato perde le assegnazioni agli eventi non conclusi.
- ＋ Gli ingressi già registrati da un addetto tolto restano validi.
- ＋ Se pubblico un evento senza addetti ricevo un avviso, ma posso proseguire.

**Task**

- [ ] **US-27.1 Assegnazioni in Ticket** (SAES-134, 4 h, `c'è già`, Sprint 2: Pasquale ✎): mantenere le copie di
  eventi e addetti da evento.* e addetto.*; realizzare assegnazione e revoca con controlli di stato e
  appartenenza.
- [ ] **US-27.2 Staff dell'evento nell'App Gestione** (SAES-135, 3 h, `c'è già`, Sprint 3: Ferdinando):
  realizzare la pagina dello staff dell'evento; aggiungere le rotte al Gateway Gestione.
- [ ] **US-27.3 Test** (SAES-136, 2 h, `c'è già`, Sprint 2: Pasquale ✎): scrivere i test d'integrazione di
  assegnazioni e copie.

**Nota.** Togliere un'assegnazione oggi risponde 200. Nel Lab 2 la risposta è 204: da allineare.

Riferimenti: UC-STF-02, RF-ORG-04, QA-SIC-01, DC-12, DC-32.

#### US-28: Ricevere la conferma dell'acquisto per email

**Should** ✎ · SAES-156 · Notifiche, reportistica e recensioni · 5 punti · si chiude il 07/01

Come cliente, voglio ricevere un'email con il riepilogo dell'ordine e il collegamento ai biglietti, così che
abbia una conferma anche fuori dal sito.

**Criteri di accettazione**

- All'arrivo di ordine.completato parte un'email al contatto dell'acquirente.
- Con il servizio email fermo l'invio viene ritentato e l'acquisto resta completato.
- In verifica le email finiscono in Mailpit.

**Task**

- [ ] **US-28.1 Servizio notification: conferma d'acquisto** (SAES-157, 5 h, `c'è già`, Sprint 2: Salvatore):
  realizzare il servizio notification; consumare ordine.completato; realizzare la coda d'invio con ritentativi e
  il modello dell'email di conferma; realizzare il trasporto SMTP comune.
- [ ] **US-28.2 Dati di consegna in Order** (SAES-158, 2 h, `c'è già`, Sprint 1: Gabriele ✎): realizzare in
  orders l'operazione interna con contatto, righe ed evento dell'ordine.
- [ ] **US-28.4 Test** (SAES-160, 2 h, `c'è già`, Sprint 2: Salvatore): scrivere i test d'integrazione del
  servizio, dei canali e della coda con Mailpit.

**Nota.** ✎ In Jira è Must. Per la traccia l'email è Should (p. 4). Per arrivare a una casella vera, le VM
devono poter uscire su Internet. US-28.3 è passato in US-22.

Riferimenti: RF-CLI-07, QA-DSP-03, DC-3, DC-40.

#### US-29: Controllare gli ingressi ai varchi

**Must** · SAES-141 · Biglietti e varchi · 8 punti · si chiude il 07/01

Come addetto, voglio vedere gli eventi assegnati, inquadrare il QR e registrare l'ingresso, così che faccia
entrare solo chi ha un biglietto valido.

**Criteri di accettazione**

- L'addetto vede solo gli eventi assegnati e lo stato dei varchi.
- La verifica non modifica il biglietto; la registrazione lo porta a Utilizzato una sola volta.
- La stessa richiesta ripetuta (requestId) restituisce l'esito originale; con otto addetti sullo stesso
  biglietto un solo ingresso.
- Senza risposta entro 2 secondi l'app ripete con lo stesso requestId.
- Viene pubblicato ingresso.registrato.
- ＋ I varchi aprono 120 minuti prima dell'inizio e chiudono alla fine. A varchi chiusi leggo solo i dati
  dell'evento.
- ＋ Inquadro il QR da un telefono o da un foglio stampato, oppure scrivo il codice a mano.
- ＋ L'esito è uno di questi: valido, sconosciuto, di un altro evento, già utilizzato.
- ＋ Se è già utilizzato vedo data, ora e codice dell'addetto che ha registrato l'ingresso.
- ＋ Non vedo mai i dati di chi ha comprato, né a quale altro evento appartiene il biglietto.
- ＋ Un esito originale ricevuto dopo una ripetizione è segnato come «recuperato».
- ＋ Senza connessione non si registra nessun ingresso.
- ＋ Se non ho eventi assegnati, o vengo tolto da uno, il sistema me lo dice.

**Task**

- [ ] **US-29.1 Verifica e registrazione in Ticket** (SAES-142, 5 h, `c'è già`, Sprint 2: Pasquale): realizzare
  l'elenco degli eventi assegnati con lo stato dei varchi; realizzare la verifica, che non modifica il
  biglietto; realizzare la registrazione atomica con requestId; pubblicare ingresso.registrato.
- [ ] **US-29.2 App Ingressi installabile** (SAES-143, 5 h, `in parte`, Sprint 2: Pasquale): realizzare l'App
  Ingressi con accesso, scelta dell'evento e lettura del QR dalla fotocamera; realizzare manifest e service
  worker; ripetere la richiesta con lo stesso requestId dopo 2 secondi senza risposta; scrivere i test. _Manca
  la ripetizione automatica dopo 2 secondi: oggi l'addetto preme «Ripeti la richiesta»._
- [ ] **US-29.3 Gateway Ingressi e Identity varchi** (SAES-144, 2 h, `da fare`, Sprint 2: Pasquale): aggiungere
  le rotte degli ingressi al Gateway Ingressi; abilitare nel chart Identity varchi e Gateway Ingressi con la
  priorità saes-varchi.
- [ ] **US-29.4 Test** (SAES-145, 3 h, `c'è già`, Sprint 2: Pasquale): scrivere i test d'integrazione di
  verifica, registrazione e ripetizione; scrivere la prova con otto addetti sullo stesso biglietto.
- [ ] ＋ **US-29.5 Codice a mano, esiti e orario dei varchi** (da stimare, `c'è già`, Sprint 2: Pasquale):
  aggiungere l'inserimento a mano, i quattro esiti e il controllo dell'orario di apertura; scrivere i test.

**Nota.** Va provato su un telefono vero, dopo US-45: senza HTTPS il browser non apre la fotocamera.

Riferimenti: UC-ACS-01, UC-ACS-02, UC-ACS-03, RF-STF-01..03, QA-PRF-03, DC-44, DC-45.

#### US-30: Aggiornamenti in tempo reale

**Should** ✎ · SAES-120 · Gateway e tempo reale · 5 punti · si chiude il 12/01

Come cliente o organizzatore, voglio vedere posti, pagamento e ordini aggiornarsi senza ricaricare la pagina,
così che sappia subito cosa succede.

**Criteri di accettazione**

- Il gateway inoltra dati.invalidati, vendita.disponibilita-cambiata, pagamento.esito e ordine.* sul canale SSE.
- Ogni replica del gateway ha una propria coda temporanea.
- Connessioni limitate per utente; alla riconnessione il client rilegge i dati.

**Task**

- [ ] **US-30.1 Tempo reale nel gateway** (SAES-121, 5 h, `c'è già`, Sprint 2: Salvatore): realizzare il canale
  SSE nel gateway; collegare a ogni replica una coda temporanea propria; filtrare i messaggi per utente e
  limitare le connessioni; scrivere i test.
- [ ] **US-30.2 Avvisi dai servizi** (SAES-122, 2 h, `c'è già`, Sprint 1: Gabriele ✎): pubblicare
  dati.invalidati alla prenotazione, al rilascio e alle transizioni della prenotazione.
- [ ] **US-30.3 Uso nelle app** (SAES-123, 3 h, `c'è già`, Sprint 3: Gabriele e Ferdinando ✎): realizzare un
  client SSE comune con riconnessione; usarlo nell'App Clienti e nell'App Gestione.
- [ ] **US-30.4 Test** (SAES-124, 2 h, `c'è già`, Sprint 2: Salvatore): scrivere i test d'integrazione del
  canale con broker reale.

**Nota.** ✎ In Jira è Must, ma la traccia non lo chiede. Conviene tenerlo, perché molte pagine lo usano già.

Riferimenti: DC-41, QA-USA-01.

#### US-31: Allarmi e cruscotti della piattaforma

**Should** ✎ · SAES-137 · Piattaforma e rilascio continuo · 3 punti · si chiude il 07/01

Come team di gestione, voglio essere avvisato entro un minuto di guasti, errori e messaggi persi, così che possa
intervenire prima che i clienti se ne accorgano.

**Criteri di accettazione**

- Allarmi per nodo non pronto, dipendenza non disponibile, errori oltre 1%, messaggi in dead letter, accessi
  respinti.
- Cruscotto Grafana con richieste, latenza, errori e versioni per servizio.
- Log e tracce collegati dall'identificativo della traccia.

**Task**

- [ ] **US-31.1 Regole di allarme** (SAES-138, 2 h, `da fare`, Sprint 2: Pasquale ✎): scrivere le regole per
  nodo non pronto, dipendenza non disponibile, errori oltre l'1%, messaggi in dead letter e accessi respinti.
- [ ] **US-31.2 Cruscotti** (SAES-139, 3 h, `da fare`, Sprint 2: Pasquale ✎): realizzare i cruscotti Grafana di
  richieste, latenza, errori e versioni per servizio; collegare i log alle tracce tramite l'identificativo della
  traccia.
- [ ] **US-31.3 Prova degli allarmi** (SAES-140, 1 h, `da fare`, Sprint 2: Pasquale ✎): fermare un servizio in
  verifica; controllare la notifica e il ritorno alla normalità.

**Nota.** ✎ In Jira è Must, ma la traccia non lo chiede. Se manca tempo si riduce agli allarmi essenziali.

Riferimenti: DC-28, CRN-2, CRN-3, QA-DSP-01, QA-SIC-02.

#### US-32: Personalizzare pagina pubblica, locandine e biglietti

**Could** · SAES-182 · Catalogo ed eventi · 5 punti · si chiude il 12/01

Come organizzatore, voglio caricare logo, locandine e testi della mia pagina pubblica e del modello dei
biglietti, così che i clienti riconoscano il mio marchio.

**Criteri di accettazione**

- Le immagini vengono salvate nell'archivio S3 con controllo di formato e dimensione.
- La pagina pubblica dell'organizzatore elenca i suoi eventi.
- Il modello dei biglietti si applica ai biglietti emessi.
- ＋ Scelgo anche colori, testata e contatti, e vedo l'anteprima prima di salvare.
- ＋ QR, codice ed evento restano sempre leggibili sul biglietto.
- ＋ La pagina pubblica si apre dal dettaglio di un evento.

**Task**

- [ ] **US-32.2 Pagina dell'organizzatore e modello dei biglietti** (SAES-184, 3 h, `c'è già`, Sprint 2:
  Ferdinando): realizzare la pagina con gli eventi dell'organizzatore; realizzare il modello dei biglietti;
  aggiungere le rotte pubbliche degli organizzatori.
- [ ] **US-32.3 Pagine nelle app** (SAES-185, 4 h, `c'è già`, Sprint 3: Pasquale e Ferdinando ✎): realizzare
  nell'App Gestione le pagine di personalizzazione e della locandina; realizzare nell'App Clienti la pagina
  dell'organizzatore.
- [ ] **US-32.4 Test** (SAES-186, 2 h, `c'è già`, Sprint 2: Ferdinando): scrivere i test d'integrazione di
  locandine e pagina dell'organizzatore; scrivere il test dei permessi sui bucket.

**Nota.** US-32.1 è passato in US-13.

Riferimenti: UC-EVT-06, RF-ORG-07, DC-57.

#### US-33: Configurare la mappa dei posti

**Could** · SAES-151 · Catalogo ed eventi · 8 punti · si chiude il 12/01

Come organizzatore, voglio disegnare settori, file e posti numerati del luogo e associarli alle categorie, così
che i clienti scelgano il proprio posto.

**Criteri di accettazione**

- Editor della mappa con settori, file, posti e caratteristiche (accessibilità, visibilità ridotta).
- La configurazione genera i posti numerati e li manda in vendita.
- Una modifica che toccherebbe posti prenotati viene rifiutata.
- ＋ Salvo la mappa per il luogo e la riuso in altri eventi.
- ＋ La quantità di ogni categoria si calcola da sola. I posti senza categoria non sono in vendita.

**Task**

- [ ] **US-33.1 Pacchetto seat-map** (SAES-152, 5 h, `c'è già`, base: Ferdinando): definire il modello di
  settori, file, posti e caratteristiche; realizzare la validazione e gli stati dei posti; scrivere i test.
- [ ] **US-33.2 Mappa nella configurazione dell'evento** (SAES-153, 3 h, `c'è già`, Sprint 2: Ferdinando):
  validare la mappa nella configurazione; generare i posti da inviare alla vendita.
- [ ] **US-33.3 Editor della mappa** (SAES-154, 6 h, `c'è già`, Sprint 3: Ferdinando): realizzare l'editor di
  settori, file e posti con le loro caratteristiche; permettere di copiare una mappa esistente; mantenere la
  cronologia delle modifiche; scrivere i test.
- [ ] **US-33.4 Test** (SAES-155, 2 h, `in parte`, Sprint 3: Ferdinando): scrivere i test d'integrazione della
  mappa; scrivere le prove end-to-end dell'editor e dell'accessibilità. _Le prove nel browser sono da riscrivere
  (US-44.2)._
- [ ] ＋ **US-33.5 Mappa salvata nel luogo** (da stimare, `da fare`, Sprint 3: Ferdinando): salvare la mappa nel
  luogo invece che nell'evento, così si riusa senza copiarla.

**Nota.** Oggi la mappa è salvata dentro l'evento. Riusando un luogo si copia quella dell'ultimo evento fatto
lì.

Riferimenti: UC-EVT-05, RF-ORG-06, QA-DSP-02.

#### US-34: Selezionare i posti sulla mappa

**Could** · SAES-169 · Prenotazione e acquisto · 5 punti · si chiude il 12/01

Come cliente, voglio scegliere i posti sulla mappa e vedere quali sono già presi, così che possa sedermi dove
preferisco.

**Criteri di accettazione**

- La mappa mostra lo stato dei posti aggiornato in tempo reale.
- Se un posto scelto è stato preso, la risposta lo indica e gli altri restano selezionati.
- Massimo 4 posti per prenotazione.
- ＋ Per ogni posto vedo categoria e prezzo, e il totale si aggiorna mentre scelgo.

**Task**

- [ ] **US-34.1 Prenotazione per posti** (SAES-170, 4 h, `c'è già`, Sprint 1: Gabriele): realizzare la
  prenotazione per posti con controllo atomico di ciascun posto; generare i documenti dei posti nella vendita;
  estendere i contratti della prenotazione.
- [ ] **US-34.2 Selezione nell'App Clienti** (SAES-171, 4 h, `c'è già`, Sprint 3: Gabriele): realizzare la mappa
  con lo stato dei posti aggiornato in tempo reale; realizzare selezione e gestione del conflitto; scrivere i
  test.
- [ ] **US-34.3 Test** (SAES-172, 2 h, `in parte`, Sprint 3: Gabriele): scrivere la prova di concorrenza sui
  posti; scrivere le prove end-to-end della scelta dei posti. _C'è la prova di concorrenza; quelle nel browser
  sono da riscrivere (US-44.2)._

**Nota.** Va provato con due clienti veri sullo stesso posto.

Riferimenti: UC-ACQ-02, RF-CLI-08, QA-DSP-02.

#### US-35: Pagare con carta tramite Stripe

**Should** · SAES-187 · Prenotazione e acquisto · 5 punti · si chiude il 12/01

Come cliente, voglio pagare con carta o PayPal tramite Stripe in modalità di prova, così che l'acquisto funzioni
come con un fornitore reale.

**Criteri di accettazione**

- Il tentativo viene creato presso Stripe entro 8 secondi o fallisce con un messaggio.
- Il webhook firmato viene verificato (firma, istante, duplicati) e produce pagamento.esito.
- Chiavi live rifiutate: solo chiavi di test.
- ＋ Scelgo il metodo a ogni tentativo. Il pagamento simulato resta sempre disponibile.
- ＋ Se Stripe non risponde la prenotazione resta valida fino alla scadenza.

**Task**

- [ ] **US-35.1 Adattatore Stripe e webhook** (SAES-188, 5 h, `c'è già`, Sprint 2: Gabriele): realizzare
  l'adattatore Stripe con tempo massimo di 8 secondi; ricevere il webhook nel gateway; verificare firma, istante
  e duplicati e produrre pagamento.esito; rifiutare le chiavi live all'avvio.
- [ ] **US-35.2 Pagamento Stripe nell'App Clienti** (SAES-189, 3 h, `c'è già`, Sprint 2: Gabriele): realizzare
  nell'App Clienti il pannello di pagamento Stripe.
- [ ] **US-35.3 Segreto saes-esterni e prova** (SAES-190, 2 h, `in parte`, Sprint 2: Gabriele): salvare le
  chiavi di test nel Secret saes-esterni; scrivere il test di contratto. _Il test di contratto c'è; mancano i
  segreti sul cluster._
- [ ] ＋ **US-35.4 Far arrivare gli esiti di Stripe alle VM** (da stimare, `in parte`, Sprint 3: Gabriele):
  portare sul cluster il container `stripe`, che apre lui la connessione; controllare che le VM possano uscire
  su Internet. _Il container c'è in Docker Compose, non sul cluster._

**Nota.** Le VM si raggiungono solo dal campus o con la VPN, quindi Stripe non può chiamarle: per questo serve
US-35.4. Va provato un acquisto con le chiavi di prova vere.

Riferimenti: RF-CLI-06, QA-INT-01, QA-DSP-03, DC-38, DC-42.

#### US-36: Gestire esiti tardivi e pagamenti senza risposta

**Must** ✎ · SAES-199 · Prenotazione e acquisto · 3 punti · si chiude il 07/01

Come cliente, voglio che un pagamento arrivato dopo la scadenza non mi lasci senza ordine né senza soldi
tracciati, così che ogni caso sia registrato e verificabile.

**Criteri di accettazione**

- Un esito accettato oltre l'attesa annulla l'ordine e registra l'esito tardivo.
- I tentativi senza esito vengono riconciliati con il fornitore.
- Gli ordini rimasti in attesa vengono chiusi.

**Task**

- [ ] **US-36.1 Esiti tardivi in Order** (SAES-200, 3 h, `c'è già`, Sprint 2: Gabriele): annullare l'ordine
  registrando l'esito tardivo; chiudere periodicamente gli ordini rimasti in attesa.
- [ ] **US-36.2 Riconciliazione in Payment** (SAES-201, 2 h, `c'è già`, Sprint 2: Gabriele): controllare
  periodicamente presso il fornitore i tentativi aperti.
- [ ] **US-36.3 Test** (SAES-202, 1 h, `c'è già`, Sprint 2: Gabriele): scrivere i test d'integrazione dei casi
  tardivi.

**Nota.** ✎ In Jira è Should e finisce l'ultimo giorno. Senza questa storia però un ordine può restare in attesa
per sempre, e UC-ACQ-03 (6c) è Must: per questo è nello Sprint 2.

Riferimenti: UC-ACQ-03 eccezione 6c, QA-DSP-03.

#### US-37: Consultare ordini e biglietti dei propri eventi

**Must** · SAES-161 · Notifiche, reportistica e recensioni · 3 punti · si chiude il 07/01

Come organizzatore, voglio vedere ordini e biglietti di ciascun evento, aggiornati in tempo reale, così che
sappia chi ha acquistato e chi è entrato.

**Criteri di accettazione**

- Solo eventi del proprio organizzatore.
- Conteggi per categoria venduti/disponibili.
- Elenco aggiornato dal canale SSE.
- ＋ Vedo solo gli ordini Completati, con cliente, lordo, commissione e netto.
- ＋ Cerco un ordine per codice, nome o email.
- ＋ Filtro i biglietti per stato e per categoria.
- ＋ Di ogni biglietto vedo solo le ultime cifre del codice, mai il codice completo né il QR.

**Task**

- [ ] **US-37.1 Letture per l'organizzatore** (SAES-162, 3 h, `c'è già`, Sprint 1: Gabriele ✎): realizzare
  l'elenco degli ordini di un evento; controllare l'accesso agli aggiornamenti degli ordini; realizzare l'elenco
  dei biglietti dell'evento e i conteggi per categoria.
- [ ] **US-37.2 Pagine nell'App Gestione** (SAES-163, 3 h, `c'è già`, Sprint 2: Ferdinando ✎): realizzare le
  pagine degli ordini e dei biglietti dell'evento; aggiornarle dal canale SSE.
- [ ] **US-37.3 Test** (SAES-164, 1 h, `c'è già`, Sprint 1: Gabriele ✎): scrivere i test d'integrazione di
  ordini e biglietti dell'evento.

Riferimenti: UC-REP-01, RF-ORG-03.

#### US-38: Consultare il cruscotto vendite

**Should** · SAES-165 · Notifiche, reportistica e recensioni · 5 punti · si chiude il 12/01

Come organizzatore, voglio vedere vendite, incassi netti e presenze per evento, così che valuti l'andamento dei
miei eventi.

**Criteri di accettazione**

- I dati arrivano dai messaggi (ordine.completato, ingresso.registrato, evento.*, organizzatore.*).
- Un ritardo di pochi secondi è accettabile.
- Solo i dati del proprio organizzatore.
- ＋ Vedo anche vendite lorde e commissioni. Filtro per evento e per periodo di acquisto.
- ＋ I numeri coincidono con gli ordini di US-37.
- ＋ Senza vendite vedo gli zeri e un messaggio, non un errore.

**Task**

- [ ] **US-38.1 Servizio analytics** (SAES-166, 5 h, `c'è già`, Sprint 3: Ferdinando): realizzare il servizio
  analytics; consumare ordine.completato, ingresso.registrato, evento.* e organizzatore.*; calcolare gli
  aggregati per evento e categoria.
- [ ] **US-38.2 Cruscotto nell'App Gestione** (SAES-167, 3 h, `c'è già`, Sprint 3: Ferdinando): realizzare la
  pagina con totali, venduti per categoria e ingressi.
- [ ] **US-38.3 Test** (SAES-168, 2 h, `in parte`, Sprint 3: Ferdinando): scrivere i test d'integrazione delle
  statistiche e della coda; scrivere la prova end-to-end del cruscotto. _La prova nel browser è da riscrivere
  (US-44.2)._

**Nota.** ✎ I filtri, il lordo e le commissioni li chiede la traccia (p. 6). Va provato con l'accesso vero di un
gestore.

Riferimenti: UC-REP-02, RF-ORG-05, DC-13.

#### US-39: Accedere con Google

**Could** · SAES-173 · Accesso e identità · 3 punti · si chiude il 12/01

Come cliente, voglio accedere con il mio account Google, così che non debba ricordare un'altra password.

**Criteri di accettazione**

- Al primo accesso con Google viene chiesto di completare il profilo.
- Google non si collega da solo a un account esistente con la stessa email: serve il collegamento esplicito.
- Funziona da tutti i nomi della piattaforma (PUBLIC_ORIGINS).
- ＋ Se Google non risponde posso entrare con email e password.
- ＋ Gestori, addetti e amministratori non possono usarlo.

**Task**

- [ ] **US-39.1 Google in Identity e più origini** (SAES-174, 3 h, `in parte`, Sprint 3: Pasquale): configurare
  il fornitore Google in identity; leggere le origini fidate da PUBLIC_ORIGINS in identity e nel gateway;
  escludere il collegamento automatico per email. _Oggi il sito accetta un solo indirizzo: manca
  `PUBLIC_ORIGINS`._
- [ ] **US-39.2 Pagine dell'App Clienti** (SAES-175, 3 h, `c'è già`, Sprint 3: Pasquale): realizzare le pagine
  di completamento del profilo e di collegamento esplicito; gestire l'annullamento; scrivere i test.
- [ ] **US-39.3 Credenziali Google** (SAES-176, 1 h, `da fare`, Sprint 3: Pasquale): registrare il client OAuth
  con gli indirizzi della piattaforma; salvare le credenziali nel Secret saes-esterni.

**Nota.** Oltre a HTTPS serve un nome di dominio che Google accetti: gli indirizzi IP sono rifiutati.

Riferimenti: UC-ACC-03, RF-CLI-10, DC-59.

#### US-40: Valutare e recensire un evento

**Could** · SAES-191 · Notifiche, reportistica e recensioni · 5 punti · si chiude il 12/01

Come cliente che ha partecipato, voglio lasciare una valutazione e una recensione dopo l'evento, così che altri
clienti sappiano com'è andata.

**Criteri di accettazione**

- Può recensire solo chi ha un ingresso registrato, dopo la fine dell'evento, una volta.
- Il dettaglio dell'evento mostra media e recensioni.
- Review riceve date e ingressi dai messaggi.
- ＋ Do un voto da 1 a 5. Il commento è facoltativo.
- ＋ Vale una sola recensione anche se la invio due volte nello stesso istante.
- ＋ Se non posso recensire, leggo il motivo.

**Task**

- [ ] **US-40.1 Servizio reviews** (SAES-192, 4 h, `c'è già`, Sprint 3: Pasquale): realizzare il servizio
  reviews; mantenere le copie di date e ingressi da evento.* e ingresso.registrato; applicare le regole di
  ammissibilità e calcolare la media per evento.
- [ ] **US-40.2 Recensioni nel gateway e nell'App Clienti** (SAES-193, 3 h, `c'è già`, Sprint 3: Pasquale):
  aggiungere le rotte al gateway; mostrare media e recensioni nella scheda dell'evento; realizzare il modulo di
  recensione e i test.
- [ ] **US-40.3 Test** (SAES-194, 2 h, `c'è già`, Sprint 3: Pasquale): scrivere i test d'integrazione di
  recensioni, messaggi e coda.

Riferimenti: UC-CAT-02, RF-CLI-09, DC-11.

#### US-41: Cruscotto della piattaforma, vendite lorde e commissioni

**Should** · SAES-195 · Notifiche, reportistica e recensioni · 5 punti · si chiude il 12/01

Come amministratore, voglio vedere vendite lorde, commissioni ed eventi per tutta la piattaforma, così che
controlli i ricavi della piattaforma.

**Criteri di accettazione**

- Totali per periodo, organizzatore ed evento.
- Commissioni calcolate con l'aliquota di ogni ordine.
- Solo l'amministratore accede.
- ＋ Vedo quanti eventi, biglietti venduti e ingressi ci sono, in totale e per organizzatore.
- ＋ Filtro per organizzatore, stato dell'evento e periodo di svolgimento.
- ＋ Contano solo gli ordini Completati. Non contano le bozze e le semplici verifiche al varco.

**Task**

- [ ] **US-41.1 Report della piattaforma** (SAES-196, 4 h, `c'è già`, Sprint 3: Ferdinando ✎): calcolare i
  totali per periodo, organizzatore ed evento; calcolare le commissioni con l'aliquota di ciascun ordine;
  controllare il ruolo di amministratore.
- [ ] **US-41.2 Pagina dei report** (SAES-197, 3 h, `c'è già`, Sprint 3: Ferdinando ✎): realizzare la pagina con
  filtri per periodo, organizzatore ed evento.
- [ ] **US-41.3 Test** (SAES-198, 1 h, `c'è già`, Sprint 3: Ferdinando ✎): scrivere i test d'integrazione dei
  report.
- [ ] ＋ **US-41.4 Conteggi di eventi, biglietti e ingressi** (da stimare, `c'è già`, Sprint 3: Ferdinando):
  calcolarli in totale e per organizzatore; aggiungere i filtri per stato e periodo di svolgimento; mostrarli
  nella pagina.

**Nota.** ✎ I conteggi li chiede la traccia (p. 7). Va provato con l'accesso vero dell'amministratore.

Riferimenti: UC-REP-03, UC-REP-04, RF-ADM-04, RF-ADM-05.

#### US-42: Avvisare i clienti delle modifiche agli eventi

**Should** · SAES-203 · Notifiche, reportistica e recensioni · 5 punti · si chiude il 12/01

Come cliente con biglietti, voglio ricevere un'email se cambiano data, ora o luogo dell'evento, così che possa
organizzarmi.

**Criteri di accettazione**

- Notification legge i titolari da Reservation e i contatti da Identity con il token di servizio.
- Gli invii falliti vengono ritentati e poi vanno in dead letter.
- Event riceve l'esito con avvisi.esito e l'organizzatore lo vede nella scheda dell'evento.
- ＋ La ricevo anche se ho solo una prenotazione attiva o un pagamento in corso.
- ＋ L'email dice che cosa è cambiato e i nuovi valori.
- ＋ La modifica resta salvata anche se l'invio fallisce.

**Task**

- [ ] **US-42.1 Avvisi in Notification** (SAES-204, 3 h, `c'è già`, Sprint 3: Ferdinando ✎): consumare
  evento.modificato; realizzare il modello dell'email di variazione; recuperare titolari e contatti e inviare
  con ritentativi.
- [ ] **US-42.2 Titolari e contatti** (SAES-205, 2 h, `c'è già`, Sprint 1: Pasquale e Gabriele ✎): realizzare in
  reservations l'operazione interna dei titolari; realizzare in identity l'operazione interna dei contatti;
  proteggerle con il token di servizio.
- [ ] **US-42.3 Esito degli avvisi in Events** (SAES-206, 2 h, `c'è già`, Sprint 3: Ferdinando ✎): definire il
  messaggio avvisi.esito; consumarlo in events; mostrare l'esito nella scheda dell'evento.
- [ ] **US-42.4 Test** (SAES-207, 2 h, `c'è già`, Sprint 3: Ferdinando ✎): scrivere i test d'integrazione di
  avvisi e titolari.

**Nota.** La traccia non lo chiede: è un'estensione del gruppo, già scritta nel Requirements Document.

Riferimenti: UC-EVT-02, DC-3, DC-40.

#### US-43: Prove di carico e di guasto

**Must** · SAES-177 · Piattaforma e rilascio continuo · 5 punti · si chiude il 12/01

Come team, voglio misurare le soglie degli scenari di prestazione e disponibilità, così che possa dimostrare che
l'architettura le rispetta.

**Criteri di accettazione**

- Picco di prenotazioni (QA-PRF-01) con p95 entro 2 s e errori sotto l'1%.
- Throughput con 2 e 4 istanze (QA-PRF-02); varchi entro 1 s p95 durante il picco (QA-PRF-03).
- Guasto di una VM durante il carico senza perdita di dati confermati (QA-DSP-01).
- Risultati nel Software Development Report.
- ＋ Durante la prova non si vende nemmeno un biglietto in più della quantità.
- ＋ Se si ferma una copia di un servizio, le altre rispondono e quella ferma riparte da sola.
- ＋ Se il servizio di pagamento o quello delle email non risponde, nessun ordine pagato si perde.

**Task**

- [ ] **US-43.1 Script di carico** (SAES-178, 4 h, `da fare`, Sprint 2: Salvatore, poi Sprint 3: Salvatore):
  scrivere gli script k6 per catalogo, prenotazione e varchi con i profili degli scenari.
- [ ] **US-43.2 Esecuzione e misure** (SAES-179, 4 h, `da fare`, Sprint 3: Salvatore): eseguire i profili contro
  i punti di ingresso; raccogliere p95, errori e throughput con 2 e 4 istanze.
- [ ] **US-43.3 Prove di guasto sotto carico** (SAES-180, 3 h, `da fare`, Sprint 3: Salvatore): fermare k3s su
  una VM durante il carico; osservare riserva, registro delle immagini e ripristino.
- [ ] **US-43.4 Taratura di repliche e risorse** (SAES-181, 2 h, `da fare`, Sprint 3: Salvatore ✎): aggiornare
  scala e risorse nei valori del chart; ripetere la misura.

**Nota.** Il terzo criterio promette che si può spegnere una VM. Con due sole VM non è sempre vero (sezione 6).

Riferimenti: QA-PRF-01..03, QA-DSP-01, QA-DSP-03, DC-24.

#### US-44: Collaudo finale

**Must** · SAES-208 · Piattaforma e rilascio continuo · 3 punti · si chiude il 12/01

Come team, voglio provare tutto il sistema in produzione prima della consegna, così che la dimostrazione non
riservi sorprese.

**Criteri di accettazione**

- Le prove end-to-end passano su produzione.
- Le app funzionano installate su telefono.
- ＋ Ogni storia Must ha almeno un test che la prova.
- ＋ Dal telefono cerco, prenoto, pago e mostro il QR senza dover ingrandire la pagina.

**Task**

- [ ] **US-44.2 Prove end-to-end** (SAES-210, 4 h, `da fare`, Sprint 2: Salvatore, poi Sprint 3: Gabriele e
  Pasquale ✎): completare le prove end-to-end di prenotazione, biglietti, pagamenti, identità, tempo reale,
  pubblicazione, configurazione, locandine, documentazione e sovraccarico; eseguirle su produzione.
- [ ] **US-44.3 Collaudo su telefono** (SAES-211, 2 h, `da fare`, Sprint 3: Pasquale ✎): installare App Clienti
  e App Ingressi con il certificato radice; percorrere acquisto e registrazione di un ingresso.
- [ ] ＋ **US-44.4 Raccolta Postman del percorso d'acquisto** (da stimare, `da fare`, Sprint 2: Gabriele):
  preparare le richieste come nei laboratori, con l'indirizzo del sito in una variabile.

**Nota.** In Jira questa storia comprendeva anche HTTPS, che è diventato US-45 e viene prima. Le prove nel
browser della brutta non partono nemmeno: cercano il vecchio servizio `catalog`, il vecchio `booking` e
PostgreSQL, che non ci sono più. Si riscrivono puntando all'indirizzo di un sito acceso, e 4 ore non bastano.

Riferimenti: DC-37, CRN-9.

#### US-45: Usare una connessione cifrata

**Must** · ＋ nuova, da creare in Jira · Piattaforma e rilascio continuo · si chiude il 07/01

Come utente, voglio usare la piattaforma in HTTPS da tutti i nomi, così che le mie credenziali viaggino cifrate.

**Criteri di accettazione**

- Certificato saes-tls emesso dall'autorità interna per i quattro nomi.
- ＋ Tutto il sito risponde in HTTPS. Chi arriva in HTTP viene portato su HTTPS.
- ＋ Il cookie che mi tiene collegato viaggia solo su HTTPS.
- ＋ I telefoni e i PC della dimostrazione riconoscono il certificato, senza avvisi di sicurezza.

**Task**

- [ ] ⇄ **US-45.1 HTTPS in produzione e verifica** (SAES-209, era US-44.1, 2 h, `da fare`, Sprint 1: Pasquale
  ✎): emettere il certificato saes-tls dall'autorità interna per i quattro nomi; applicarlo ai punti di ingresso
  di verifica e produzione; distribuire il certificato radice al team.
- [ ] ＋ **US-45.2 Passaggio da HTTP a HTTPS e cookie sicuro** (da stimare, `in parte`, Sprint 2: Pasquale):
  portare su HTTPS chi arriva in HTTP; segnare il cookie come sicuro; provarlo da un telefono. _Il cookie sicuro
  è già previsto dal codice, il passaggio a HTTPS no._

**Nota.** ⇄ In Jira HTTPS è previsto il 14 e 15 gennaio, dentro US-44. Serve prima: senza non funzionano la
fotocamera del varco, l'installazione sul telefono e l'accesso con Google. Oggi il gateway della brutta parla
solo HTTP.

Riferimenti: DC-37, CRN-9.

## 8. Le consegne

#### TK-01: Architecture Document

**Must** · SAES-59 · entro il 02/01, rilettura il 12/01

**Esito atteso**

- Sorgenti caricati su Overleaf.
- Responsabili delle aree compilati (Tabella 4.7).
- ＋ I diagrammi corrispondono al sistema che gira davvero.
- ＋ Spiega il perché delle scelte, compresa la disposizione sulle due VM.

**Task**

- [ ] **TK-01.1 Caricare la versione 4** (SAES-60, 1 h, `da fare`, Sprint 1: Salvatore): caricare i sorgenti su
  Overleaf; compilare e controllare rimandi e figure.
- [ ] **TK-01.2 Revisione incrociata dei capitoli** (SAES-61, 2 h, `da fare`, Sprint 1: Gabriele): ogni
  componente del team rilegge le sezioni della propria area; le osservazioni vengono lasciate come commenti su
  Overleaf.
- [ ] ＋ **TK-01.3 Rilettura a sistema finito** (da stimare, `da fare`, Sprint 3: Salvatore): controllare che
  diagrammi, scelte e numeri corrispondano al sistema che consegniamo.

**Nota.** La bozza nella brutta (`docs/ARCHITECTURE-DOCUMENT.md`) e la versione 4 su Overleaf vanno confrontate:
ne deve restare una sola.

#### TK-02: Software Development Report

**Must** · SAES-212 · un pezzo alla fine di ogni sprint, chiuso il 12/01

**Esito atteso**

- Processo (Scrum con Jira, sprint, velocità), pipeline, strategia dei rami, misure delle prove.
- ＋ Contiene la tabella dei casi di test, le foto della lavagna a fine sprint e le fonti del codice
  (`docs/FONTI.md`).

**Task**

- [ ] **TK-02.1 Processo e sprint** (SAES-213, 3 h, `da fare`, Sprint 1: Salvatore, poi Sprint 2: Salvatore, poi
  Sprint 3: Salvatore): raccogliere da Jira burndown e velocità di ogni sprint; descrivere organizzazione del
  team e cerimonie.
- [ ] **TK-02.2 Pipeline e rilascio** (SAES-214, 3 h, `da fare`, Sprint 3: Salvatore): descrivere fasi della
  pipeline, strategia dei rami, costruzione selettiva e canary; riportare esempi di esecuzioni.
- [ ] **TK-02.3 Prove e misure** (SAES-215, 2 h, `da fare`, Sprint 3: Gabriele): preparare tabelle e grafici
  delle misure.
- [ ] **TK-02.4 Contributi per area** (SAES-216, 2 h, `da fare`, Sprint 3: Ferdinando): scrivere una sezione per
  componente con le story realizzate.
- [ ] ＋ **TK-02.5 Casi di test, lavagna e fonti** (da stimare, `da fare`, Sprint 3: Pasquale): preparare la
  tabella dei casi di test; raccogliere una foto della lavagna a fine sprint; dichiarare il progetto di partenza
  e che cosa abbiamo cambiato.

**Nota.** ✎ In Jira tutto il report è previsto per il 15 gennaio, cioè due giorni dopo la consegna.

#### TK-03: Consegna

**Must** · SAES-217 · **13/01** ✎

**Esito atteso**

- Copia completa su GitLab.
- PDF di RD, AD e Report.
- Ultimo rilascio in produzione verde.
- ＋ I docenti aprono il sito dal campus o con la VPN.

**Task**

- [ ] **TK-03.1 Copia su GitLab** (SAES-218, 1 h, `da fare`, Sprint 3: Salvatore): aggiungere il remoto GitLab;
  inviare master e i tag; verificare l'accesso dei docenti.
- [ ] **TK-03.2 Controllo finale della storia di git e di Jira** (SAES-219, 1 h, `da fare`, Sprint 3: Pasquale):
  controllare che ogni story chiusa abbia i commit collegati; chiudere o riportare le attività residue.

**Nota.** ✎ In Jira il titolo è «Consegna del 15 gennaio». Con l'appello del 18 è tardi (sezione 4).

#### TK-04: Requirements Document con gli attributi di qualità

**Must** · ＋ nuova, da creare in Jira · entro il 02/01

**Esito atteso**

- ＋ Ogni scenario di qualità ha le sei parti viste a lezione, compresa la misura da rispettare.
- ＋ Ognuno dei quattro driver della traccia (p. 8) ha almeno uno scenario.
- ＋ Ci sono i numeri che servono alle altre carte: utenti al picco, tempi di risposta, ritardo massimo dei
  cruscotti.

**Task**

- [ ] ＋ **TK-04.1 Portare gli scenari nel documento** (da stimare, `da fare`, Sprint 1: Pasquale): farsi dare
  gli undici scenari che Jira cita (da QA-DEP-01 a QA-USA-01) e metterli nel Requirements Document, dove li
  vuole la traccia (p. 13).
- [ ] ＋ **TK-04.2 Fissare i numeri che mancano** (da stimare, `da fare`, Sprint 1: Pasquale): usare quelli già
  scritti in Jira (2 secondi per prenotare, 1 secondo al varco) e aggiungere il ritardo massimo dei cruscotti.

**Nota.** Nel nostro Requirements Document il capitolo sulla qualità non c'è.

#### TK-05: Presentazione ed email di consegna

**Must** · ＋ nuova, da creare in Jira · email il 13/01, slide pronte il 12/01

**Esito atteso**

- ＋ Le slide durano circa 20 minuti: requisiti, architettura, scelte, processo e dimostrazione.
- ＋ L'email contiene numero del gruppo, link a Google Drive con i tre documenti, link al codice e link al
  sistema.
- ＋ Ognuno sa spiegare le carte di cui è responsabile.
- ＋ L'email parte almeno tre giorni lavorativi prima dello scritto.

**Task**

- [ ] ＋ **TK-05.1 Slide e prova della dimostrazione** (da stimare, `da fare`, Sprint 3: Gabriele): preparare le
  slide; provare la dimostrazione dall'inizio alla fine almeno una volta.
- [ ] ＋ **TK-05.2 Email ai docenti** (da stimare, `da fare`, Sprint 3: Salvatore): raccogliere i link,
  controllare che si aprano e inviare.

## 9. Dove sono finite le nostre storie

Ogni criterio delle vecchie carte ha un posto qui dentro. L'unica carta lasciata fuori è ST-07, cioè preparare le VM con
uno script: per la traccia è facoltativa, e US-01.1 mette già nella repo la configurazione del cluster.

| Vecchia sigla | Titolo | Dove si trova ora |
|---|---|---|
| US-01 | Registrarsi come cliente | US-07 |
| US-02 | Accedere con il proprio ruolo | US-08, US-11 |
| US-03 | Accedere con Google | US-39 |
| US-04 | Cercare gli eventi | US-17 |
| US-05 | Vedere il dettaglio di un evento | US-17 |
| US-06 | Recensire un evento | US-40 |
| US-07 | Prenotare i biglietti | US-18 |
| US-08 | Rimettere in vendita i biglietti non pagati | US-19, US-22 |
| US-09 | Comprare con il pagamento simulato | US-22, US-23, US-36 |
| US-10 | Pagare con un servizio esterno di prova | US-35 |
| US-11 | Ricevere la conferma via email | US-03, US-28 |
| US-12 | Vedere e stampare i biglietti | US-24 |
| US-13 | Scegliere i posti sulla mappa | US-34 |
| US-14 | Creare un evento | US-09, US-13 |
| US-15 | Configurare le categorie di biglietto | US-14, US-26 |
| US-16 | Pubblicare un evento | US-14, US-16, US-27 |
| US-17 | Modificare un evento | US-25, US-26 |
| US-18 | Sapere se l'evento cambia | US-42 |
| US-19 | Configurare la mappa dei posti | US-33 |
| US-20 | Personalizzare la pagina pubblica | US-32 |
| US-21 | Personalizzare i biglietti | US-32 |
| US-22 | Gestire gli account dello staff | US-12, US-27 |
| US-23 | Assegnare lo staff agli eventi | US-27 |
| US-24 | Vedere gli eventi assegnati | US-29 |
| US-25 | Verificare un biglietto | US-29, US-43 |
| US-26 | Registrare un ingresso | US-29 |
| US-27 | Consultare ordini e biglietti emessi | US-37 |
| US-28 | Vedere il cruscotto delle vendite | US-38 |
| US-29 | Vedere il cruscotto della piattaforma | US-41 |
| US-30 | Seguire vendite e commissioni | US-41 |
| US-31 | Registrare un organizzatore | US-11 |
| US-32 | Gestire le categorie di evento | US-09 |
| US-33 | Impostare la commissione | US-10 |
| US-34 | Cercare tra gli eventi di tutti | US-21 |
| US-35 | Usare il servizio dal telefono | US-05, US-44 |
| US-36 | Lavorare al varco dal telefono | US-29 |
| US-37 | Tenere separati i dati degli organizzatori | US-01, regole comuni |
| US-38 | Comprare anche all'apertura delle vendite | US-43 |
| US-39 | Continuare a comprare durante un guasto | US-20, US-43 |
| US-40 | Usare una connessione cifrata | US-45 |
| ST-01 | Repo ufficiale e rami | TK-03, US-01, regole comuni |
| ST-02 | Un'immagine Docker per servizio | US-01 |
| ST-03 | Test automatici | US-44, regole comuni |
| ST-04 | Controllo automatico a ogni push | US-01 |
| ST-05 | Il sistema su Kubernetes | US-01, US-43 |
| ST-06 | Deploy automatico sulle VM | TK-03, US-01 |
| ST-07 | Preparare le VM con un comando | lasciata fuori |
| DOC-01 | Requirements Document con gli attributi di qualità | TK-04 |
| DOC-02 | Architecture Document | TK-01 |
| DOC-03 | Software Development Report | TK-02, US-43 |
| DOC-04 | Presentazione e consegna | TK-05 |

Sei storie c'erano solo in Jira: US-02, US-04, US-06, US-15, US-30 e US-31. Descrivono la base tecnica, gli
aggiornamenti in tempo reale e il controllo del sistema.

## 10. Come portare i file dalla brutta

### File che entrano a pezzi

Quasi tutti i file si copiano interi. Questi 45 no: nella brutta usano già qualcosa che, in quel momento, nella repo
ufficiale non c'è ancora. Quindi la prima volta si porta il file senza la parte indicata, e la parte si aggiunge nello
sprint scritto tra parentesi.

| File | Entra | Lascia fuori |
|---|---|---|
| `apps/bff/src/app.module.ts` | base, turno 3, Ferdinando | `access.ts`, `bus.ts`, `controller.ts`, `hub.ts`, `quota.ts` (Sprint 2); `auth.module.ts`, `auth.service.ts`, `identity.ts` (base, turno 4) |
| `apps/bff/src/gestione.module.ts` | base, turno 3, Ferdinando | `covers.controller.ts`, `events.controller.ts` (Sprint 1); `identity.controller.ts` (Sprint 2) |
| `apps/bff/src/ingressi.module.ts` | base, turno 3, Ferdinando | `check-in.controller.ts` (Sprint 2) |
| `apps/bff/src/pubblico.module.ts` | base, turno 3, Ferdinando | `orders.controller.ts`, `payment-webhooks.controller.ts`, `public.controller.ts`, `search.controller.ts` (Sprint 2); `reviews.controller.ts` (Sprint 3) |
| `apps/bff/tests/auth.integration.mjs` | base, turno 4, Pasquale | `quota.ts` (Sprint 2) |
| `apps/bff/tests/routes.test.mjs` | Sprint 1, Ferdinando | `identity.routes.ts` (Sprint 2); `orders.routes.ts` (Sprint 3) |
| `apps/organizer/src/admin-events.tsx` | Sprint 2, Ferdinando | `admin-reports.tsx` (Sprint 3) |
| `apps/organizer/src/admin.tsx` | Sprint 2, Ferdinando | `admin-reports.tsx` (Sprint 3) |
| `apps/organizer/src/app.tsx` | base, turno 5, Ferdinando | `admin.tsx` (Sprint 2) |
| `apps/organizer/src/event-configuration.tsx` | Sprint 1, Ferdinando | `sale-change.tsx` (Sprint 2); `seat-grid.tsx`, `theater.ts`, `venue-copy.ts` (Sprint 3) |
| `apps/organizer/src/event-form.tsx` | Sprint 1, Ferdinando | `sale-change.tsx` (Sprint 2) |
| `apps/organizer/src/event-publication.tsx` | Sprint 1, Ferdinando | la chiamata a `/organizations/{id}/events/{eventId}/availability` (Sprint 2) |
| `apps/organizer/src/event-queries.ts` | Sprint 1, Ferdinando | la chiamata a `/organizations/{organizerId}/events/{eventId}/staff` (Sprint 3) |
| `apps/organizer/src/events.tsx` | Sprint 1, Ferdinando | `sale-change.tsx` (Sprint 2); `event-staff.tsx` (Sprint 3) |
| `apps/organizer/src/organizations.tsx` | base, turno 5, Ferdinando | `events.tsx`, la chiamata a `/organizations/{id}`, la chiamata a `/organizations` (Sprint 1); `organizer-orders.tsx`, `team.tsx` (Sprint 2); `organizer-page.tsx`, `sales-statistics.tsx`, `staff-area.tsx` (Sprint 3) |
| `apps/organizer/src/organizer-orders.tsx` | Sprint 2, Ferdinando | `use-live-updates.ts` (Sprint 3) |
| `apps/storefront/app/booking/order-details.tsx` | Sprint 2, Gabriele | `use-live-updates.ts`, la chiamata a `/orders/${id}/updates` (Sprint 3) |
| `apps/storefront/app/booking/seat-picker.tsx` | Sprint 2, Gabriele | `sale-seats.tsx`, `seat-conflict.ts` (Sprint 3) |
| `apps/storefront/app/booking/ticket-print.tsx` | Sprint 2, Gabriele | la chiamata a `/organizer-images/${template.data.logoId}`, la chiamata a `/organizers/{id}/ticket-template` (Sprint 3) |
| `apps/storefront/app/catalog-api.ts` | Sprint 2, Gabriele | la chiamata a `/organizers/{id}/page` (Sprint 3) |
| `apps/storefront/app/events/[id]/page.tsx` | Sprint 2, Gabriele | `event-reviews.tsx` (Sprint 3) |
| `apps/storefront/app/layout.tsx` | base, turno 3, Gabriele | `register-service-worker.tsx` (Sprint 1) |
| `apps/storefront/app/page.tsx` | base, turno 3, Gabriele | `catalog.css`, `event-list.tsx`, `featured-events.tsx`, `search-api.ts`, `search-box.tsx` (Sprint 2) |
| `apps/storefront/app/sale-panel.tsx` | Sprint 2, Gabriele | `use-live-updates.ts`, la chiamata a `/sales/${id}/updates` (Sprint 3) |
| `apps/storefront/app/site-header.tsx` | base, turno 3, Gabriele | `account.tsx` (base, turno 4) |
| `packages/service-runtime/src/bootstrap.ts` | base, turno 1, Salvatore | `http-admission.ts` (base, turno 2) |
| `packages/service-runtime/src/index.ts` | base, turno 1, Salvatore | `circuit-breaker.ts` (base, turno 2); `client-credentials.ts`, `identity.ts` (base, turno 3) |
| `services/events/src/app.module.ts` | Sprint 1, Ferdinando | `images.ts`, `organizer-page.controller.ts`, `pages.ts`, `platform-events.controller.ts`, `platform-events.ts`, `stale-changes.ts` (Sprint 2); `alert-outcomes.ts` (Sprint 3) |
| `services/events/src/events/draft.service.ts` | Sprint 1, Ferdinando | `change.ts` (Sprint 2) |
| `services/events/src/messages.ts` | Sprint 1, Ferdinando | `alert-outcomes.ts` (Sprint 3) |
| `services/events/src/seed.ts` | Sprint 1, Ferdinando | `import-catalog.ts` (mai) |
| `services/identity/src/app.module.ts` | base, turno 3, Pasquale | `contacts.controller.ts`, `staff.controller.ts`, `staff.service.ts` (Sprint 1) |
| `services/orders/src/app.module.ts` | Sprint 1, Gabriele | `stale-orders.ts` (Sprint 2) |
| `services/payments/src/app.module.ts` | Sprint 1, Gabriele | `controller.ts`, `process.ts`, `receive.ts`, `stripe.ts` (Sprint 2) |
| `services/payments/src/worker-providers.ts` | Sprint 1, Gabriele | `process.ts`, `reconciler.ts` (Sprint 2) |
| `services/reservations/src/app.module.ts` | base, turno 4, Gabriele | `holders.controller.ts`, `lifecycle.ts`, `payment.controller.ts`, `reservation.controller.ts`, `reserve.ts`, `timer.ts` (Sprint 1) |
| `services/reservations/src/sales/change.ts` | base, turno 4, Gabriele | `release.ts` (Sprint 1) |
| `services/reservations/src/sales/sale-reader.ts` | base, turno 4, Gabriele | `state.ts` (Sprint 1) |
| `services/tickets/src/access.ts` | Sprint 1, Gabriele | `check-in.ts` (Sprint 2) |
| `services/tickets/src/app.module.ts` | Sprint 1, Gabriele | `assigned-events.ts`, `assignments.ts`, `check-in.controller.ts`, `check-in.ts`, `event-staff.controller.ts`, `projections.ts` (Sprint 2) |
| `services/tickets/src/messages.ts` | Sprint 1, Gabriele | `projections.ts` (Sprint 2) |
| `tests/events/setup.integration.mjs` | Sprint 1, Ferdinando | `import-catalog.ts` (mai) |
| `tests/helpers/orders-service.mjs` | Sprint 1, Gabriele | `stale-orders.ts` (Sprint 2) |
| `tests/helpers/reservations-service.mjs` | base, turno 4, Gabriele | `timer.ts` (Sprint 1) |
| `tests/helpers/tickets-world.mjs` | Sprint 1, Gabriele | `assigned-events.ts`, `assignments.ts`, `check-in.ts`, `projections.ts` (Sprint 2) |

Altri tre casi non si vedono dai collegamenti tra file:

- `eventStates`, l'elenco degli stati dell'evento, sta in `staff-area.tsx`, cioè nell'App Ingressi, ma lo usano anche le
  pagine dell'App Gestione. In US-13.2 va spostato in un file suo, `event-states.ts`.
- In Payment la parte che ascolta `ordine.annullato` si scrive dopo Order (US-22.1). In Order la parte che ascolta
  `biglietti.emessi` si scrive dopo Ticket (US-24.1).
- I file `collections.ts`, `mongo-schema.ts` e `openapi.json` di ogni servizio crescono con i task: si porta solo la parte
  che serve al task.

### File da non portare

- **PostgreSQL:** `scripts/postgres-port*`, `infra/compose/postgres-init.sh`, la libreria `pg`, il contenitore `postgres` e
  le variabili `*_DB_PASSWORD` e `*_DATABASE_URL`.
- **I programmi che travasavano i vecchi dati:** `services/*/src/import-*.ts`, `scripts/*-backfill.mjs`,
  `tests/*/backfill.integration.mjs`.
- **Le prove nel browser di oggi**, `tests/e2e/`: usano servizi che non ci sono più, quindi si riscrivono (US-44.2).
- **Avanzi:** `scripts/smoke.mjs` e i file `.tmp-*`.
