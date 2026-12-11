import { randomUUID } from 'node:crypto';
import { Binary, type Db, type MongoClient } from 'mongodb';
import {
  orderConfirmedSchema,
  realtimeInvalidation,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { enqueue, firstDelivery, runTransaction } from '@eventflow/mongo';
import { currentTraceparent } from '@eventflow/telemetry';
import { collections, type TicketDocument } from './collections';
import type { QrCredentials } from './qr-credentials';

/**
 * Emette i biglietti di un ordine pagato (OrderConfirmed.v1): uno per posto, con il suo QR. Tutto
 * in una transazione: biglietti, email da inviare e avviso in tempo reale al cliente.
 */
export class IssueTickets {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly credentials: QrCredentials,
  ) {}

  async handle(event: EventEnvelope) {
    const parsed = orderConfirmedSchema.safeParse(event.data);
    if (
      event.producer !== 'booking' ||
      event.eventType !== 'OrderConfirmed.v1' ||
      !parsed.success ||
      parsed.data.orderId !== event.aggregateId
    )
      throw new PermanentMessageError('Conferma dell’ordine non valida');

    const { orderId, buyerSubject, saleId, organizationId, items } = parsed.data;
    if (new Set(items.map(({ seatId }) => seatId)).size !== items.length)
      throw new PermanentMessageError('Posti ripetuti nella conferma dell’ordine');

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
            eventId: saleId,
            organizerId: organizationId,
            buyerSubject,
            seatId,
            row,
            number,
            sectorName: sectorName ?? '',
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
        realtimeInvalidation('tickets', { scope: 'order', id: orderId }),
      );
    });
  }
}
