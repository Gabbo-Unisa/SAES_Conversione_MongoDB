# Accesso con Google: configurazione passo passo

Questa configurazione si fa **una volta sola** per tutta la piattaforma. La fa chi installa il
sistema (il gruppo), non gli utenti. Gli utenti vedono solo il pulsante «Accedi con Google» nella
pagina di accesso di SAES-OPS.

Cosa serve:

- un account Google (va bene anche un normale `@gmail.com`);
- circa 15 minuti;
- nessuna carta di credito.

Alla fine avrai due valori da scrivere nel file `.env`:

- l'**ID client**: un codice che dice a Google «questo è il sito SAES-OPS»;
- il **segreto client**: una password che conosce solo il nostro server.

> La console di Google può essere in italiano o in inglese. Per ogni pulsante scrivo il nome
> italiano e, tra parentesi, quello inglese. Se il nome che vedi è un po' diverso, scegli quello
> più simile.

## Parte 1 — Creare il progetto

Un progetto di Google Cloud è il contenitore in cui Google tiene la configurazione del nostro sito.

1. Apri <https://console.cloud.google.com/> ed entra con il tuo account Google.
2. Se è la prima volta, compare una finestra di benvenuto:
   - nel campo del paese scegli **Italia**;
   - spunta la casella dei Termini di servizio;
   - clicca **Accetta e continua** (Agree and continue).
3. Se compare un invito alla prova gratuita o a inserire una carta (Try for free), chiudilo o
   ignoralo. Per l'accesso con Google non serve.
4. Apri la pagina <https://console.cloud.google.com/projectcreate>.
   In alternativa: in alto a sinistra, accanto alla scritta «Google Cloud», clicca il menu dei
   progetti e poi **Nuovo progetto** (New project).
5. Compila i campi:

   | Campo | Cosa scrivere |
   |---|---|
   | Nome progetto (Project name) | `SAES-OPS` |
   | ID progetto (Project ID) | lascia quello proposto |
   | Organizzazione o Posizione (Location) | lascia **Nessuna organizzazione** (No organization) |

6. Clicca **Crea** (Create).
7. Aspetta qualche secondo. In alto a destra compare una notifica quando il progetto è pronto.
8. Guarda il menu dei progetti in alto a sinistra: deve esserci scritto `SAES-OPS`. Se c'è un
   altro nome, clicca il menu e scegli `SAES-OPS`. Tutte le parti seguenti vanno fatte dentro
   questo progetto.

## Parte 2 — Configurare Google Auth Platform

Qui dici a Google come si chiama l'app e chi la può usare. Sono le informazioni che Google mostra
agli utenti quando scelgono l'account.

1. Apri <https://console.cloud.google.com/auth/overview>.
   In alternativa: menu ☰ in alto a sinistra → **Google Auth Platform**.
2. Compare la scritta «Google Auth Platform non ancora configurata» (Google Auth platform not
   configured yet). Clicca **Inizia** (Get started).
3. Si apre una procedura guidata con quattro sezioni. Compilale in ordine.

**Sezione 1 — Informazioni sull'app (App information)**

| Campo | Cosa scrivere |
|---|---|
| Nome dell'app (App name) | `SAES-OPS`: è il nome che vedono gli utenti |
| Email per l'assistenza utenti (User support email) | scegli la tua email dal menu a tendina |

Clicca **Avanti** (Next).

**Sezione 2 — Pubblico (Audience)**

Scegli **Esterno** (External): così può entrare chiunque abbia un account Google.
«Interno» (Internal) funziona solo con gli account di un'azienda (Google Workspace).

Clicca **Avanti** (Next).

**Sezione 3 — Dati di contatto (Contact information)**

| Campo | Cosa scrivere |
|---|---|
| Indirizzi email (Email addresses) | la tua email: Google ti scrive qui se cambia qualcosa nel progetto |

Clicca **Avanti** (Next).

**Sezione 4 — Fine (Finish)**

1. Spunta la casella «Accetto le Norme sui dati utente dei servizi API di Google» (I agree to the
   Google API Services: User Data Policy).
2. Clicca **Continua** (Continue).

Infine clicca **Crea** (Create).

Si apre la panoramica. A sinistra ora c'è un menu con queste voci:

| Voce | A cosa serve |
|---|---|
| Panoramica (Overview) | riepilogo |
| Branding | nome, logo e indirizzi dell'app |
| Pubblico (Audience) | chi può entrare (Parte 5) |
| Client (Clients) | le chiavi del nostro sito (Parte 3) |
| Accesso ai dati (Data access) | quali dati dell'utente chiede l'app |
| Centro di verifica (Verification Center) | verifiche di Google |

Non serve compilare altro:

- in **Branding**, logo, home page, informativa sulla privacy e domini autorizzati servono solo
  per la verifica del marchio (Parte 5);
- in **Accesso ai dati** non va aggiunto niente: Identity chiede solo nome, cognome ed email
  (`openid`, `email`, `profile`), che Google concede sempre.

## Parte 3 — Creare il client OAuth

Il client è la "carta d'identità" del nostro sito presso Google.

1. Nel menu a sinistra clicca **Client** (Clients).
   Oppure apri <https://console.cloud.google.com/auth/clients>.
2. Clicca **Crea client** (Create client).
3. Compila i campi:

   | Campo | Cosa scrivere |
   |---|---|
   | Tipo di applicazione (Application type) | **Applicazione web** (Web application) |
   | Nome (Name) | `SAES-OPS`: lo vedi solo tu, nella console |
   | Origini JavaScript autorizzate (Authorized JavaScript origins) | lascia vuoto |
   | URI di reindirizzamento autorizzati (Authorized redirect URIs) | vedi il passo 4 |

   Se c'è una casella sugli agenti di intelligenza artificiale (Use this client for an AI-powered
   agent), lasciala vuota.
4. Sotto «URI di reindirizzamento autorizzati» clicca **Aggiungi URI** (Add URI) e incolla
   esattamente questo indirizzo:

   ```
   http://localhost:8080/api/v1/identity/callback/google
   ```

   È l'indirizzo a cui Google rimanda l'utente dopo che ha scelto l'account. Deve essere identico,
   lettera per lettera: niente spazi e niente `/` in fondo.

   Se il sito si usa anche da un altro indirizzo (il tunnel Cloudflare, o più avanti le VM),
   clicca di nuovo **Aggiungi URI** e aggiungi lo stesso percorso con quell'indirizzo. Per
   esempio:

   ```
   https://parole-a-caso.trycloudflare.com/api/v1/identity/callback/google
   ```

   Per usare più indirizzi **insieme** elenca anche gli altri in `PUBLIC_ORIGINS`
   (`docs/DEPLOY.md`, «Più indirizzi per lo stesso sito»): Google rimanda a quello da cui è partito
   il cliente, quindi va aggiunto un URI per ognuno.

   Regole di Google:
   - ci vuole `https://`, tranne che per `localhost`;
   - gli indirizzi IP non sono ammessi: `http://192.168.1.38:8080` non funziona.
5. Clicca **Crea** (Create).

**Attenzione: questo è il passo più importante.** Si apre una finestra «Client OAuth creato»
(OAuth client created) con l'**ID client** e il **segreto client**. Il segreto si vede **solo
adesso**: chiusa la finestra, Google ne mostra solo le ultime quattro cifre.

1. Clicca **Scarica JSON** (Download JSON).
2. Salva il file in una cartella tua **fuori** dalla cartella del progetto, per esempio in
   Documenti. Il file contiene il segreto: non va mai nel repository e non va mandato in chat.
3. Lascia aperta la finestra e passa alla Parte 4.

Se perdi il segreto, creane uno nuovo:

1. Apri **Client** e clicca il nome del client.
2. Clicca **Aggiungi secret** (Add secret) e copia il nuovo segreto nel file `.env`.
3. Sul segreto vecchio clicca **Disattiva** (Disable) e poi l'icona per eliminarlo.

## Parte 4 — Scrivere ID e segreto nel file `.env`

1. Apri in Esplora file la cartella del progetto (`brutta_SAES`).
2. Fai clic destro sul file `.env` → **Apri con** → **Blocco note**. È lo stesso file in cui c'è
   `SITE_URL`.
3. Sotto la riga di `SITE_URL` aggiungi due righe. Dopo il segno `=` incolla i tuoi valori, senza
   spazi e senza virgolette:

   ```
   GOOGLE_CLIENT_ID=123456789-abcdef.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxxxxxx
   ```

   - L'ID client finisce con `.apps.googleusercontent.com`.
   - Il segreto di solito comincia con `GOCSPX-`.
4. Salva con **Ctrl+S** e chiudi il Blocco note.
5. Apri PowerShell nella cartella del progetto ed esegui:

   ```powershell
   docker compose up -d --force-recreate
   ```

   - Ricrea tutti i container, che così leggono le nuove righe di `.env`.

   ```powershell
   docker compose logs secrets
   ```

   - Mostra i messaggi del container che legge `.env`. Deve comparire
     «Accesso con Google: attivo».

## Parte 5 — Chi può entrare

Apri **Pubblico** (Audience). In «Stato di pubblicazione» (Publishing status) c'è scritto
**In test** (Testing).

- La nostra app chiede a Google solo nome, cognome ed email. Per queste app, secondo la
  documentazione di Google, può entrare qualsiasi account anche quando l'app è «In test».
- Se a qualcuno compare «Accesso bloccato» (Access blocked) o «Google non ha verificato questa
  app», aggiungilo agli utenti di prova:
  1. nella sezione **Utenti di prova** (Test users) clicca **Aggiungi utenti** (Add users);
  2. scrivi la sua email;
  3. clicca **Salva** (Save).

  Si possono aggiungere al massimo 100 utenti di prova.
- Per la piattaforma definitiva clicca **Pubblica app** (Publish app) e conferma. Lo stato diventa
  **In produzione** (In production).
- Senza la verifica del marchio, nella pagina di Google gli utenti vedono l'indirizzo del sito al
  posto del nome e del logo di SAES-OPS. La verifica chiede home page, informativa sulla privacy e
  termini di servizio su un dominio nostro. Si potrà fare quando il sito avrà un indirizzo
  definitivo.

## Parte 6 — Provare

1. Apri <http://localhost:8080> e clicca **Accedi** in alto a destra.
2. Sotto email e password compare «oppure» e il pulsante **Accedi con Google**. Cliccalo.
3. Google mostra «Scegli un account» con gli account del browser. Scegli il tuo.
4. La prima volta Google può chiedere di confermare che SAES-OPS riceva nome, email e foto del
   profilo. Clicca **Continua**.
5. Torni su SAES-OPS già dentro, con il tuo nome. Casi particolari:
   - se l'email era già registrata con una password, ritrovi lo stesso account: Google ha già
     verificato che l'email è tua, quindi Identity collega i due modi di accesso;
   - se a Google manca il cognome (succede quando nell'account Google non è compilato), il sito
     mostra «Completa il profilo» e chiede nome e cognome prima di proseguire.

## Problemi frequenti

| Cosa vedi | Perché succede | Cosa fare |
|---|---|---|
| Il pulsante Google non c'è | Mancano le righe in `.env`, oppure i container non sono stati ricreati | Controlla la Parte 4; nel log di `secrets` deve esserci «Accesso con Google: attivo» |
| «Errore 400: redirect_uri_mismatch» | L'indirizzo da cui apri il sito non è tra gli URI del client | Aggiungilo come nella Parte 3, passo 4. Google può metterci da 5 minuti ad alcune ore |
| «Errore 401: invalid_client» | ID o segreto sbagliati in `.env` | Ricontrolla spazi e virgolette; poi `docker compose up -d --force-recreate` |
| «Accesso bloccato» (Access blocked) | Google non ammette quell'account | Aggiungilo agli utenti di prova (Parte 5) |
| Google rifiuta l'URI del tunnel e parla di «domini autorizzati» | Google vuole conoscere prima il dominio | **Branding** → «Domini autorizzati» (Authorized domains) → **Aggiungi dominio**, scrivi il nome del tunnel senza `https://`, salva e riprova |
| Dal telefono, con `http://192.168…`, Google dà errore | Google non accetta indirizzi IP | Usa il tunnel Cloudflare (`docs/DEPLOY.md`) |

Quando il tunnel Cloudflare cambia indirizzo, vanno aggiornati due posti: `SITE_URL` in `.env` e
l'URI di reindirizzamento nella console di Google.
