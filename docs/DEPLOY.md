# Mettere il sito su un server

Questa guida avvia **tutto SAES-OPS su una sola macchina** con Docker Compose. Il risultato è un sito
raggiungibile dal browser, dove più persone possono entrare insieme: clienti, organizzatori e staff.

- Serve solo Docker. Node.js e pnpm non servono: il codice si compila dentro l'immagine Docker.
- È il deploy "semplice" per provare il sistema. Il deploy definitivo sulle 2 VM con Kubernetes e
  Jenkins arriva più avanti (lavoro in parallelo del piano).

## Cosa parte

Un solo comando avvia 18 container. `secrets`, `stripe-secret` e `setup` fanno il loro lavoro e si
fermano; `stripe` resta acceso solo se hai configurato Stripe (vedi la sezione 6). Solo il **gateway** ha una porta aperta verso l'esterno
(la 8080): tutti gli altri si parlano in una rete privata di Docker.

| Container | Cosa fa |
|---|---|
| `secrets` | La prima volta genera password e chiavi casuali; poi si ferma |
| `postgres` | PostgreSQL, con un database separato per ogni microservizio |
| `rabbitmq` | Messaggi asincroni tra i servizi |
| `redis` | Sessioni degli utenti collegati |
| `keycloak` | Accesso e registrazione (pagine sotto `/auth`) |
| `s3` | Archivio delle locandine degli eventi (SeaweedFS) |
| `mailpit` | Cattura le email di prova (casella sotto `/mail`) |
| `stripe-secret` | Chiede a Stripe il segreto dei webhook, se Stripe è configurato; poi si ferma |
| `setup` | Crea le tabelle (migrazioni) e configura Keycloak; poi si ferma |
| `catalog`, `booking`, `payments`, `tickets` | I microservizi di EventFlow |
| `bff` | L'API Gateway dell'architettura: sessioni, token, smistamento |
| `storefront` | Sito dei clienti (Next.js) |
| `organizer` | Area di organizzatori e staff (React + Vite) |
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

Il sito deve conoscere l'indirizzo con cui gli utenti lo aprono: serve al login, perché Keycloak
rimanda il browser a quell'indirizzo dopo l'accesso.

```bash
echo "SITE_URL=http://192.168.1.50:8080" > .env
```

- Crea il file `.env` accanto a `compose.yaml`. Docker Compose lo legge da solo.
- Sostituisci `192.168.1.50` con l'IP o il nome del server. Niente barra finale e niente percorso.
- Se non crei il file, il sito funziona solo da `http://localhost:8080`, cioè dal server stesso.
- Per cambiare porta aggiungi anche `SITE_PORT=9000` e usa la stessa porta in `SITE_URL`.
- Se il sistema è già avviato e cambi `SITE_URL`, serve `docker compose up -d --force-recreate`:
  un semplice `up -d` riscrive la configurazione ma non riavvia Keycloak e i servizi, che
  continuerebbero a usare il vecchio indirizzo.
- Vale anche sul tuo PC con Docker Desktop: con l'IP del PC nella rete locale (`ipconfig`, voce
  "Indirizzo IPv4") i colleghi collegati alla stessa rete aprono il sito da quell'indirizzo.
- Se qualcuno apre il sito da un altro indirizzo (per esempio `localhost`), il gateway lo rimanda
  a `SITE_URL`. Senza questo rimando il login falliva con `LOGIN_EXPIRED`: il cookie del login
  restava su un indirizzo e il ritorno da Keycloak arrivava sull'altro.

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
- `--build` compila prima l'immagine `saes-ops:latest`. La prima volta ci vogliono alcuni minuti:
  scarica le librerie e compila tutti i servizi.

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
| `/organizer/` | Area di organizzatori e staff (eventi, posti, ordini, varco) |
| `/orders` | Ordini e biglietti del cliente |
| `/mail/` | Casella delle email di prova (biglietti emessi, inviti) |
| `/api/v1/docs` | Documentazione delle API (Swagger) |

- **Clienti:** si registrano da "Accedi" → "Registrati". Basta email e password (almeno 8 caratteri).
- **Account di prova:** il setup crea alcuni utenti (`owner`, `manager`, `staff`, `outsider`).
  Per vedere le loro credenziali:

```bash
docker compose run --rm --no-deps secrets cat /config/demo-users.json
```

- `run` avvia un container usa e getta dal servizio `secrets`, che ha accesso al volume con la
  configurazione. `--rm` lo cancella appena finisce. `--no-deps` non avvia gli altri servizi.
- `cat /config/demo-users.json` stampa il file con email e password degli utenti di prova.

### Il percorso completo, in breve

1. L'organizzatore entra in `/organizer/`, crea un'organizzazione e un evento.
2. In "Configura la vendita" imposta luogo, date, categorie di biglietto con i prezzi e la mappa
   dei posti. La sala è divisa in settori (fino a 40 settori e 20.000 posti): nella mappa
   generale aggiunge e sposta i settori, poi apre un settore per assegnare le categorie ai posti.
   Carica la locandina e scrive la descrizione.
3. "Pubblica": l'evento compare nel catalogo quando i posti sono pronti per la vendita.
4. Il cliente apre l'evento e vede la mappa generale. Clicca su un settore, si apre la mappa del
   settore, e sceglie da 1 a 4 posti. I posti restano riservati per 10 minuti; nel frattempo
   nessun altro può prenderli.
5. Il cliente paga con il pagamento simulato. L'ordine diventa confermato e arrivano i biglietti
   con il QR (anche per email, visibile in `/mail/`).
6. L'organizzatore invita un addetto (ruolo "Addetto") e gli assegna l'evento. L'addetto, dal suo
   account, apre "Controllo ingressi" e verifica i biglietti col codice o con la fotocamera.

## 6. Accesso con Google e pagamenti con Stripe (facoltativi)

Tutte e due le cose funzionano solo con credenziali tue, che vanno nel file `.env` accanto a
`compose.yaml` (lo stesso di `SITE_URL`). Il file `.env` non va mai nel repository. Senza
credenziali il sito funziona lo stesso: niente pulsante Google e pagamento simulato.

### Accesso con Google (UC-ACC-03)

Keycloak fa da intermediario con Google (OpenID Connect): nella pagina di accesso compare
«Accedi con Google», l'utente sceglie il suo account Google e la prima volta viene creato il suo
account di cliente.

1. Apri la [console di Google Cloud](https://console.cloud.google.com/) e crea un progetto (per
   esempio "SAES-OPS").
2. In "Google Auth Platform" (prima si chiamava "Schermata di consenso OAuth") imposta nome
   dell'app ed email di supporto, con pubblico **Esterno**. Finché l'app è "In test", possono
   entrare solo gli account che aggiungi come **utenti di prova**: aggiungi il tuo e quelli dei
   colleghi (fino a 100).
3. In "Client" crea un client di tipo **Applicazione web**. In "URI di reindirizzamento
   autorizzati" aggiungi, per ogni indirizzo da cui si usa il sito:

   ```
   http://localhost:8080/auth/realms/eventflow/broker/google/endpoint
   https://<indirizzo-del-tunnel>/auth/realms/eventflow/broker/google/endpoint
   ```

   Google accetta solo indirizzi HTTPS con un nome, oppure `http://localhost`: con
   `http://192.168.1.38:8080` l'accesso con Google non funziona. Il tunnel rapido di Cloudflare
   cambia indirizzo a ogni avvio: ogni volta va aggiornato qui (e in `SITE_URL`).
4. Copia ID client e segreto client nel file `.env`:

   ```
   GOOGLE_CLIENT_ID=...apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=...
   ```

5. Riavvia con `docker compose up -d --force-recreate`. Nel log di `secrets` deve comparire
   "Accesso con Google: attivo".

Se togli le due righe, il pulsante sparisce ma gli utenti già collegati a Google restano.

### Pagamenti con Stripe in modalità test (UC-ACQ-03)

Il pagamento passa per le API vere di Stripe (PaymentIntent, webhook firmati), ma in modalità test:
si usano carte e conti di prova e nessun soldo si muove. Visa e Mastercard non hanno API per i
siti: un negozio online passa sempre da un gestore di pagamenti come Stripe. Lo stesso modulo
offre anche PayPal, se lo attivi sul tuo account Stripe.

1. Crea un account gratuito su [Stripe](https://dashboard.stripe.com/register). Per la modalità
   test non serve attivare l'azienda né inserire dati bancari.
2. In modalità test (o in una "sandbox"), apri "Sviluppatori" → "Chiavi API" e copia la chiave
   pubblicabile (`pk_test_…`) e la chiave segreta (`sk_test_…`).
3. Per PayPal: "Impostazioni" → "Metodi di pagamento", attiva **PayPal** in modalità test. Se non
   lo attivi, il modulo mostra solo la carta.
4. Copia le due chiavi nel file `.env`:

   ```
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_PUBLISHABLE_KEY=pk_test_...
   ```

   Le chiavi "live" (`sk_live_…`) sono rifiutate: il sito resta sul pagamento simulato.
5. Riavvia con `docker compose up -d --force-recreate`. Nel log di `secrets` deve comparire
   "Pagamenti: Stripe in modalità test".

Il segreto dei webhook non serve copiarlo: lo chiede a Stripe il container `stripe-secret` a ogni
avvio. Il container `stripe` (Stripe CLI) riceve gli eventi da Stripe e li gira al gateway: per
questo i webhook arrivano anche se il sito non è raggiungibile da Internet.

Dati di prova (data di scadenza futura qualsiasi, CVC di tre cifre qualsiasi):

| Cosa provare | Dati |
|---|---|
| Visa, pagamento riuscito | `4242 4242 4242 4242` |
| Mastercard, pagamento riuscito | `5555 5555 5555 4444` |
| Carta rifiutata | `4000 0000 0000 0002` |
| Carta con verifica 3D Secure | `4000 0027 6000 3184` |
| PayPal | scegli PayPal: si apre una pagina di prova di Stripe con "Autorizza" e "Rifiuta" |

I pagamenti di prova si vedono nella dashboard di Stripe, in "Pagamenti".

```powershell
docker compose logs stripe-secret secrets stripe
```

- `logs` stampa i messaggi dei container indicati: dice se Stripe e Google sono attivi e se i
  webhook arrivano.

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
- Alla fine deve stampare `pass 9` e `fail 0`. I test usano un database temporaneo e code
  RabbitMQ separate: i dati del sito non vengono toccati.

Cosa controllano i 9 test:

- 100 clienti chiedono nello stesso istante l'ultimo posto, divisi tra due copie del servizio di
  prenotazione: uno solo lo ottiene, gli altri 99 ricevono "posti non disponibili";
- la stessa richiesta ripetuta (per esempio dopo un errore di rete) restituisce la prenotazione
  originale, senza doppioni;
- lo stesso cliente, da due dispositivi, non ottiene due prenotazioni per lo stesso evento;
- prenotazioni che si sovrappongono, mentre altre scadono o vengono annullate, non si bloccano a
  vicenda e non riservano mai solo una parte dei posti;
- più addetti verificano insieme lo stesso biglietto: l'ingresso viene registrato una volta sola,
  e chi ritenta riceve l'esito originale.

## Comandi utili

```bash
docker compose logs -f booking
```

- Mostra i log del servizio `booking` e resta in ascolto di quelli nuovi (`-f`, follow).
  Ctrl+C per uscire. Al posto di `booking` va bene il nome di qualsiasi container.

```bash
docker compose down
```

- Ferma e rimuove i container. **I dati restano** nei volumi: al prossimo `up` ritrovi utenti,
  eventi e ordini.

```bash
git pull
docker compose up -d --build
```

- `git pull` scarica le ultime modifiche del codice.
- `docker compose up -d --build` ricompila l'immagine e ricrea solo i container cambiati.
  Il setup riapplica le migrazioni nuove.

```bash
docker compose down -v
```

- **Attenzione: cancella tutti i dati.** `-v` rimuove anche i volumi: database, sessioni,
  locandine e password generate. Al prossimo `up` il sistema riparte da zero.

## Problemi frequenti

- **Dopo il login torni su `localhost`:** `SITE_URL` non è impostato o è sbagliato. Correggi `.env`
  e rilancia `docker compose up -d --force-recreate`. Tutti i container ripartono: `secrets` e
  `setup` aggiornano la configurazione (anche gli indirizzi consentiti in Keycloak) e gli altri
  la rileggono.
- **Un container non diventa `healthy`:** guarda i suoi log con `docker compose logs <nome>`.
- **`setup` è `Exited (1)`:** leggi `docker compose logs setup`. Di solito PostgreSQL o Keycloak
  non erano ancora pronti: rilancia `docker compose up -d`.

## Da dove vengono questi file

- `Dockerfile` e `compose.yaml` derivano da `infra/release/` e `infra/compose/` di EventFlow.
- `scripts/deploy/secrets.mjs` e `scripts/deploy/gateway.mjs` sono nuovi.
- Dettagli in `docs/FONTI.md`.
