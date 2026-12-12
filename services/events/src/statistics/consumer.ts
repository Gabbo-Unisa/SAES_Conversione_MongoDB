import { createHash } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import {
  orderRefundedSchema,
  orderStatisticsSchema,
  paymentSucceededSchema,
  refundOutcomeSchema,
  type EventEnvelope,
} from '@eventflow/event-contracts';
import { PermanentMessageError } from '@eventflow/messaging';
import { firstDelivery, isDuplicateKey, runTransaction } from '@eventflow/mongo';
import { collections, type SalesOrderDocument } from '../collections';

const invalid = () => new PermanentMessageError('Dato di vendita non valido o in contrasto');
const hash = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
type RefundFact = {
  operationId: string;
  orderId: string;
  attemptId: string;
  providerPaymentId: string;
};

/**
 * Raccoglie ordini, pagamenti e rimborsi dai messaggi di Booking e Payments, per i cruscotti
 * dell'organizzatore. Uscirà da Event con il passo 6, quando nascerà il servizio Analytics.
 */
export class StatisticsConsumer {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async handle(event: EventEnvelope) {
    try {
      await runTransaction(this.client, async (session) => {
        if (!(await firstDelivery(this.db, session, event.eventId))) return;
        switch (event.eventType) {
          case 'OrderStatisticsChanged.v1':
          case 'OrderRefunded.v1':
            return this.order(session, event);
          case 'PaymentSucceeded.v1':
          case 'PaymentStatisticsReplayed.v1':
            return this.payment(session, event);
          case 'RefundSucceeded.v1':
          case 'RefundStatisticsReplayed.v1':
            return this.refund(session, event);
          default:
            throw invalid();
        }
      });
    } catch (error) {
      // Lo stesso pagamento del provider assegnato a due ordini: il messaggio non può valere.
      if (isDuplicateKey(error)) throw invalid();
      throw error;
    }
  }

  private async order(session: ClientSession, event: EventEnvelope) {
    const refunded = event.eventType === 'OrderRefunded.v1';
    const parsed = refunded
      ? orderRefundedSchema.safeParse(event.data)
      : orderStatisticsSchema.safeParse(event.data);
    if (!parsed.success || event.producer !== 'booking') throw invalid();
    const value = parsed.data;
    const version = refunded ? 3 : value.state === 'HELD' ? 1 : 2;
    if (event.aggregateId !== value.orderId || event.aggregateVersion !== version) throw invalid();
    const { events, salesOrders } = collections(this.db);
    const known = await events.findOne(
      { _id: value.saleId, organizerId: value.organizationId },
      { session, projection: { _id: 1 } },
    );
    if (!known) throw invalid();
    if ('operationId' in value) await this.recordRefund(session, value, value.refundedAt);
    const { orderId, saleId, organizationId, state, seatCount, totalMinor, currency } = value;
    const { createdAt, expiresAt, confirmedAt } = value;
    const order: SalesOrderDocument = {
      _id: orderId,
      eventId: saleId,
      organizerId: organizationId,
      version,
      payloadHash: hash({
        orderId,
        saleId,
        organizationId,
        state,
        seatCount,
        totalMinor,
        currency,
        createdAt,
        expiresAt,
        confirmedAt,
      }),
      state,
      seatCount,
      totalMinor,
      currency,
      createdAt: new Date(createdAt),
      expiresAt: new Date(expiresAt),
      confirmedAt: confirmedAt ? new Date(confirmedAt) : null,
      updatedAt: new Date(),
    };
    const previous = await salesOrders.findOne({ _id: orderId }, { session });
    if (!previous) {
      await salesOrders.insertOne(order, { session });
      return;
    }
    if (previous.version > version) return;
    if (previous.version === version) {
      if (previous.payloadHash !== order.payloadHash) throw invalid();
      return;
    }
    // Tra una versione e l'altra cambia solo lo stato: evento, importo e date restano gli stessi.
    if (
      previous.eventId !== order.eventId ||
      previous.organizerId !== order.organizerId ||
      previous.seatCount !== order.seatCount ||
      previous.totalMinor !== order.totalMinor ||
      previous.currency !== order.currency ||
      +previous.createdAt !== +order.createdAt ||
      +previous.expiresAt !== +order.expiresAt ||
      (previous.confirmedAt && +previous.confirmedAt !== +(order.confirmedAt ?? 0))
    )
      throw invalid();
    await salesOrders.replaceOne({ _id: orderId }, order, { session });
  }

  private async payment(session: ClientSession, event: EventEnvelope) {
    const parsed = paymentSucceededSchema.safeParse(event.data);
    if (
      !parsed.success ||
      event.producer !== 'payments' ||
      event.aggregateId !== parsed.data.orderId
    )
      throw invalid();
    const { attemptId, orderId, providerPaymentId, amountMinor, currency, verifiedAt } =
      parsed.data;
    const payloadHash = hash({
      attemptId,
      orderId,
      providerPaymentId,
      amountMinor,
      currency,
      verifiedAt,
    });
    const { salesPayments } = collections(this.db);
    const previous = await salesPayments.findOne({ _id: attemptId }, { session });
    if (previous) {
      if (previous.payloadHash !== payloadHash) throw invalid();
      return;
    }
    await salesPayments.insertOne(
      {
        _id: attemptId,
        orderId,
        providerPaymentId,
        amountMinor,
        currency,
        verifiedAt: new Date(verifiedAt),
        payloadHash,
        updatedAt: new Date(),
      },
      { session },
    );
  }

  private async refund(session: ClientSession, event: EventEnvelope) {
    const parsed = refundOutcomeSchema.safeParse(event.data);
    if (
      !parsed.success ||
      event.producer !== 'payments' ||
      parsed.data.state !== 'SUCCEEDED' ||
      event.aggregateId !== parsed.data.orderId
    )
      throw invalid();
    await this.recordRefund(session, parsed.data, event.occurredAt);
  }

  private async recordRefund(session: ClientSession, fact: RefundFact, completedAt: string) {
    const { operationId, orderId, attemptId, providerPaymentId } = fact;
    const payloadHash = hash({ operationId, orderId, attemptId, providerPaymentId });
    const { salesRefunds } = collections(this.db);
    const previous = await salesRefunds.findOne({ _id: operationId }, { session });
    if (previous) {
      if (previous.payloadHash !== payloadHash) throw invalid();
      return;
    }
    await salesRefunds.insertOne(
      {
        _id: operationId,
        attemptId,
        orderId,
        providerPaymentId,
        completedAt: new Date(completedAt),
        payloadHash,
        updatedAt: new Date(),
      },
      { session },
    );
  }
}
