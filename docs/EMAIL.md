# Email vere (facoltative)

Senza configurazione tutte le email restano nella **casella di prova** (`/mail/`): il sito le
mostra ma non le spedisce a nessuno. Con le righe qui sotto partono **anche** quelle vere, e la
casella di prova continua a ricevere una copia di tutto.

Le credenziali le crea chi installa il sistema, una volta sola. Gli utenti non fanno nulla.

## Con Gmail

1. Scegli un indirizzo Gmail del gruppo (meglio uno nuovo, non quello personale).
2. Nel suo account Google attiva la **verifica in due passaggi** (Sicurezza).
3. Crea una **password per le app** su <https://myaccount.google.com/apppasswords>. È una password
   di 16 lettere che vale solo per questo programma e si può revocare.
4. Aggiungi nel file `.env` accanto a `compose.yaml`:

   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_USER=indirizzo-del-gruppo@gmail.com
   SMTP_PASSWORD=le16lettereSenzaSpazi
   ```

   `SMTP_PORT` (predefinita 587) e `SMTP_FROM` (predefinito `SMTP_USER`) si mettono solo se
   servono. Il file `.env` non va mai nel repository.

5. Riavvia il sistema:

   ```bash
   docker compose up -d
   ```

   Compose ricrea solo i container la cui configurazione è cambiata.

6. Controlla che le credenziali siano accettate:

   ```bash
   docker compose logs notification
   ```

   `mail_relay_ready` vuol dire che è tutto a posto; `mail_relay_unavailable` che indirizzo o
   password non vanno (`responseCode` 535) o che la rete blocca la porta; `mail_relay_off` che le
   righe in `.env` non sono state lette.

## Da sapere

- Gli indirizzi inventati delle prove (`.test`, `.example`, `.invalid`, `example.com`) non ricevono
  email vere: restano solo in `/mail/`. Così gli account di prova non producono email respinte.
- I link nelle email puntano a `SITE_URL`. Con `http://localhost:8080` si aprono solo sul PC che
  ospita il sito, non dal telefono.
- Gmail limita gli invii di un account personale (circa 500 al giorno). Oltre il limite, l'avviso di
  un evento con molti clienti risulta partito solo in parte.
- Se il server vero rifiuta un invio, il sistema riprova tre volte in circa tre minuti. La copia in
  `/mail/` c'è comunque, quindi vederla lì non prova che quella vera sia arrivata. L'acquisto resta
  valido.
- Per spegnere le email vere: togli le righe da `.env` e rilancia `docker compose up -d`.
