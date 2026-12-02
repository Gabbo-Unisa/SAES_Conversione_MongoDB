# Esempio guida: il nostro Ticket Service

Questo è il modello da seguire per costruire un microservizio partendo dal codice dei progetti sorgente. È uno schema da adattare, non codice finito.

## Cosa deve fare (dai casi d'uso)

- Emettere i biglietti con il QR dopo il pagamento dell'ordine.
- Mostrare e stampare i biglietti del cliente (UC-ACQ-05).
- Assegnare lo staff agli eventi (UC-STF-02).
- Mostrare allo staff gli eventi assegnati (UC-ACS-01).
- Verificare un biglietto e registrare l'ingresso (UC-ACS-02, UC-ACS-03).

## Struttura e provenienza dei file

```
services/ticket-service/
├─ prisma/schema.prisma          EventFlow + 2 tabelle nuove (assegnazioni, date evento)
├─ src/
│  ├─ issue-tickets.ts           EventFlow (issue.ts): ascolta "ordine.pagato" ed emette i biglietti
│  ├─ qr-credentials.ts          EventFlow, identico
│  ├─ check-in.ts                EventFlow, semplificato (vedi sotto)
│  ├─ check-in.controller.ts     EventFlow
│  ├─ my-tickets.controller.ts   EventFlow (controller.ts): "I miei biglietti"
│  ├─ printable-ticket.ts        Tadkira (boarding.service.ts): PDF con il QR
│  ├─ staff-assignment.ts        nuovo, con la logica presa da EventFlow (catalog/policy)
│  └─ event-snapshot.consumer.ts nuovo: copia di date e orari degli eventi
├─ test/                         test di EventFlow, adattati
└─ Dockerfile                    EventFlow
```

## Messaggi (RabbitMQ, exchange topic come nel Lab7)

Riceve:
- `ordine.pagato` da Order → emette i biglietti.
- `evento.pubblicato` ed `evento.modificato` da Event → aggiorna la copia di date e orari.
- `addetto.disattivato` da Identity → toglie le assegnazioni dell'addetto agli eventi non conclusi.

Pubblica:
- `biglietti.emessi` → Order mette l'ordine in Completato; Notification manda l'email.
- `ingresso.registrato` → Analytics e Review.

## Tabelle nuove o cambiate (schema indicativo)

```prisma
model StaffAssignment {        // preso da services/catalog di EventFlow
  staffId     String
  eventId     String @db.Uuid
  organizerId String @db.Uuid
  @@id([staffId, eventId])
}

model EventSnapshot {          // nuovo: copia di date e orari dall'Event Service
  eventId     String   @id @db.Uuid
  organizerId String   @db.Uuid
  startsAt    DateTime @db.Timestamptz(3)
  endsAt      DateTime @db.Timestamptz(3)
  timeZone    String
  status      String
}
```

Nel modello `Ticket` di EventFlow: `saleId` diventa `eventId`, `organizationId` diventa `organizerId`, e si aggiunge `usedBy` (codice dell'addetto che ha registrato l'ingresso).

## Il cuore: registrare un ingresso

Base: `services/tickets/src/check-in.ts` di EventFlow. Tolti check-in offline e rimborsi; aggiunti il controllo dell'assegnazione e la finestra di 120 minuti.

```ts
export class CheckInTicket {
  constructor(private readonly db: Database) {}

  async run(staffId: string, input: CheckInInput) {
    const { requestId, eventId } = input;
    const qrHash = sha256(input.credential);

    // Transazione: o va a buon fine tutto, o non cambia niente.
    return this.db.$transaction(async (tx) => {
      // 1. Recupero dell'esito (UC-ACS-03): richiesta già vista → stesso esito di prima.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${requestId}, 2))`;
      const previous = await tx.checkIn.findUnique({ where: { requestId } });
      if (previous)
        return { result: previous.result, admittedAt: previous.admittedAt, recovered: true };

      // 2. L'addetto deve essere ancora assegnato all'evento (UC-ACS-02).
      const assigned = await tx.staffAssignment.findUnique({
        where: { staffId_eventId: { staffId, eventId } },
      });
      if (!assigned) return this.record(tx, input, staffId, 'NOT_ASSIGNED');

      // 3. Finestra di ingresso: da 120 minuti prima dell'inizio fino alla fine.
      const event = await tx.eventSnapshot.findUniqueOrThrow({ where: { eventId } });
      const now = new Date();
      const opensAt = new Date(event.startsAt.getTime() - 120 * 60_000);
      if (now < opensAt || now >= event.endsAt)
        return this.record(tx, input, staffId, 'WINDOW_CLOSED');

      // 4. Blocco la riga del biglietto: un altro varco che lo scansiona ora aspetta.
      const [ticket] = await tx.$queryRaw<LockedTicket[]>`
        SELECT id, "eventId", "usedAt" FROM "Ticket" WHERE "qrHash" = ${qrHash} FOR UPDATE`;
      if (!ticket) return this.record(tx, input, staffId, 'INVALID_TICKET');
      if (ticket.eventId !== eventId) return this.record(tx, input, staffId, 'WRONG_EVENT');
      if (ticket.usedAt) return this.record(tx, input, staffId, 'ALREADY_USED', ticket.usedAt);

      // 5. Segno il biglietto come usato e salvo il messaggio "ingresso registrato".
      await tx.ticket.update({ where: { id: ticket.id }, data: { usedAt: now, usedBy: staffId } });
      await tx.outbox.create({
        data: newEnvelope('ingresso.registrato', { ticketId: ticket.id, eventId }),
      });
      return this.record(tx, input, staffId, 'ADMITTED', now);
    });
  }

  // Salva ogni esito, anche negativo: così un ritentativo trova sempre l'esito originale.
  private async record(
    tx: Prisma.TransactionClient,
    input: CheckInInput,
    staffId: string,
    result: CheckInResult,
    admittedAt: Date | null = null,
  ) {
    await tx.checkIn.create({
      data: { requestId: input.requestId, staffId, eventId: input.eventId, result, admittedAt },
    });
    return { result, admittedAt, recovered: false };
  }
}
```

Note:
- Il valore 120 va letto dalla configurazione (parametro "Anticipo di apertura dei varchi"), non scritto nel codice.
- L'originale di EventFlow prende l'ora dal database (`clock_timestamp()`) dopo aver bloccato la riga: è più preciso di `new Date()`. Valutare di tenere la versione originale.
- `newEnvelope` è una funzione di aiuto che crea il messaggio nel formato di `packages/event-contracts`.

## I tre punti da saper spiegare all'esame

- **Recupero dell'esito (punto 1).** Se la rete cade dopo la scansione, il telefono rimanda la stessa richiesta con lo stesso identificativo. Quindi riceve lo stesso esito, e l'ingresso non viene registrato due volte.
- **Blocco della riga (punto 4).** Se due varchi scansionano lo stesso biglietto nello stesso istante, il secondo aspetta che il primo finisca. Poi trova il biglietto già usato.
- **Outbox (punto 5).** Il messaggio viene salvato nella stessa transazione del biglietto, e un processo separato lo pubblica poi su RabbitMQ. Così il messaggio non si perde, anche se il servizio si ferma a metà.

## Una scelta di architettura da difendere

Nell'originale, l'assegnazione dello staff e la finestra di ingresso stanno nel servizio `catalog`, e il varco le chiede con una chiamata HTTP. Noi le teniamo dentro il Ticket Service, come nel diagramma. Quindi il varco funziona anche se l'Event Service è fermo: è un argomento a favore della disponibilità del sistema.
