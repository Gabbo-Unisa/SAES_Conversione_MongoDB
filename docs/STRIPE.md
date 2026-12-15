# Pagamenti con Stripe in modalità test: configurazione passo passo

Questa configurazione si fa **una volta sola** per tutta la piattaforma. La fa chi installa il
sistema (il gruppo), non gli utenti. Gli utenti vedono solo il modulo di pagamento.

Il sito usa le API vere di Stripe, ma in una **sandbox**: l'ambiente di prova di Stripe, dove si
pagano carte e conti finti e nessun soldo si muove.

Il cliente sceglie il metodo di pagamento a ogni acquisto. Il pagamento simulato c'è sempre. «Carta o
PayPal» compare in più solo se Stripe è configurato, e in quel caso è proposto per primo.

Cosa serve:

- un indirizzo email;
- circa 10 minuti;
- nessuna carta di credito, nessun dato dell'azienda o del conto in banca.

Alla fine avrai due chiavi da scrivere nel file `.env`:

- la **chiave pubblicabile** (`pk_test_…`): il browser la usa per mostrare il modulo di pagamento;
- la **chiave segreta** (`sk_test_…`): il server la usa per creare i pagamenti. Non va mai data a
  nessuno, né scritta nel repository o in chat.

> La dashboard di Stripe può essere in italiano o in inglese. Per ogni pulsante scrivo il nome
> italiano e, tra parentesi, quello inglese. Se il nome che vedi è un po' diverso, scegli quello
> più simile.

## Parte 1 — Creare l'account

1. Apri <https://dashboard.stripe.com/register>.
2. Compila il modulo (email, nome e cognome, paese **Italia**, password) e clicca **Crea account**
   (Create account).
3. Stripe ti manda un'email. Aprila e clicca il pulsante per verificare l'indirizzo.
4. Stripe può farti domande sulla tua attività o chiederti di **attivare i pagamenti** (Activate
   payments) con i dati dell'azienda e della banca. **Non serve**: quei dati servono solo per
   incassare soldi veri. Salta queste domande o chiudile, e vai alla dashboard.
5. Subito dopo la registrazione Stripe ti mette in una **sandbox**. Controlla in alto a sinistra,
   nel menu dell'account: deve indicare una sandbox (Sandbox).
   Se invece sei in modalità live, clicca il menu dell'account e scegli **Sandbox** (Sandboxes).

## Parte 2 — Copiare le chiavi

1. Apri <https://dashboard.stripe.com/apikeys>.
   In alternativa: **Sviluppatori** (Developers) → **Chiavi API** (API keys).
2. Nella riga **Chiave pubblicabile** (Publishable key) clicca il valore che comincia con
   `pk_test_` per copiarlo. Incollalo per ora nel Blocco note (Parte 4).
3. Nella riga **Chiave segreta** (Secret key) clicca **Mostra chiave di test** (Reveal test key) e
   copia il valore che comincia con `sk_test_`. In sandbox la chiave segreta si può rivedere
   quando vuoi.
4. Se le chiavi cominciano con `pk_live_` o `sk_live_`, sei in modalità live: torna alla Parte 1,
   passo 5. Il sito rifiuta le chiavi live.

## Parte 3 — Attivare PayPal (facoltativo)

Senza questa parte il modulo offre solo la carta.

1. Sempre nella sandbox, apri <https://dashboard.stripe.com/settings/payment_methods>.
   In alternativa: icona dell'ingranaggio **Impostazioni** (Settings) → **Metodi di pagamento**
   (Payment methods).
2. Cerca **PayPal**, nella sezione **Wallet** (Wallets).
3. Clicca **Attiva** (Turn on).
4. Se Stripe ti chiede di collegare un conto PayPal vero o i dati dell'attività, puoi lasciar
   perdere: il sito funziona lo stesso, solo con la carta.

## Parte 4 — Scrivere le chiavi nel file `.env`

1. Apri in Esplora file la cartella del progetto (`brutta_SAES`).
2. Fai clic destro sul file `.env` → **Apri con** → **Blocco note**. È lo stesso file in cui c'è
   `SITE_URL`.
3. Aggiungi due righe. Dopo il segno `=` incolla le tue chiavi, senza spazi e senza virgolette:

   ```
   STRIPE_SECRET_KEY=sk_test_xxxxxxxxxxxx
   STRIPE_PUBLISHABLE_KEY=pk_test_xxxxxxxxxxxx
   ```

4. Salva con **Ctrl+S** e chiudi il Blocco note.
5. Apri PowerShell nella cartella del progetto ed esegui:

   ```powershell
   docker compose up -d --force-recreate
   ```

   - Ricrea tutti i container, che così leggono le nuove righe di `.env`.

   ```powershell
   docker compose logs stripe-secret secrets stripe
   ```

   - Mostra i messaggi dei tre container. Devono comparire «Segreto dei webhook di Stripe pronto»
     e «Pagamenti: Stripe in modalità test».

Il segreto dei webhook non va copiato. Un webhook è il messaggio con cui Stripe avvisa il sito
dell'esito di un pagamento. Il container `stripe-secret` chiede il segreto a Stripe a ogni avvio.
Il container `stripe` (Stripe CLI, lo strumento a riga di comando di Stripe) riceve gli esiti e
li gira al sito: così arrivano anche se il sito non è raggiungibile da Internet.

## Parte 5 — Provare un acquisto

1. Apri <http://localhost:8080>, entra come cliente e prenota uno o più posti di un evento.
2. Nella pagina di pagamento compare il modulo di Stripe, con la scritta «Stripe in modalità
   test».
3. Scegli **Carta** e usa uno di questi numeri:

   | Cosa vuoi provare | Numero della carta |
   |---|---|
   | Visa, pagamento riuscito | `4242 4242 4242 4242` |
   | Mastercard, pagamento riuscito | `5555 5555 5555 4444` |
   | Carta rifiutata | `4000 0000 0000 0002` |
   | Fondi insufficienti | `4000 0000 0000 9995` |
   | Carta con verifica 3D Secure | `4000 0000 0000 3220` |

   Negli altri campi:
   - scadenza: una data futura qualsiasi, per esempio `12/34`;
   - CVC: tre cifre qualsiasi, per esempio `123`;
   - gli altri campi (per esempio il CAP): un valore qualsiasi.
4. Con la carta 3D Secure si apre una finestra di prova della banca: scegli se completare o far
   fallire la verifica.
5. Con **PayPal** (se l'hai attivato nella Parte 3) si apre una pagina di prova: autorizza il
   pagamento e torni sul sito.
6. A pagamento riuscito l'ordine risulta confermato e compaiono i biglietti.

Per vedere i pagamenti dalla parte del negozio, apri <https://dashboard.stripe.com/payments>
restando nella sandbox. Ogni pagamento ha lo stato **Riuscito** (Succeeded) o **Non riuscito**
(Failed).

## Problemi frequenti

| Cosa vedi nel log o sul sito | Perché succede | Cosa fare |
|---|---|---|
| «Stripe non configurato: pagamento simulato.» | Mancano le righe in `.env`, oppure i container non sono stati ricreati | Controlla la Parte 4 |
| «Stripe non attivo, uso il pagamento simulato: STRIPE_SECRET_KEY deve essere una chiave di test» | La chiave è live o copiata male | Ricopia la chiave `sk_test_` (Parte 2), senza spazi |
| «Stripe non raggiungibile: pagamento simulato.» | Il container `stripe-secret` non è riuscito a parlare con Stripe | Controlla la connessione a Internet. Poi apri <https://dashboard.stripe.com/settings/mcp-and-cli-access> e, se c'è, permetti l'accesso della CLI. Infine `docker compose up -d --force-recreate` |
| Il pagamento resta «in attesa» | Il container `stripe` non gira e gli esiti non arrivano | `docker compose ps -a stripe` e `docker compose logs stripe` |
| PayPal non compare nel modulo | PayPal non è attivo nella sandbox | Parte 3 |
