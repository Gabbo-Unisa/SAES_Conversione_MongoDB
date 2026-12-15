import type { ClientSession, Db } from 'mongodb';
import {
  message,
  messageData,
  ORDER_EVENTS,
  orderCancelledSchema,
  orderCompletedSchema,
  orderPaidSchema,
  realtimeInvalidation,
  type OrderCancelReason,
} from '@eventflow/event-contracts';
import { enqueue } from '@eventflow/mongo';
import { collections, type OrderDocument } from '../collections';

/**
 * Cambia un ordine letto in questa transazione e annuncia il cambiamento, tutto insieme: se la
 * transazione fallisce non resta né il nuovo stato né il messaggio.
 */
async function change(
  db: Db,
  session: ClientSession,
  order: OrderDocument,
  changes: Partial<OrderDocument>,
) {
  const changed: OrderDocument = { ...order, ...changes, version: order.version + 1 };
  const { modifiedCount } = await collections(db).orders.updateOne(
    { _id: order._id, version: order.version },
    { $set: { ...changes, version: changed.version } },
    { session },
  );
  if (modifiedCount !== 1) throw new Error('L’ordine è cambiato durante la transazione');
  // Il cliente vede subito il nuovo stato del suo ordine.
  await enqueue(db, session, realtimeInvalidation('orders', order._id));
  return changed;
}

/** In attesa → Pagato: registra data, importi e commissione (UC-ACQ-03, passo 7). */
export async function markPaid(
  db: Db,
  session: ClientSession,
  order: OrderDocument,
  payment: NonNullable<OrderDocument['payment']>,
  commission: NonNullable<OrderDocument['commission']>,
  now: Date,
) {
  const paid = await change(db, session, order, {
    state: 'PAGATO',
    paidAt: now,
    payment,
    commission,
  });
  await enqueue(
    db,
    session,
    message(
      'orders',
      ORDER_EVENTS.paid,
      order._id,
      paid.version,
      messageData(
        orderPaidSchema.parse({
          orderId: order._id,
          reservationId: order.reservationId,
          eventId: order.eventId,
          organizerId: order.organizerId,
          buyerSubject: order.buyerSubject,
          title: order.title,
          items: order.items,
          currency: order.currency,
          totalMinor: order.totalMinor,
          commissionBasisPoints: commission.basisPoints,
          commissionMinor: commission.commissionMinor,
          netMinor: commission.netMinor,
          paidAt: now.toISOString(),
          payment: { attemptId: payment.attemptId, providerPaymentId: payment.providerPaymentId },
        }),
      ),
    ),
  );
}

/** Pagato → Completato: i biglietti sono tutti pronti. Da qui l'ordine conta nei report. */
export async function markCompleted(
  db: Db,
  session: ClientSession,
  order: OrderDocument,
  now: Date,
) {
  if (!order.commission || !order.paidAt) throw new Error('Ordine pagato senza importi');
  const completed = await change(db, session, order, { state: 'COMPLETATO', completedAt: now });
  await enqueue(
    db,
    session,
    message(
      'orders',
      ORDER_EVENTS.completed,
      order._id,
      completed.version,
      orderCompletedSchema.parse({
        orderId: order._id,
        eventId: order.eventId,
        organizerId: order.organizerId,
        ticketCount: order.items.length,
        currency: order.currency,
        totalMinor: order.totalMinor,
        commissionBasisPoints: order.commission.basisPoints,
        commissionMinor: order.commission.commissionMinor,
        netMinor: order.commission.netMinor,
        paidAt: order.paidAt.toISOString(),
        completedAt: now.toISOString(),
      }),
    ),
  );
}

/** In attesa → Annullato. È definitivo: un pagamento arrivato dopo non riapre l'ordine. */
export async function markCancelled(
  db: Db,
  session: ClientSession,
  order: OrderDocument,
  reason: OrderCancelReason,
  now: Date,
) {
  const cancelled = await change(db, session, order, {
    state: 'ANNULLATO',
    cancelledAt: now,
    cancelReason: reason,
  });
  await enqueue(
    db,
    session,
    message(
      'orders',
      ORDER_EVENTS.cancelled,
      order._id,
      cancelled.version,
      orderCancelledSchema.parse({
        orderId: order._id,
        reservationId: order.reservationId,
        eventId: order.eventId,
        reason,
      }),
    ),
  );
  return cancelled;
}
