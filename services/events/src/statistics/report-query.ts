import type { Db, MongoClient } from 'mongodb';
import { collections } from '../collections';

export type StatisticsMetrics = {
  /** Posti dell'evento, venduti finora e rimasti: non dipendono dal periodo. */
  capacity: number;
  soldSeats: number;
  availableSeats: number;
  /** Vendite con il pagamento confermato nel periodo scelto. */
  orders: number;
  tickets: number;
  revenueMinor: number;
  commissionMinor: number;
  netMinor: number;
};
type StatisticsScope = {
  organizerId: string;
  eventId: string | undefined;
  start: Date;
  until: Date;
  page: number;
  pageSize: number;
};
type SalesTotals = Omit<StatisticsMetrics, 'capacity' | 'availableSeats'> & {
  _id: string;
  updatedAt: Date;
};

const metricNames = [
  'capacity',
  'soldSeats',
  'availableSeats',
  'orders',
  'tickets',
  'revenueMinor',
  'commissionMinor',
  'netMinor',
] as const satisfies (keyof StatisticsMetrics)[];

const latest = (dates: (Date | null | undefined)[]) =>
  dates.reduce<Date | null>((max, date) => (date && (!max || date > max) ? date : max), null);

/**
 * Le tre letture usano una sessione «snapshot»: vedono tutte lo stesso istante del database, quindi
 * i totali e il grafico giornaliero coincidono anche se nel frattempo arrivano nuovi ordini.
 */
export async function readStatistics(db: Db, client: MongoClient, scope: StatisticsScope) {
  return client.withSession({ snapshot: true }, async (session) => {
    const { organizerId, eventId, start, until, page, pageSize } = scope;
    const { events, completedOrders } = collections(db);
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
    const ofOrganizer = { organizerId, ...(eventId ? { eventId } : {}) };
    const within = { $and: [{ $gte: ['$paidAt', start] }, { $lt: ['$paidAt', until] }] };
    const inPeriod = (value: string | number) => ({ $sum: { $cond: [within, value, 0] } });
    const sales = await completedOrders
      .aggregate<SalesTotals>(
        [
          { $match: ofOrganizer },
          {
            $group: {
              _id: '$eventId',
              soldSeats: { $sum: '$ticketCount' },
              orders: inPeriod(1),
              tickets: inPeriod('$ticketCount'),
              revenueMinor: inPeriod('$totalMinor'),
              commissionMinor: inPeriod('$commissionMinor'),
              netMinor: inPeriod('$netMinor'),
              updatedAt: { $max: '$recordedAt' },
            },
          },
        ],
        { session },
      )
      .toArray();
    const daily = await completedOrders
      .aggregate<{ date: string; orders: number; revenueMinor: number }>(
        [
          { $match: { ...ofOrganizer, paidAt: { $gte: start, $lt: until } } },
          {
            $group: {
              _id: { $dateToString: { date: '$paidAt', format: '%Y-%m-%d' } },
              orders: { $sum: 1 },
              revenueMinor: { $sum: '$totalMinor' },
            },
          },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, date: '$_id', orders: 1, revenueMinor: 1 } },
        ],
        { session },
      )
      .toArray();

    const salesOf = new Map(sales.map((row) => [row._id, row]));
    const rows = published.map((event) => {
      if (!event.configuration || !event.listing)
        throw new Error(`Evento pubblicato senza dati: ${event._id}`);
      const sold = salesOf.get(event._id);
      const { capacity } = event.listing;
      const soldSeats = sold?.soldSeats ?? 0;
      return {
        id: event._id,
        title: event.title,
        startsAt: event.configuration.startsAt,
        capacity,
        soldSeats,
        availableSeats: Math.max(0, capacity - soldSeats),
        orders: sold?.orders ?? 0,
        tickets: sold?.tickets ?? 0,
        revenueMinor: sold?.revenueMinor ?? 0,
        commissionMinor: sold?.commissionMinor ?? 0,
        netMinor: sold?.netMinor ?? 0,
        updatedAt: sold?.updatedAt ?? null,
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
