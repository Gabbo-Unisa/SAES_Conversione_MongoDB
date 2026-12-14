import { z } from 'zod';
import { EVENT_CURRENCY } from '@eventflow/event-contracts';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import type { Db, MongoClient } from 'mongodb';
import { requireManager } from '../access';
import { readStatistics, type StatisticsMetrics } from './report-query';

const UTC_DAY_MS = 24 * 60 * 60 * 1_000;
const DEFAULT_STATISTICS_DAYS = 30;
const MAX_STATISTICS_DAYS = 366;
const MAX_STATISTICS_PAGE = 1_000;
const MAX_STATISTICS_PAGE_SIZE = 50;
const DEFAULT_STATISTICS_PAGE_SIZE = 20;

const querySchema = z.strictObject({
  eventId: z
    .uuid()
    .transform((value) => value.toLowerCase())
    .optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(MAX_STATISTICS_PAGE).default(1),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_STATISTICS_PAGE_SIZE)
    .default(DEFAULT_STATISTICS_PAGE_SIZE),
});
type StatisticsQuery = z.infer<typeof querySchema>;

function safeNumber(value: number) {
  if (!Number.isSafeInteger(value))
    throw new ApiError(503, 'STATISTICS_TOO_LARGE', 'Restringi il periodo o scegli un evento.');
  return value;
}
function metrics(row: StatisticsMetrics): StatisticsMetrics {
  return {
    capacity: safeNumber(row.capacity),
    soldSeats: safeNumber(row.soldSeats),
    availableSeats: safeNumber(row.availableSeats),
    orders: safeNumber(row.orders),
    tickets: safeNumber(row.tickets),
    revenueMinor: safeNumber(row.revenueMinor),
    commissionMinor: safeNumber(row.commissionMinor),
    netMinor: safeNumber(row.netMinor),
  };
}

function reportPeriod(query: StatisticsQuery, now: Date) {
  const to = query.to ?? now.toISOString().slice(0, 10);
  const from =
    query.from ??
    new Date(+new Date(to) - (DEFAULT_STATISTICS_DAYS - 1) * UTC_DAY_MS).toISOString().slice(0, 10);
  const start = new Date(from + 'T00:00:00Z');
  const until = new Date(+new Date(to + 'T00:00:00Z') + UTC_DAY_MS);
  const days = (+until - +start) / UTC_DAY_MS;
  if (!Number.isFinite(days) || days < 1 || days > MAX_STATISTICS_DAYS)
    throw new ApiError(
      422,
      'INVALID_INPUT',
      `Scegli un periodo da 1 a ${MAX_STATISTICS_DAYS} giorni.`,
    );

  return { from, to, start, until, days };
}

function reportResponse(
  query: StatisticsQuery,
  { from, to, start, days }: ReturnType<typeof reportPeriod>,
  now: Date,
  { summary, rows, daily }: Awaited<ReturnType<typeof readStatistics>>,
) {
  const byDate = new Map(daily.map((row) => [row.date, row]));
  const series = Array.from({ length: days }, (_, i) => {
    const date = new Date(+start + i * UTC_DAY_MS).toISOString().slice(0, 10);
    const row = byDate.get(date);
    return {
      date,
      orders: safeNumber(row?.orders ?? 0),
      revenueMinor: safeNumber(row?.revenueMinor ?? 0),
    };
  });
  const { total } = summary;
  return {
    currency: EVENT_CURRENCY,
    from,
    to,
    asOf: now.toISOString(),
    lastUpdatedAt: summary.updatedAt?.toISOString() ?? null,
    totals: metrics(summary),
    events: rows.map((row) => ({
      id: row.id,
      title: row.title,
      startsAt: row.startsAt.toISOString(),
      updatedAt: row.updatedAt?.toISOString() ?? null,
      share: row.share,
      ...metrics(row),
    })),
    series,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pages: Math.ceil(total / query.pageSize),
  };
}

/** Dati di vendita degli eventi pubblicati di un organizzatore (UC-REP-02). */
export class StatisticsReport {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  async get(actor: UserIdentity, organizerId: string, input: unknown) {
    const query = parseInput(querySchema, input);
    requireManager(actor, organizerId);
    const now = new Date();
    const period = reportPeriod(query, now);
    const data = await readStatistics(this.db, this.client, {
      organizerId,
      eventId: query.eventId,
      start: period.start,
      until: period.until,
      page: query.page,
      pageSize: query.pageSize,
    });
    if (query.eventId && !data.summary.total)
      throw new ApiError(
        404,
        'NOT_FOUND',
        'Non ci sono dati per questo evento. Se l’hai appena pubblicato, riprova tra poco.',
      );
    return reportResponse(query, period, now, data);
  }
}
