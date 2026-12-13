import { randomUUID } from 'node:crypto';
import { Binary, type Db, type MongoClient } from 'mongodb';
import {
  message,
  ORDER_EVENTS,
  orderPaidSchema,
  realtimeInvalidation,
  TICKET_EVENTS,
  ticketsIssuedSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { enqueue, firstDelivery, runTransaction } from '@eventflow/mongo';
import { currentTraceparent } from '@eventflow/telemetry';
import { collections, type TicketDocument } from './collections';
import type { QrCredentials } from './qr-credentials';

/**
 * Emette i biglietti di un ordine pagato (messaggio ordine.pagato): uno per posto, con il suo QR.
 * Tutto in una transazione: biglietti, email da inviare, annuncio a Order, che così porta l'ordine
 * a Completato, e avviso in tempo reale al cliente.
 */
export class IssueTickets {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly credentials: QrCredentials,
  ) {}

  async handle(event: EventEnvelope) {
    const parsed = orderPaidSchema.safeParse(event.data);
    if (
      event.producer !== 'orders' ||
      event.eventType !== ORDER_EVENTS.paid ||
      !parsed.success ||
      parsed.data.orderId !== event.aggregateId
    )
      throw new PermanentMessageError('Ordine pagato non valido');

    const { orderId, buyerSubject, eventId, organizerId, items } = parsed.data;
    if (new Set(items.map(({ seatId }) => seatId)).size !== items.length)
      throw new PermanentMessageError('Posti ripetuti nell’ordine');

    const { tickets, deliveries } = collections(this.db);
    await runTransaction(this.client, async (session) => {
      if (!(await firstDelivery(this.db, session, event.eventId))) return;
      // Lo stesso ordine arrivato con un altro messaggio tiene i biglietti già emessi.
      if (await tickets.findOne({ orderId }, { session, projection: { _id: 1 } })) return;
      const issuedAt = new Date();
      await tickets.insertMany(
        items.map(({ seatId, row, number, sectorName, categoryName }): TicketDocument => {
          const id = randomUUID();
          const qr = this.credentials.issue(id);
          return {
            _id: id,
            orderId,
            eventId,
            organizerId,
            buyerSubject,
            seatId,
            row,
            number,
            sectorName,
            categoryName,
            qrHash: qr.qrHash,
            qrKeyId: qr.qrKeyId,
            qrEncrypted: new Binary(qr.qrEncrypted),
            issuedAt,
            entry: null,
          };
        }),
        { session },
      );
      await deliveries.insertOne(
        {
          _id: orderId,
          state: 'PENDING',
          attempts: 0,
          nextRunAt: issuedAt,
          lease: null,
          traceparent: currentTraceparent() ?? event.traceparent ?? null,
          createdAt: issuedAt,
        },
        { session },
      );
      await enqueue(
        this.db,
        session,
        message(
          'tickets',
          TICKET_EVENTS.issued,
          orderId,
          1,
          ticketsIssuedSchema.parse({
            orderId,
            eventId,
            organizerId,
            ticketCount: items.length,
            issuedAt: issuedAt.toISOString(),
          }),
          event,
        ),
      );
      await enqueue(this.db, session, realtimeInvalidation('tickets', orderId));
    });
  }
}
