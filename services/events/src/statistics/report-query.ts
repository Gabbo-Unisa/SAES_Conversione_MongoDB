import type { Db, MongoClient } from 'mongodb';
import { collections } from '../collections';

export type StatisticsMetrics = {
  capacity: number;
  soldSeats: number;
  heldSeats: number;
  availableSeats: number;
  confirmedOrders: number;
  revenueMinor: number;
  paidMinor: number;
  refundedMinor: number;
};
type StatisticsScope = {
  organizerId: string;
  eventId: string | undefined;
  now: Date;
  start: Date;
  until: Date;
  page: number;
  pageSize: number;
};
type OrderTotals = Pick<
  StatisticsMetrics,
  'soldSeats' | 'heldSeats' | 'confirmedOrders' | 'revenueMinor'
> & { _id: string; updatedAt: Date };
type PaymentTotals = Pick<StatisticsMetrics, 'paidMinor' | 'refundedMinor'> & {
  _id: string;
  updatedAt: Date;
};

const SOLD = ['CONFIRMED', 'REFUNDED'];
const metricNames = [
  'capacity',
  'soldSeats',
  'heldSeats',
  'availableSeats',
  'confirmedOrders',
  'revenueMinor',
  'paidMinor',
  'refundedMinor',
] as const satisfies (keyof StatisticsMetrics)[];

const latest = (dates: (Date | null | undefined)[]) =>
  dates.reduce<Date | null>((max, date) => (date && (!max || date > max) ? date : max), null);

/**
 * Le tre letture usano una sessione «snapshot»: vedono tutte lo stesso istante del database, quindi
 * i totali e il grafico giornaliero coincidono anche se nel frattempo arrivano nuovi ordini.
 */
export async function readStatistics(db: Db, client: MongoClient, scope: StatisticsScope) {
  return client.withSession({ snapshot: true }, async (session) => {
    const { organizerId, eventId, now, start, until, page, pageSize } = scope;
    const { events, salesOrders } = collections(db);
    const published = await events
      .find(
        {
          organizerId,
          'publication.state': 'PUBLISHED',
          ...(eventId ? { _id: eventId } : {}),
        },
        {
          session,
          projection: { title: 1, 'configuration.startsAt': 1, 'listing.capacity': 1 },
        },
      )
      .sort({ 'configuration.startsAt': -1, _id: 1 })
      .toArray();
    const orders = { organizerId, ...(eventId ? { eventId } : {}) };
    const within = (field: string) => ({
      $and: [{ $gte: [field, start] }, { $lt: [field, until] }],
    });
    const sold = { $and: [{ $in: ['$state', SOLD] }, ...within('$confirmedAt').$and] };
    const sumIf = (condition: object, value: string | number) => ({
      $sum: { $cond: [condition, value, 0] },
    });
    const orderTotals = await salesOrders
      .aggregate<OrderTotals>(
        [
          { $match: orders },
          {
            $group: {
              _id: '$eventId',
              soldSeats: sumIf({ $eq: ['$state', 'CONFIRMED'] }, '$seatCount'),
              heldSeats: sumIf(
                { $and: [{ $eq: ['$state', 'HELD'] }, { $gt: ['$expiresAt', now] }] },
                '$seatCount',
              ),
              confirmedOrders: sumIf(sold, 1),
              revenueMinor: sumIf(sold, '$totalMinor'),
              updatedAt: { $max: '$updatedAt' },
            },
          },
        ],
        { session },
      )
      .toArray();
    // Contano solo i pagamenti con importo e valuta dell'ordine, e i rimborsi di quei pagamenti.
    const paymentTotals = await salesOrders
      .aggregate<PaymentTotals>(
        [
          { $match: orders },
          {
            $lookup: {
              from: 'sales_payments',
              localField: '_id',
              foreignField: 'orderId',
              as: 'payment',
            },
          },
          { $unwind: '$payment' },
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$payment.amountMinor', '$totalMinor'] },
                  { $eq: ['$payment.currency', '$currency'] },
                ],
              },
            },
          },
          {
            $lookup: {
              from: 'sales_refunds',
              let: { orderId: '$_id', provider: '$payment.providerPaymentId' },
              localField: 'payment._id',
              foreignField: 'attemptId',
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $and: [
                        { $eq: ['$orderId', '$$orderId'] },
                        { $eq: ['$providerPaymentId', '$$provider'] },
                      ],
                    },
                  },
                },
              ],
              as: 'refund',
            },
          },
          { $set: { refund: { $first: '$refund' } } },
          {
            $group: {
              _id: '$eventId',
              paidMinor: sumIf(within('$payment.verifiedAt'), '$payment.amountMinor'),
              refundedMinor: sumIf(within('$refund.completedAt'), '$payment.amountMinor'),
              updatedAt: { $max: { $max: ['$payment.updatedAt', '$refund.updatedAt'] } },
            },
          },
        ],
        { session },
      )
      .toArray();
    const daily = await salesOrders
      .aggregate<{ date: string; confirmedOrders: number; revenueMinor: number }>(
        [
          { $match: { ...orders, state: { $in: SOLD }, confirmedAt: { $gte: start, $lt: until } } },
          {
            $group: {
              _id: { $dateToString: { date: '$confirmedAt', format: '%Y-%m-%d' } },
              confirmedOrders: { $sum: 1 },
              revenueMinor: { $sum: '$totalMinor' },
            },
          },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, date: '$_id', confirmedOrders: 1, revenueMinor: 1 } },
        ],
        { session },
      )
      .toArray();

    const orderOf = new Map(orderTotals.map((row) => [row._id, row]));
    const paymentOf = new Map(paymentTotals.map((row) => [row._id, row]));
    const rows = published.map((event) => {
      if (!event.configuration || !event.listing)
        throw new Error(`Evento pubblicato senza dati: ${event._id}`);
      const order = orderOf.get(event._id),
        payment = paymentOf.get(event._id);
      const { capacity } = event.listing;
      const soldSeats = order?.soldSeats ?? 0,
        heldSeats = order?.heldSeats ?? 0;
      return {
        id: event._id,
        title: event.title,
        startsAt: event.configuration.startsAt,
        capacity,
        soldSeats,
        heldSeats,
        availableSeats: Math.max(0, capacity - soldSeats - heldSeats),
        confirmedOrders: order?.confirmedOrders ?? 0,
        revenueMinor: order?.revenueMinor ?? 0,
        paidMinor: payment?.paidMinor ?? 0,
        refundedMinor: payment?.refundedMinor ?? 0,
        updatedAt: latest([order?.updatedAt, payment?.updatedAt]),
      };
    });
    const totals = Object.fromEntries(
      metricNames.map((name) => [name, rows.reduce((sum, row) => sum + row[name], 0)]),
    ) as StatisticsMetrics;
    return {
      summary: {
        ...totals,
        total: rows.length,
        updatedAt: latest(rows.map((row) => row.updatedAt)),
      },
      rows: rows.slice((page - 1) * pageSize, page * pageSize),
      daily,
    };
  });
}
