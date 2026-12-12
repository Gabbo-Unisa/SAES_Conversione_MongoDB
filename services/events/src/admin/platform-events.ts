import type { Db, Filter } from 'mongodb';
import { z } from 'zod';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import { contains, publicDetail, publicFields, publicViews } from '../catalog/public-view';
import type { PublishedEvent } from '../catalog/public-view';
import { collections, type EventDocument } from '../collections';

const id = z.uuid().transform((value) => value.toLowerCase());
const querySchema = z
  .strictObject({
    q: z.string().trim().max(160).default(''),
    organizerId: id.optional(),
    categoryId: id.optional(),
    state: z.enum(['PUBBLICATO', 'IN_CORSO', 'CONCLUSO']).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    page: z.coerce.number().int().min(1).max(1_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ['to'],
    message: 'La data iniziale non può essere dopo quella finale.',
  });

/** Lo stato richiesto, come condizione su inizio e fine: gli stati automatici non sono salvati. */
function stateFilter(state: z.infer<typeof querySchema>['state'], now: Date) {
  switch (state) {
    case 'PUBBLICATO':
      return { 'configuration.startsAt': { $gt: now } };
    case 'IN_CORSO':
      return { 'configuration.startsAt': { $lte: now }, 'configuration.endsAt': { $gt: now } };
    case 'CONCLUSO':
      return { 'configuration.endsAt': { $lte: now } };
    default:
      return {};
  }
}

/** Gli eventi di tutti gli organizzatori, per l'amministratore (UC-ADM-04). Mai le bozze. */
export class PlatformEvents {
  constructor(private readonly db: Db) {}

  /** Passi 2-4: elenco, dal più recente per data, con filtri e ricerca nel titolo. */
  async search(input: unknown) {
    const { q, organizerId, categoryId, state, from, to, page, pageSize } = parseInput(
      querySchema,
      input,
    );
    const now = new Date();
    const filter: Filter<EventDocument> = {
      'publication.state': 'PUBLISHED',
      ...stateFilter(state, now),
      ...(organizerId ? { organizerId } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(q ? { title: contains(q) } : {}),
      ...(from || to
        ? { 'listing.localDate': { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } }
        : {}),
    };
    const { events } = collections(this.db);
    const [total, rows] = await Promise.all([
      events.countDocuments(filter),
      events
        .find<PublishedEvent>(filter, { projection: publicFields })
        .sort({ 'configuration.startsAt': -1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);
    return {
      events: await publicViews(this.db, rows, now),
      total,
      page,
      pageSize,
      pages: Math.ceil(total / pageSize),
    };
  }

  /** Passo 5: il dettaglio, in sola consultazione. */
  async get(eventId: string) {
    const event = await collections(this.db).events.findOne<PublishedEvent>(
      { _id: eventId, 'publication.state': 'PUBLISHED' },
      { projection: publicFields },
    );
    if (!event) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
    return publicDetail(this.db, event, new Date());
  }

  /** Quanti eventi ha pubblicato ogni organizzatore, per l'elenco degli organizzatori. */
  async counts() {
    const rows = await collections(this.db)
      .events.aggregate<{ _id: string; count: number }>([
        { $match: { 'publication.state': 'PUBLISHED' } },
        { $group: { _id: '$organizerId', count: { $sum: 1 } } },
      ])
      .toArray();
    return {
      organizations: rows.map(({ _id, count }) => ({
        organizationId: _id,
        publishedEvents: count,
      })),
    };
  }
}
