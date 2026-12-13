import type { OrderDocument } from '../collections';

/** L'ordine come lo vede chi ha comprato: senza commissione, ricavo e dati tecnici. */
export function orderView(order: OrderDocument, now: Date) {
  return {
    id: order._id,
    reservationId: order.reservationId,
    eventId: order.eventId,
    title: order.title,
    state: order.state,
    cancelReason: order.cancelReason,
    currency: order.currency,
    totalMinor: order.totalMinor,
    items: order.items,
    createdAt: order.createdAt.toISOString(),
    paymentDeadline: order.paymentDeadline.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
    completedAt: order.completedAt?.toISOString() ?? null,
    serverNow: now.toISOString(),
  };
}
