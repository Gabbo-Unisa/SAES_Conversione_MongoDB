# Mettere il sito su un server

Questa guida avvia **tutto SAES-OPS su una sola macchina** con Docker Compose. Il risultato è un sito
raggiungibile dal browser, dove più persone possono entrare insieme: clienti, organizzatori e staff.

- Serve solo Docker. Node.js e pnpm non servono: il codice si compila dentro le immagini Docker.
- È il deploy "semplice" per provare il sistema. Il deploy definitivo sulle 2 VM con Kubernetes e
  Jenkins arriva più avanti (lavoro in parallelo del piano).

## Cosa parte

Un solo comando avvia 23 container. `secrets`, `stripe-secret` e `setup` fanno il loro lavoro e si
fermano; `stripe` resta acceso solo se hai configurato Stripe (vedi la sezione 6). Solo il **gateway** ha una porta aperta verso l'esterno
(la 8080): tutti gli altri si parlano in una rete privata di Docker.

| Container | Cosa fa |
|---|---|
| `secrets` | La prima volta genera password e chiavi casuali; poi si ferma |
| `postgres` | I vecchi database, che il setup legge per trasferirli in MongoDB. Nessun servizio lo usa; si toglie nel passo 5 |
| `rabbitmq` | Messaggi asincroni tra i servizi |
| `mongo1`, `mongo2`, `mongo3` | MongoDB: tre copie in replica set, un database per ogni servizio |
| `s3` | Archivio delle locandine degli eventi (SeaweedFS) |
| `mailpit` | Cattura le email di prova (casella sotto `/mail`) |
| `stripe-secret` | Chiede a Stripe il segreto dei webhook, se Stripe è configurato; poi si ferma |
| `setup` | Prepara MongoDB, trasferisce i dati dei vecchi database la prima volta, crea le categorie di evento iniziali, il primo amministratore e gli account di prova; poi si ferma |
| `identity` | Account, accesso, registrazione e accesso con Google (Better Auth), token per i servizi |
| `events` | Eventi, luoghi, categorie di evento e catalogo pubblico |
| `reservations` | Posti in vendita, prenotazioni e scadenze |
| `orders` | Ordini, commissione e regia dell'acquisto |
| `payments` | Pagamento simulato, oppure Stripe in modalità test |
| `tickets` | Biglietti con QR, staff degli eventi e ingressi |
| `notification` | Email di conferma d'acquisto e avvisi quando cambiano data, ora o luogo di un evento |
| `analytics` | Cruscotti di organizzatori e amministratore |
| `bff` | L'API Gateway dell'architettura: sessioni, token, smistamento, limiti di richieste e aggiornamenti in tempo reale (contatori su MongoDB) |
| `storefront` | Sito dei clienti (Next.js) |
| `organizer` | Area di organizzatori e staff (React + Vite; i file li serve nginx) |
| `gateway` | L'unico punto d'ingresso: smista le richieste del browser |
| `stripe` | Stripe CLI: riceve gli esiti dei pagamenti da Stripe e li gira al gateway come webhook |

Le password non sono nel repository: le genera il container `secrets` e restano in un volume di
Docker (`saes_config`).

## 1. Installare Docker sul server (Ubuntu Server 24.04)

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER
```

- `sudo apt update` aggiorna l'elenco dei pacchetti disponibili.
- `sudo apt install -y docker.io docker-compose-v2 git` installa Docker, il suo plugin Compose
  (il comando `docker compose`) e Git. `-y` risponde "sì" da solo alla conferma.
- `sudo usermod -aG docker $USER` aggiunge il tuo utente al gruppo `docker`, così puoi usare
  Docker senza `sudo`. Vale dal login successivo: esci e rientra nella sessione SSH.

```bash
docker compose version
```

- Controlla che Compose funzioni: deve stampare una versione 2.x o successiva.

## 2. Scaricare il progetto

```bash
git clone <indirizzo-della-repo> saes
cd saes
```

- `git clone` scarica la repo nella cartella `saes`.
- `cd saes` entra nella cartella. Tutti i comandi seguenti vanno lanciati da qui.

## 3. Dire al sistema il suo indirizzo

Il sito deve conoscere l'indirizzo con cui gli utenti lo aprono: serve al login, perché Identity
accetta l'accesso solo da quell'indirizzo e Google rimanda il browser lì dopo la scelta
dell'account.

```bash
echo "SITE_URL=http://192.168.1.50:8080" > .env
```

- Crea il file `.env` accanto a `compose.yaml`. Docker Compose lo legge da solo.
- Sostituisci `192.168.1.50` con l'IP o il nome del server. Niente barra finale e niente percorso.
- Se non crei il file, il sito funziona solo da `http://localhost:8080`, cioè dal server stesso.
- Per cambiare porta aggiungi anche `SITE_PORT=9000` e usa la stessa porta in `SITE_URL`.
- Se il sistema è già avviato e cambi `SITE_URL`, serve `docker compose up -d --force-recreate`:
  un semplice `up -d` riscrive la configurazione ma non riavvia Identity e gli altri servizi, che
  continuerebbero a usare il vecchio indirizzo.
- Vale anche sul tuo PC con Docker Desktop: con l'IP del PC nella rete locale (`ipconfig`, voce
  "Indirizzo IPv4") i colleghi collegati alla stessa rete aprono il sito da quell'indirizzo.
- Se qualcuno apre il sito da un altro indirizzo (per esempio `localhost`), il gateway lo rimanda
  a `SITE_URL`, a meno che l'indirizzo sia in `PUBLIC_ORIGINS` (sotto). Senza questo rimando il cookie di sessione resterebbe su un indirizzo e il
  ritorno da Google arriverebbe sull'altro.

### Più indirizzi per lo stesso sito

Con `PUBLIC_ORIGINS` il sito si usa per intero anche da altri indirizzi, per esempio uno per macchina.
`SITE_URL` resta il principale: è quello dei link nelle email. Nel file `.env`:

```bash
SITE_URL=http://192.168.1.50:8080
PUBLIC_ORIGINS=http://192.168.1.51:8080,http://localhost:8080
```

- `SITE_URL` è l'indirizzo principale, come sopra.
- `PUBLIC_ORIGINS` elenca gli altri, separati da virgole, senza percorso. Devono cominciare tutti
  come `SITE_URL`: o tutti `http://` o tutti `https://`.
- Dopo la modifica serve `docker compose up -d --force-recreate`.
- La sessione vale per l'indirizzo da cui si è entrati: passando a un altro si rifà l'accesso.
- Per l'accesso con Google va registrato un indirizzo di ritorno per ognuno (`docs/GOOGLE.md`).

### Se cambi rete (PC con Docker Desktop)

`SITE_URL` contiene l'IP che il PC ha **in quella rete**. Se passi da una rete all'altra (per esempio
dall'università a casa), l'IP cambia e il sito non si apre più, nemmeno da `localhost`: il gateway
rimanda al vecchio indirizzo. Da PowerShell, nella cartella del progetto:

```powershell
ipconfig
```

- Mostra gli indirizzi del PC. Prendi l'"Indirizzo IPv4" della scheda "Wi-Fi" (per esempio
  `192.168.1.38`).

```powershell
Set-Content -Path .env -Value 'SITE_URL=http://192.168.1.38:8080' -Encoding ascii
```

- Riscrive `.env` con il nuovo IP. Metti il tuo IP al posto di `192.168.1.38`.
- `-Encoding ascii` serve perché Windows PowerShell, con `echo ... > .env`, scrive il file in un
  formato (UTF-16) che Docker Compose non legge bene.

```powershell
docker compose up -d --force-recreate
```

- Ricrea tutti i container, che così leggono il nuovo indirizzo. Dopo un paio di minuti il sito
  risponde su `http://<nuovo-IP>:8080`.

Dal telefono basta essere sulla stessa rete Wi-Fi del PC e aprire lo stesso indirizzo. Su Windows la
regola del firewall "Docker Desktop Backend" deve permettere le connessioni in arrivo sul profilo
della rete in uso (di solito "Pubblico").

> HTTP senza HTTPS va bene solo in una rete di laboratorio: le password viaggiano in chiaro.
> Fuori da localhost il sistema lo permette solo perché il container `secrets` imposta
> `ALLOW_INSECURE_HTTP=true` quando `SITE_URL` comincia con `http://`.

## 4. Avviare tutto

```bash
docker compose up -d --build
```

- `up` crea e avvia tutti i container descritti in `compose.yaml`.
- `-d` (detached) li lascia girare in background e ti restituisce il terminale.
- `--build` costruisce prima le immagini: una per ogni servizio, dal `Dockerfile` nella sua
  cartella, e quella degli strumenti, dal `Dockerfile` nella radice, che serve a `secrets`, `setup`
  e ai test. La prima volta ci vogliono alcuni minuti: scarica le librerie e compila tutti i
  servizi. Le volte dopo si ricompila solo quello che è cambiato (vedi «Le immagini»).

```bash
docker compose ps -a
```

- Mostra lo stato di ogni container. `-a` include anche quelli che hanno finito il loro lavoro.
- Quando tutto è pronto: `secrets` e `setup` sono `Exited (0)` (finiti senza errori), gli altri
  sono `running`, quasi tutti con `(healthy)`.

Se il server ha il firewall attivo (`ufw`), apri la porta del sito:

```bash
sudo ufw allow 8080/tcp
```

- Permette le connessioni in arrivo sulla porta 8080, l'unica che serve.

## 5. Usare il sito

Apri `SITE_URL` nel browser (per esempio `http://192.168.1.50:8080`).

| Indirizzo | Pagina |
|---|---|
| `/` | Catalogo degli eventi e acquisto dei biglietti |
| `/organizer/` | Area di organizzatori e staff (eventi, posti, ordini, staff, varco) |
| `/organizer/admin` | Area dell'amministratore della piattaforma (organizzatori, eventi, categorie) |
| `/orders` | Ordini e biglietti del cliente |
| `/mail/` | Casella delle email di prova (conferme d'acquisto e avvisi) |
| `/api/v1/docs` | Documentazione delle API (Swagger) |

- **Clienti:** si registrano da "Accedi" → "Registrati". Basta email e password (almeno 8 caratteri).
- **Primo amministratore:** il setup lo crea alla prima installazione, con email
  `admin@saes-ops.test` (si cambia con `ADMIN_EMAIL` nel file `.env`, prima della prima
  installazione) e una password temporanea. Per leggerla:

```bash
docker compose run --rm --no-deps secrets cat /config/admin.json
```

- Il comando funziona come quello degli account di prova qui sotto: stampa il file con email e
  password temporanea dell'amministratore.
- Al primo accesso il sito chiede di scegliere una password nuova. Da quel momento il file non vale
  più: la password nuova la conosce solo l'amministratore.

- **Account di prova:** il setup crea alcuni utenti (`owner`, `manager`, `staff`, `outsider`).
  `owner` è il gestore dell'organizzatore di prova «Organizzatore Demo» e `staff` è il suo
  addetto; `manager` e `outsider` sono clienti. Per vedere le loro credenziali:

```bash
docker compose run --rm --no-deps secrets cat /config/demo-users.json
```

- `run` avvia un container usa e getta dal servizio `secrets`, che ha accesso al volume con la
  configurazione. `--rm` lo cancella appena finisce. `--no-deps` non avvia gli altri servizi.
- `cat /config/demo-users.json` stampa il file con email e password degli utenti di prova.

### Il percorso completo, in breve

1. L'amministratore entra in `/organizer/admin` e registra l'organizzatore con il suo gestore. Il
   sito mostra una volta sola la password temporanea del gestore, che la cambia al primo accesso.
   Le categorie di evento («Concerti», «Teatro»…) ci sono già: l'amministratore le cambia quando
   vuole. Il gestore entra in `/organizer/`, crea un evento e ne sceglie la categoria.
2. In "Configura la vendita" imposta luogo (anche uno già usato), date, categorie di biglietto con i prezzi e la mappa
   dei posti. La sala è divisa in settori (fino a 40 settori e 20.000 posti): nella mappa
   generale aggiunge e sposta i settori, poi apre un settore per assegnare le categorie ai posti.
   Carica la locandina e scrive la descrizione.
3. "Pubblica": il sito mostra cosa manca oppure il riepilogo da confermare. L'evento compare nel
   catalogo quando i posti sono pronti per la vendita. Poi diventa da solo In corso e Concluso.
4. Il cliente apre l'evento e vede la mappa generale. Clicca su un settore, si apre la mappa del
   settore, e sceglie da 1 a 4 posti. I posti restano riservati per 10 minuti; nel frattempo
   nessun altro può prenderli.
5. Il cliente paga con il pagamento simulato. L'ordine diventa confermato e arrivano i biglietti
   con il QR. Arriva anche l'email di conferma con il link all'ordine, visibile in `/mail/`.
6. Il gestore, nella scheda "Staff", crea l'account di un addetto (codice e password temporanea,
   mostrati una volta sola). Poi, sulla scheda dell'evento, apre "Staff dell'evento" e lo assegna.
7. L'addetto entra, sceglie la sua password e trova l'evento in "I tuoi eventi". Da 120 minuti
   prima dell'inizio fino alla fine apre "Controllo ingressi": verifica i biglietti col codice o
   con la fotocamera e registra gli ingressi. Il cliente vede il biglietto "Utilizzato".

I 120 minuti sono un parametro di sistema. Per cambiarli, scrivi nel file `.env` accanto a
`compose.yaml` una riga come `ADMISSION_LEAD_MINUTES=90` (da 0 a 1440) e poi lancia
`docker compose up -d`: Compose ricrea solo il container di Ticket, l'unico che lo usa.

## 6. Accesso con Google, email vere e pagamenti con Stripe

Tutte e tre si configurano **una volta sola**, da chi installa il sistema: gli utenti vedono solo
il pulsante «Accedi con Google» e il modulo di pagamento. Servono credenziali del gruppo, da
scrivere nel file `.env` accanto a `compose.yaml` (lo stesso di `SITE_URL`). Il file `.env` non va
mai nel repository.

| Cosa | Guida passo passo | Righe da aggiungere in `.env` | Senza queste righe |
|---|---|---|---|
| Accesso con Google (UC-ACC-03) | [`docs/GOOGLE.md`](GOOGLE.md) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | il pulsante Google non compare |
| Email vere, oltre alla casella di prova | [`docs/EMAIL.md`](EMAIL.md) | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | le email restano in `/mail/` |
| Pagamenti con Stripe in modalità test, carta e PayPal (UC-ACQ-03) | [`docs/STRIPE.md`](STRIPE.md) | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` | il pagamento resta simulato |

Dopo aver cambiato `.env`:

```powershell
docker compose up -d --force-recreate
```

- Ricrea i container, che così leggono le nuove righe di `.env`.

```powershell
docker compose logs secrets
```

- Mostra i messaggi del container che legge `.env`. L'ultima riga dice se Stripe e Google sono
  attivi.

## Provare le regole di concorrenza

La traccia chiede che due clienti non comprino mai lo stesso posto e che un biglietto non entri
due volte. EventFlow ha test automatici proprio per questo. Con il sito avviato:

```bash
docker compose run --rm --no-deps test-concorrenza
```

- `run` avvia un container usa e getta dal servizio `test-concorrenza`. Il servizio è descritto
  in `compose.yaml` ma non parte con `up`: si lancia solo così.
- `--rm` cancella il container alla fine.
- `--no-deps` non riavvia gli altri servizi: devono essere già in esecuzione.
- Alla fine deve stampare `pass 15` e `fail 0`. I test usano database MongoDB temporanei e
  code RabbitMQ separate: i dati del sito non vengono toccati.

Cosa controllano i 15 test (9 sulle prenotazioni, 6 sugli ingressi):

- 100 clienti chiedono nello stesso istante l'ultimo posto, divisi tra due copie del servizio di
  prenotazione: uno solo lo ottiene, gli altri 99 ricevono "posti non disponibili";
- la stessa richiesta ripetuta (per esempio dopo un errore di rete) restituisce la prenotazione
  originale, senza doppioni;
- lo stesso cliente, da due dispositivi, non ottiene due prenotazioni per lo stesso evento;
- 40 clienti chiedono 2 biglietti a testa su 30 posti: mai oltre la capienza;
- prenotazioni che si sovrappongono, mentre altre scadono o vengono annullate, non si bloccano a
  vicenda e non riservano mai solo una parte dei posti;
- due clienti scelgono lo stesso posto: uno lo prende, l'altro sa quale posto manca;
- la stessa prenotazione pagata da due dispositivi resta legata a un solo ordine;
- l'organizzatore modifica i posti mentre i clienti prenotano: nessun posto prenotato sparisce;
- conferma del pagamento e scadenza nello stesso istante: un solo esito;
- 8 addetti registrano insieme lo stesso biglietto: l'ingresso viene registrato una volta sola,
  gli altri 7 ricevono "Biglietto già utilizzato" con i dati del primo ingresso;
- la stessa richiesta di ingresso ripetuta (anche 5 volte nello stesso istante) restituisce
  l'esito originale, segnato come "recuperato";
- una revoca dell'assegnazione nello stesso istante di un ingresso: o l'ingresso arriva prima, o
  viene rifiutato;
- l'ordine dei controlli, l'addetto disattivato e i confini della finestra di ingresso.

## Altri test con il sito avviato

```bash
docker compose run --rm test-mongo
docker compose run --rm test-events
docker compose run --rm test-analytics
docker compose run --rm test-pubblicazione
docker compose run --rm test-acquisto
docker compose run --rm test-tickets
docker compose run --rm test-notification
docker compose run --rm test-identity
docker compose run --rm test-realtime
```

- `test-mongo` controlla il replica set di MongoDB, l'isolamento dei database dei servizi,
  transazioni, outbox e inbox.
- `test-events` controlla Event: categorie, bozze, pubblicazione, stati automatici, catalogo, ricerca
  dell'amministratore, locandine e trasferimento del vecchio catalogo.
- `test-analytics` controlla i cruscotti: conteggi, quote, filtri, permessi e la copia una tantum dei
  dati di prima.
- `test-pubblicazione` controlla Event e Reservation insieme: guasti, messaggi persi e ripetuti, mappa
  dei posti uguale nei due servizi.
- `test-acquisto` controlla l'acquisto: prenotazioni e scadenze, ordini, pagamento simulato, Stripe
  (contro un finto Stripe) e il percorso completo fino ai biglietti con i servizi veri insieme.
- `test-tickets` controlla Ticket: ingressi, staff degli eventi, emissione dei biglietti e API con
  i token. Ogni file usa un database MongoDB temporaneo e code RabbitMQ separate, cancellati alla
  fine.
- `test-notification` controlla le email: conferme d'acquisto, avvisi di variazione, tentativi
  ripetuti, copia della vecchia coda di Ticket e invio vero a Mailpit.
- `test-identity` controlla Identity (registrazione, accesso, organizzatori, staff) e il login nel
  BFF, compresi i limiti di richieste contati su MongoDB.
- `test-realtime` controlla gli aggiornamenti in tempo reale con più copie del BFF: ogni avviso
  arriva a tutte le copie, il massimo di connessioni per persona vale su tutte, e le copie si
  ricollegano se cade RabbitMQ.
- `test-identity` e `test-realtime` avviano un Identity di prova con database MongoDB e code
  RabbitMQ temporanei, e alla fine li cancellano: i dati del sito non vengono toccati.

## Eventi di esempio

```bash
docker compose run --rm demo-events
```

- Crea e pubblica due eventi dell'organizzatore di prova, con sale a settori quadrati:
  - «Concerto d’inverno all’Auditorium»: palco in alto, tre settori di platea e tre di galleria;
  - «Finale del torneo di pallavolo»: campo al centro e otto settori tutto intorno.
- Lo script (`scripts/demo-events.mjs`) entra con l'account `owner` e usa le stesse API del sito:
  bozza, configurazione, locandina (disegnata dalla piantina) e pubblicazione.
- Si può rilanciare: gli eventi già pubblicati si saltano.

## Le immagini

Ogni servizio ha la sua immagine Docker, costruita dal `Dockerfile` nella sua cartella (per esempio
`services/payments/Dockerfile`). Le immagini sono 13: i 9 microservizi, il BFF, il gateway, il sito
dei clienti e l'area organizzatori. Si chiamano `saes-ops-<servizio>:latest`, per esempio
`saes-ops-payments:latest`.

Un'immagine contiene solo il suo servizio, le librerie interne di `packages/` che usa e le librerie
di produzione. Il Dockerfile ritaglia questi file dal progetto con `turbo prune`. Quindi, se cambia
il codice di un altro servizio, il ritaglio resta uguale e Docker riusa l'immagine già fatta. Se
invece cambia una libreria in `packages/`, si ricompilano le immagini dei servizi che la usano.

Le immagini dei servizi Node partono tutte dalla stessa base (Node su Debian, circa 350 MB), che sul
disco c'è una volta sola. Ogni immagine aggiunge solo il suo codice e le sue librerie, da 60 a
135 MB. Tutte e 13 insieme occupano circa 1,4 GB.

C'è poi l'immagine degli strumenti, dal `Dockerfile` nella radice. Contiene tutto il progetto, con
le librerie di sviluppo, e la usano `secrets`, `setup`, i test e gli eventi di esempio.

```bash
docker build -f services/payments/Dockerfile -t saes-ops-payments .
```

- Costruisce solo l'immagine di Payment, come nel Lab 3.
- `-f` dice quale Dockerfile usare. Il punto finale è la cartella da cui Docker prende i file: è la
  radice del progetto, perché il servizio usa anche le librerie in `packages/`.

```bash
docker compose build payments
docker compose up -d --no-deps payments
```

- `build payments` ricostruisce solo l'immagine di Payment.
- `up -d --no-deps payments` ricrea solo il container di Payment, con l'immagine nuova. `--no-deps`
  lascia com'è il resto: gli altri container continuano a girare.

Due variabili del file `.env` cambiano i nomi delle immagini:

- `SAES_IMAGE_PREFIX` prende il posto di `saes-ops` nei nomi delle immagini dei servizi. Insieme a
  `SAES_IMAGE` (il nome dell'immagine degli strumenti) serve a tenere due copie del progetto sullo
  stesso PC, senza che una sovrascriva le immagini dell'altra.
- `SAES_TAG` prende il posto di `latest`: serve a usare una versione precisa delle immagini, per
  esempio quella costruita dalla pipeline.

## Comandi utili

```bash
docker compose logs -f orders
```

- Mostra i log del servizio `orders` e resta in ascolto di quelli nuovi (`-f`, follow).
  Ctrl+C per uscire. Al posto di `orders` va bene il nome di qualsiasi container.

```bash
docker compose down
```

- Ferma e rimuove i container. **I dati restano** nei volumi: al prossimo `up` ritrovi utenti,
  eventi e ordini.

```bash
git pull
docker compose up -d --build --remove-orphans
```

- `git pull` scarica le ultime modifiche del codice.
- `docker compose up -d --build` ricompila le immagini cambiate e ricrea solo i container la cui
  immagine o configurazione è cambiata.
  Il setup riapplica le migrazioni nuove.
- `--remove-orphans` ferma e toglie i container dei servizi che non sono più in `compose.yaml`
  (per esempio `redis`, tolto nella migrazione a MongoDB). I volumi restano.
- La prima volta che aggiorni a una versione con Analytics o con Notification, prima di `up` lancia
  `docker compose stop`, che ferma i container senza cancellare niente. Serve perché i servizi
  vecchi e quelli nuovi non devono lavorare insieme: andrebbero persi ingressi o messaggi, e
  un'email potrebbe partire due volte o non partire.

```bash
docker compose down -v
```

- **Attenzione: cancella tutti i dati.** `-v` rimuove anche i volumi: database, sessioni,
  locandine e password generate. Al prossimo `up` il sistema riparte da zero.

## Problemi frequenti

- **Dopo il login torni su `localhost`:** `SITE_URL` non è impostato o è sbagliato. Correggi `.env`
  e rilancia `docker compose up -d --force-recreate`. Tutti i container ripartono: `secrets` e
  `setup` aggiornano la configurazione (anche l'indirizzo accettato da Identity) e gli altri la
  rileggono.
- **Un container non diventa `healthy`:** guarda i suoi log con `docker compose logs <nome>`.
- **`setup` è `Exited (1)`:** leggi `docker compose logs setup`. Di solito PostgreSQL o MongoDB
  non erano ancora pronti: rilancia `docker compose up -d`.

## Da dove vengono questi file

- Il `Dockerfile` della radice (immagine degli strumenti) e `compose.yaml` derivano da
  `infra/release/` e `infra/compose/` di EventFlow.
- I Dockerfile dei servizi sono nuovi: seguono la guida Docker di Turborepo (`turbo prune`).
- `scripts/deploy/secrets.mjs` e `apps/gateway/src/main.mjs` sono nuovi.
- Dettagli in `docs/FONTI.md`.
