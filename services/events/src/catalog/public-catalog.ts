import type { Db, Document, Filter } from 'mongodb';
import {
  MAX_SEARCH_FACETS,
  MAX_SEARCH_PAGE,
  searchPageSchema,
  searchQuerySchema,
  type SearchQuery,
} from '@eventflow/event-contracts';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import { categoriesById } from '../categories/category.service';
import { collections, type EventDocument } from '../collections';
import { organizerNames } from '../organizers/organizers';
import { contains, literal, publicDetail, publicFields, publicViews } from './public-view';
import type { PublishedEvent } from './public-view';

type Facet = { _id: string; count: number };
type SearchResult = {
  counts: { total: number; min: number; max: number }[];
  cities: Facet[];
  categories: Facet[];
  organizers: Facet[];
  events: PublishedEvent[];
};

const sortOrder = (sort: SearchQuery['sort']): Record<string, 1 | -1> => ({
  ...(sort === 'relevance' ? { titleMatch: -1 } : {}),
  ...(sort === 'price_asc' ? { 'listing.minPriceMinor': 1 } : {}),
  ...(sort === 'price_desc' ? { 'listing.minPriceMinor': -1 } : {}),
  'configuration.startsAt': 1,
  _id: 1,
});

/** Il catalogo pubblico: eventi Pubblicati e In corso, con ricerca e filtri (UC-CAT-01). */
export class PublicCatalog {
  constructor(private readonly db: Db) {}

  /**
   * Una sola aggregazione calcola elenco, totale e filtri disponibili, quindi tutto riguarda lo
   * stesso istante. Ogni elenco di filtri (città, categorie, organizzatori) tiene conto degli altri
   * filtri ma non del proprio: così si può passare da una città all'altra.
   */
  async search(input: unknown) {
    const query = parseInput(searchQuerySchema, input);
    const { q, from, to, minPriceMinor, maxPriceMinor, page, pageSize } = query;
    const now = new Date();
    const match: Filter<EventDocument> = {
      'publication.state': 'PUBLISHED',
      'configuration.endsAt': { $gt: now },
      ...(q
        ? {
            $or: [
              { title: contains(q) },
              { description: contains(q) },
              { 'configuration.venueName': contains(q) },
            ],
          }
        : {}),
      ...(from || to
        ? { 'listing.localDate': { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } }
        : {}),
      ...(minPriceMinor !== undefined || maxPriceMinor !== undefined
        ? {
            'listing.minPriceMinor': {
              ...(minPriceMinor !== undefined ? { $gte: minPriceMinor } : {}),
              ...(maxPriceMinor !== undefined ? { $lte: maxPriceMinor } : {}),
            },
          }
        : {}),
    };
    const own = {
      city: query.city
        ? { 'configuration.city': { $regex: `^${literal(query.city)}$`, $options: 'i' } }
        : {},
      category: query.categoryId ? { categoryId: query.categoryId } : {},
      organizer: query.organizerId ? { organizerId: query.organizerId } : {},
    };
    const facet = (filters: object, field: string): Document[] => [
      { $match: filters },
      { $group: { _id: field, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: MAX_SEARCH_FACETS },
    ];
    const selected = { ...own.city, ...own.category, ...own.organizer };
    const [result] = await collections(this.db)
      .events.aggregate<SearchResult>([
        { $match: match },
        {
          $project: {
            ...publicFields,
            titleMatch: q
              ? { $regexMatch: { input: '$title', regex: literal(q), options: 'i' } }
              : { $literal: false },
          },
        },
        {
          $facet: {
            counts: [
              { $match: selected },
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  min: { $min: '$listing.minPriceMinor' },
                  max: { $max: '$listing.minPriceMinor' },
                },
              },
            ],
            cities: facet({ ...own.category, ...own.organizer }, '$configuration.city'),
            categories: facet({ ...own.city, ...own.organizer }, '$categoryId'),
            organizers: facet({ ...own.city, ...own.category }, '$organizerId'),
            events: [
              { $match: selected },
              { $sort: sortOrder(query.sort) },
              { $skip: (page - 1) * pageSize },
              { $limit: pageSize },
            ],
          },
        },
      ])
      .toArray();
    if (!result) throw new Error('La ricerca non ha dato una risposta');
    const { total, min, max } = result.counts[0] ?? { total: 0, min: null, max: null };
    const [events, categories, organizerName] = await Promise.all([
      publicViews(this.db, result.events, now),
      categoriesById(
        this.db,
        result.categories.map((facet) => facet._id),
      ),
      organizerNames(
        this.db,
        result.organizers.map((facet) => facet._id),
      ),
    ]);
    return searchPageSchema.parse({
      events,
      total,
      page,
      pageSize,
      pages: Math.min(MAX_SEARCH_PAGE, Math.ceil(total / pageSize)),
      facets: {
        cities: result.cities.map(({ _id, count }) => ({ value: _id, count })),
        categories: result.categories.flatMap(({ _id, count }) => {
          const category = categories.get(_id);
          return category ? [{ id: _id, name: category.name, count }] : [];
        }),
        organizers: result.organizers.map(({ _id, count }) => ({
          id: _id,
          name: organizerName(_id),
          count,
        })),
        price: { min, max },
      },
    });
  }

  /** Il dettaglio resta consultabile anche dopo la fine, per esempio dai propri biglietti. */
  async get(id: string) {
    const event = await collections(this.db).events.findOne<PublishedEvent>(
      { _id: id, 'publication.state': 'PUBLISHED' },
      { projection: publicFields },
    );
    if (!event) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
    return publicDetail(this.db, event, new Date());
  }
}
