import { z } from 'zod';
import { EVENT_CURRENCY, eventState } from '@eventflow/event-contracts';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { collections, type EventDocument } from '../collections';
import { shareOf } from '../statistics/report-query';

const DAY_MS = 24 * 60 * 60 * 1_000;
/** Gli stati contati nei cruscotti: le bozze non ci sono (UC-REP-03). */
const states = ['PUBBLICATO', 'IN_CORSO', 'CONCLUSO'] as const;
type State = (typeof states)[number];

const organizerId = z.uuid().transform((value) => value.toLowerCase());
const range = { from: z.iso.date().optional(), to: z.iso.date().optional() };
const ordered = (query: { from?: string | undefined; to?: string | undefined }) =>
  !query.from || !query.to || query.from <= query.to;
const badRange = { message: 'La data di inizio deve venire prima di quella di fine.' };

const platformQuery = z
  .strictObject({
    organizerId: organizerId.optional(),
    // Uno o più stati: state=PUBBLICATO&state=CONCLUSO.
    state: z.union([z.enum(states), z.array(z.enum(states)).max(states.length)]).optional(),
    ...range,
  })
  .refine(ordered, badRange);
const salesQuery = z
  .strictObject({ organizerId: organizerId.optional(), ...range })
  .refine(ordered, badRange);

type Money = {
  orders: number;
  tickets: number;
  revenueMinor: number;
  commissionMinor: number;
  netMinor: number;
};
const noSales = (): Money => ({
  orders: 0,
  tickets: 0,
  revenueMinor: 0,
  commissionMinor: 0,
  netMinor: 0,
});
const add = (left: Money, right: Money): Money => ({
  orders: left.orders + right.orders,
  tickets: left.tickets + right.tickets,
  revenueMinor: left.revenueMinor + right.revenueMinor,
  commissionMinor: left.commissionMinor + right.commissionMinor,
  netMinor: left.netMinor + right.netMinor,
});

const stateOf = (event: EventDocument, now: Date) =>
  eventState(
    { status: 'PUBBLICATO', schedule: { startsAt: event.startsAt, endsAt: event.endsAt } },
    now,
  ) as State;

type Counted = { state: State; tickets: number; entries: number };
function totalsOf(rows: Counted[]) {
  const byState = { PUBBLICATO: 0, IN_CORSO: 0, CONCLUSO: 0 };
  for (const row of rows) byState[row.state]++;
  return {
    events: rows.length,
    eventsByState: byState,
    tickets: rows.reduce((sum, row) => sum + row.tickets, 0),
    entries: rows.reduce((sum, row) => sum + row.entries, 0),
  };
}

export class PlatformReports {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  /** Letture «snapshot»: totali e dettagli si riferiscono allo stesso istante del database. */
  private read<T>(work: (session: ClientSession) => Promise<T>) {
    return this.client.withSession({ snapshot: true }, work);
  }

  private async names(session: ClientSession) {
    const found = await collections(this.db).organizers.find({}, { session }).toArray();
    const names = new Map(found.map(({ _id, name }) => [_id, name]));
    // Il nome arriva da Identity con un messaggio: per qualche istante può mancare.
    return (id: string) => names.get(id) ?? 'Organizzatore';
  }

  private async sold(session: ClientSession, match: object) {
    const rows = await collections(this.db)
      .completedOrders.aggregate<Money & { _id: { organizerId: string; eventId: string } }>(
        [
          { $match: match },
          {
            $group: {
              _id: { organizerId: '$organizerId', eventId: '$eventId' },
              orders: { $sum: 1 },
              tickets: { $sum: '$ticketCount' },
              revenueMinor: { $sum: '$totalMinor' },
              commissionMinor: { $sum: '$commissionMinor' },
              netMinor: { $sum: '$netMinor' },
            },
          },
        ],
        { session },
      )
      .toArray();
    return rows.map(({ _id, ...money }) => ({ ..._id, money }));
  }

  private async entered(session: ClientSession, eventIds: string[]) {
    const rows = await collections(this.db)
      .entries.aggregate<{ _id: string; count: number }>(
        [
          { $match: { eventId: { $in: eventIds } } },
          { $group: { _id: '$eventId', count: { $sum: 1 } } },
        ],
        { session },
      )
      .toArray();
    return new Map(rows.map(({ _id, count }) => [_id, count]));
  }

  /** UC-REP-03: eventi per stato, biglietti venduti e ingressi, totali e per organizzatore. */
  platform(input: unknown) {
    const query = parseInput(platformQuery, input);
    const selected = new Set<State>(query.state ? [query.state].flat() : states);
    const now = new Date();
    return this.read(async (session) => {
      const found = await collections(this.db)
        .events.find(
          {
            ...(query.organizerId ? { organizerId: query.organizerId } : {}),
            ...(query.from || query.to
              ? {
                  localDate: {
                    ...(query.from ? { $gte: query.from } : {}),
                    ...(query.to ? { $lte: query.to } : {}),
                  },
                }
              : {}),
          },
          { session },
        )
        .sort({ startsAt: -1, _id: 1 })
        .toArray();
      const events = found
        .map((event) => ({ event, state: stateOf(event, now) }))
        .filter(({ state }) => selected.has(state));
      const ids = events.map(({ event }) => event._id);
      // Tutti i biglietti degli eventi scelti, quando sono stati comprati non conta.
      const sold = new Map(
        (await this.sold(session, { eventId: { $in: ids } })).map((row) => [
          row.eventId,
          row.money.tickets,
        ]),
      );
      const entries = await this.entered(session, ids);
      const rows = events.map(({ event, state }) => ({
        id: event._id,
        organizerId: event.organizerId,
        title: event.title,
        startsAt: event.startsAt.toISOString(),
        state,
        tickets: sold.get(event._id) ?? 0,
        entries: entries.get(event._id) ?? 0,
      }));
      const name = await this.names(session);
      const organizers = [...new Set(rows.map((row) => row.organizerId))]
        .map((id) => ({
          id,
          name: name(id),
          ...totalsOf(rows.filter((row) => row.organizerId === id)),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'it') || a.id.localeCompare(b.id));
      return {
        asOf: now.toISOString(),
        totals: totalsOf(rows),
        organizers,
        // UC-REP-03 4a: il dettaglio per evento, scelto un organizzatore.
        events: query.organizerId ? rows.map(({ organizerId: _, ...row }) => row) : null,
      };
    });
  }

  /** UC-REP-04: vendite lorde e commissioni, per periodo di acquisto. */
  sales(input: unknown) {
    const query = parseInput(salesQuery, input);
    const now = new Date();
    const paidAt = {
      ...(query.from ? { $gte: new Date(`${query.from}T00:00:00Z`) } : {}),
      ...(query.to ? { $lt: new Date(+new Date(`${query.to}T00:00:00Z`) + DAY_MS) } : {}),
    };
    const scope = query.organizerId ? { organizerId: query.organizerId } : {};
    return this.read(async (session) => {
      const events = await collections(this.db).events.find(scope, { session }).toArray();
      const known = new Set(events.map((event) => event._id));
      // Solo gli eventi conosciuti: totali, organizzatori ed eventi dicono la stessa cosa.
      const sold = (
        await this.sold(session, { ...scope, ...(query.from || query.to ? { paidAt } : {}) })
      ).filter((row) => known.has(row.eventId));
      const sum = (rows: typeof sold) =>
        rows.reduce((total, row) => add(total, row.money), noSales());
      const name = await this.names(session);
      const organizers = [...new Set(events.map((event) => event.organizerId))]
        .map((id) => ({
          id,
          name: name(id),
          ...sum(sold.filter((row) => row.organizerId === id)),
        }))
        .sort((a, b) => b.revenueMinor - a.revenueMinor || a.name.localeCompare(b.name, 'it'));
      const totals = sum(sold);
      // UC-REP-04 4a: gli eventi dell'organizzatore scelto, per vendite lorde decrescenti.
      const details = query.organizerId
        ? events
            .map((event) => {
              const money = sum(sold.filter((row) => row.eventId === event._id));
              return {
                id: event._id,
                title: event.title,
                share: shareOf(money.revenueMinor, totals.revenueMinor),
                ...money,
              };
            })
            .sort((a, b) => b.revenueMinor - a.revenueMinor || a.title.localeCompare(b.title, 'it'))
        : null;
      return {
        currency: EVENT_CURRENCY,
        asOf: now.toISOString(),
        totals,
        organizers,
        events: details,
      };
    });
  }

  /** UC-ADM-04, flusso 6a: i dati di vendita di un solo evento. */
  event(id: string) {
    return this.read(async (session) => {
      const event = await collections(this.db).events.findOne({ _id: id }, { session });
      if (!event)
        throw new ApiError(
          404,
          'NOT_FOUND',
          'Non ci sono ancora dati di vendita per questo evento: riprova tra poco.',
        );
      const sold = await this.sold(session, { eventId: id });
      const money = sold.reduce((total, row) => add(total, row.money), noSales());
      const entries = await this.entered(session, [id]);
      return {
        currency: EVENT_CURRENCY,
        eventId: id,
        entries: entries.get(id) ?? 0,
        ...money,
      };
    });
  }
}
