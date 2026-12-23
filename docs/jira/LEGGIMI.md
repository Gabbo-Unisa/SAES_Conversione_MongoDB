# Portare il backlog in Jira

> **Già fatto il 23/12/2026: non importate questi file.** Le carte sono state aggiornate direttamente in Jira, senza
> passare dall'importazione. Sono a posto anche gli sprint, i tre sotto-task spostati e le etichette vecchie, cioè tutta
> la sezione 4. Importare adesso creerebbe carte doppie. Le istruzioni qui sotto restano solo come traccia.

Questi file portano in Jira quello che c'è scritto in [BACKLOG.md](../BACKLOG.md). Sono due, da importare in quest'ordine:

| File | Carte aggiornate | Carte nuove | A che cosa serve |
|---|---|---|---|
| `1-prova.csv` | 10 | 1 | Provare l'importazione su US-14 e US-36 |
| `2-tutto-il-resto.csv` | 211 | 27 | Tutte le altre |

Cambiano titolo, testo, responsabile, date, stima, priorità ed etichette. Lo stato delle carte non è nei file.

## Prima di cominciare

- **La divisione va approvata in quattro**, perché cambia il responsabile di 51 carte.
- **Serve un amministratore di Jira.** L'importazione normale crea solo carte nuove, quella da amministratore aggiorna
  anche quelle che ci sono già.
- **Fate un export nuovo e tenetelo da parte.** È la copia di sicurezza.
- **Se qualcuno ha cambiato delle carte dopo l'export del 22/12, fermatevi.** I file scrivono sopra testi, date e
  responsabili, quindi vanno prima rigenerati dal nuovo export.
- **Non salvate i file con Excel**, perché può cambiare date e accenti.

## 1. Importare la prova

1. Apri Impostazioni (l'ingranaggio) > System > External system import > Switch to the old experience > CSV.
2. Scegli `1-prova.csv`. La codifica è UTF-8 e il separatore è la virgola.
3. Scegli il progetto SAES, che esiste già. Come formato delle date scrivi `yyyy-MM-dd`.
4. Collega ogni colonna al suo campo:

| Colonna | Campo di Jira |
|---|---|
| Riepilogo | Summary |
| **Chiave di ticket** | **Issue key** (o Work item key) |
| ID ticket | Issue id (o Work item id) |
| Tipo ticket | Issue type (o Work type) |
| Principale | Parent |
| Priorità | Priority |
| ID assegnatario | Assignee |
| Data di inizio | Start date |
| Data di scadenza | Due date |
| Etichette | Labels |
| Stima originale | Original estimate |
| Story point estimate | Story point estimate |
| Descrizione | Description |

**La riga che conta di più è «Chiave di ticket».** Se non è collegata, Jira non aggiorna le carte: le crea doppie.

Se Jira propone di creare utenti nuovi, fermati: vuol dire che non ha riconosciuto i responsabili.

## 2. Controllare la prova

- US-14 ha quattro sotto-task. Il quarto, US-14.4, è nuovo.
- US-14 ha cinque criteri di accettazione.
- US-36 ha priorità High e le date dal 3 al 7 gennaio.
- Non ci sono carte doppie, e lo stato delle carte non è cambiato.

Se qualcosa non torna, non importare il secondo file: finora sono state toccate solo 11 carte.

## 3. Importare il resto

Ripeti gli stessi passi con `2-tutto-il-resto.csv`. **Importa ogni file una volta sola**: alla seconda le carte nuove
si creerebbero di nuovo.

## 4. Quello che resta da fare a mano

**Gli sprint.** Jira accetta solo il numero interno dello sprint, che nell'export non c'è. Quindi ogni carta ha
un'etichetta, e si spostano a gruppi. Nella ricerca avanzata scrivi:

```text
project = SAES AND type in (Story, Task) AND labels = sprint-1
```

Trova le carte che cominciano nello Sprint 1. Selezionale tutte e, con la modifica in blocco, imposta lo sprint. Poi
ripeti con `sprint-2` e `sprint-3`. I sotto-task seguono la loro carta.

| Sprint | Carte | Date |
|---|---|---|
| Sprint 1, base compresa | 34 | 23/12 – 02/01 |
| Sprint 2 | 10 | 03/01 – 07/01 |
| Sprint 3 | 6 | 08/01 – 12/01 |

Alla fine lo Sprint 4 resta vuoto e si può eliminare.

**Tre sotto-task cambiano carta.** Le guide di Jira non dicono se l'importazione sa spostarli, quindi il file cambia solo
il titolo:

| Sotto-task | Va sotto | Etichetta da togliere |
|---|---|---|
| SAES-183, ora US-13.4 | US-13 | `US-32` |
| SAES-159, ora US-22.5 | US-22 | `US-28`, `notifiche-report` |
| SAES-209, ora US-45.1 | US-45, che è nuova | `US-44` |

**Quattro carte cambiano priorità.** L'importazione aggiunge le etichette, ma non toglie quelle vecchie:

| Carta | Etichetta da togliere |
|---|---|
| SAES-199 (US-36) | `Should` |
| SAES-156 (US-28), SAES-120 (US-30), SAES-137 (US-31) | `Must` |

## Scelte da confermare

- **Le stime delle carte nuove sono una proposta**, come i 3 punti di US-45.
- **US-44.2 passa da 4 a 11 ore**, divise in tre sotto-task, perché le prove nel browser vanno riscritte.
- **Sei storie cambiano responsabile** (US-17, US-21, US-24, US-31, US-37 e US-41), perché quello di prima non ha più
  nessun task lì dentro.

## Da dove vengono queste istruzioni

- [Importare dati da un file CSV](https://support.atlassian.com/jira-cloud-administration/docs/import-data-from-a-csv-file/)
- [Tenere insieme carte e sotto-task](https://support.atlassian.com/jira/kb/keep-issue-parent-child-mapping-during-csv-import-to-jira-cloud/)
- [Lo sprint vuole un numero](https://support.atlassian.com/jira/kb/jira-csv-import-sprint-id-must-be-number/)
