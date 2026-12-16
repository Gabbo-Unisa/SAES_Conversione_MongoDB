import { randomUUID } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { EVENT_EVENTS } from '@eventflow/event-contracts';
import { runTransaction } from '@eventflow/mongo';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import { requireManager } from '../access';
import { categoriesById, claimActiveCategory } from '../categories/category.service';
import { collections, inSession, type EventDocument } from '../collections';
import { DEFAULT_MAXIMUM_PRICE_MINOR } from '../config';
import { requestSaleChange } from '../publication/change';
import { announceEvent } from './announce';
import {
  configurationSchema,
  partialConfigurationSchema,
  splitConfiguration,
  storedView,
  type SeatLayout,
} from './configuration';
import { eventDetail, eventView, stateOf } from './view';

const EVENT_LIST_LIMIT = 500;
const VENUE_LIST_LIMIT = 50;

export type DraftInput = {
  title: string;
  description: string;
  /** Assente: la categoria resta com'è. null: nessuna categoria (bozza incompleta). */
  categoryId?: string | null | undefined;
};

/** L'evento di un organizzatore. Quello di un altro organizzatore risulta «non trovato». */
export async function ownEvent(
  db: Db,
  organizerId: string,
  id: string,
  session?: ClientSession,
): Promise<EventDocument> {
  const event = await collections(db).events.findOne({ _id: id, organizerId }, inSession(session));
  if (!event) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
  return event;
}

/**
 * Dopo la pubblicazione Reservation ha una copia di titolo, luogo, date, posti e prezzi: cambiarli
 * passa da lei (requestSaleChange). Mentre prepara i posti bisogna aspettare; se li rifiuta, l'evento
 * torna modificabile come una bozza.
 */
const isOnSale = ({ publication }: EventDocument) => publication?.state === 'PUBLISHED';
function assertNotProvisioning({ publication }: EventDocument) {
  if (publication?.state === 'PROVISIONING')
    throw new ApiError(
      409,
      'SALE_FROZEN',
      'La pubblicazione è in corso. Aspetta che i posti siano pronti e riprova.',
    );
}

/** UC-EVT-02, flusso 2a: un evento concluso si può solo consultare. */
export function assertNotEnded(event: EventDocument, now: Date) {
  if (stateOf(event, now) === 'CONCLUSO')
    throw new ApiError(
      409,
      'EVENT_ENDED',
      'L’evento è concluso: i suoi dati si possono solo consultare.',
    );
}

/** Creazione e modifica degli eventi di un organizzatore (UC-EVT-01, UC-EVT-02, UC-EVT-03). */
export class DraftService {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly maximumPriceMinor = DEFAULT_MAXIMUM_PRICE_MINOR,
  ) {}

  async list(actor: UserIdentity, organizerId: string) {
    requireManager(actor, organizerId);
    const events = await collections(this.db)
      .events.find({ organizerId })
      .sort({ createdAt: -1, _id: 1 })
      .limit(EVENT_LIST_LIMIT)
      .toArray();
    const categories = await categoriesById(
      this.db,
      events.map((event) => event.categoryId),
    );
    const now = new Date();
    return {
      events: events.map((event) => eventView(event, categories.get(event.categoryId ?? ''), now)),
    };
  }

  async get(actor: UserIdentity, organizerId: string, id: string) {
    requireManager(actor, organizerId);
    return this.detail(await ownEvent(this.db, organizerId, id));
  }

  /** UC-EVT-01, flusso 3b: i luoghi già usati, dal più recente, per precompilare il modulo. */
  async venues(actor: UserIdentity, organizerId: string) {
    requireManager(actor, organizerId);
    const venues = await collections(this.db)
      .events.aggregate<{
        _id: Record<'name' | 'city' | 'address' | 'timeZone', string>;
        sourceEventId: string;
      }>([
        { $match: { organizerId, configuration: { $ne: null } } },
        { $sort: { updatedAt: -1, _id: 1 } },
        {
          $group: {
            _id: {
              name: '$configuration.venueName',
              city: '$configuration.city',
              address: '$configuration.address',
              timeZone: '$configuration.timeZone',
            },
            lastUsed: { $max: '$updatedAt' },
            // L'evento più recente in quel luogo: da lì si copia la mappa dei posti (UC-EVT-05, 3a).
            sourceEventId: { $first: '$_id' },
          },
        },
        { $sort: { lastUsed: -1, _id: 1 } },
        { $limit: VENUE_LIST_LIMIT },
      ])
      .toArray();
    return { venues: venues.map(({ _id, sourceEventId }) => ({ ..._id, sourceEventId })) };
  }

  async create(actor: UserIdentity, organizerId: string, input: DraftInput) {
    requireManager(actor, organizerId);
    const now = new Date();
    const event: EventDocument = {
      _id: randomUUID(),
      organizerId,
      title: input.title,
      description: input.description,
      categoryId: input.categoryId ?? null,
      coverId: null,
      configuration: null,
      revision: 0,
      announcedVersion: 1,
      publication: null,
      listing: null,
      createdAt: now,
      updatedAt: now,
    };
    await runTransaction(this.client, async (session) => {
      if (event.categoryId) await claimActiveCategory(this.db, session, event.categoryId);
      await collections(this.db).events.insertOne(event, { session });
      await announceEvent(this.db, session, event, EVENT_EVENTS.created);
    });
    return this.detail(event);
  }

  /**
   * Titolo, descrizione e categoria di evento. Con l'evento in corso si cambia solo la descrizione
   * (flusso 2b). Se l'evento è in vendita il titolo nuovo vale con la risposta di Reservation.
   */
  async update(actor: UserIdentity, organizerId: string, id: string, input: DraftInput) {
    requireManager(actor, organizerId);
    const updated = await runTransaction(this.client, async (session) => {
      const event = await ownEvent(this.db, organizerId, id, session);
      const now = new Date();
      assertNotEnded(event, now);
      const categoryId = input.categoryId === undefined ? event.categoryId : input.categoryId;
      if (
        stateOf(event, now) === 'IN_CORSO' &&
        (input.title !== event.title || categoryId !== event.categoryId)
      )
        throw new ApiError(
          409,
          'EVENT_STARTED',
          'L’evento è in corso: puoi cambiare solo la descrizione e la locandina.',
        );
      const renamed = input.title !== event.title;
      if (renamed) assertNotProvisioning(event);
      if (event.publication && event.publication.state !== 'FAILED')
        this.assertComplete(input.description, categoryId);
      // La categoria già assegnata si può conservare anche se è stata disattivata; una nuova no.
      if (categoryId && categoryId !== event.categoryId)
        await claimActiveCategory(this.db, session, categoryId);
      return this.save(session, event, {
        description: input.description,
        categoryId,
        ...(renamed && isOnSale(event)
          ? await this.rename(session, event, input.title, now)
          : { title: input.title }),
      });
    });
    return this.detail(updated);
  }

  /** Il titolo di un evento in vendita: il resto della vendita resta uguale. */
  private async rename(session: ClientSession, event: EventDocument, title: string, now: Date) {
    const stored = await collections(this.db).layouts.findOne({ _id: event._id }, { session });
    if (!event.configuration || !stored) throw new Error('Evento in vendita senza posti');
    const configuration = {
      ...storedView(event.configuration),
      ...(stored.layout ? { layout: stored.layout } : {}),
    };
    return requestSaleChange(this.db, session, event, title, configuration, now);
  }

  /**
   * Luogo, date, categorie di biglietto e posti (UC-EVT-01, UC-EVT-03). In bozza si salvano subito;
   * se l'evento è in vendita la modifica vale quando Reservation l'ha controllata (UC-EVT-02).
   */
  async configure(
    actor: UserIdentity,
    organizerId: string,
    id: string,
    revision: number,
    input: unknown,
  ) {
    requireManager(actor, organizerId);
    const configuration = parseInput(configurationSchema, input);
    if (configuration.categories.some((category) => category.priceMinor > this.maximumPriceMinor))
      throw new ApiError(422, 'PRICE_LIMIT', 'Il prezzo supera il limite ammesso.', {
        categories: [`Al massimo ${this.maximumPriceMinor} centesimi di euro.`],
      });
    const { stored, layout } = splitConfiguration(configuration);
    const updated = await runTransaction(this.client, async (session) => {
      const event = await ownEvent(this.db, organizerId, id, session);
      const now = new Date();
      assertNotEnded(event, now);
      assertNotProvisioning(event);
      if (event.revision !== revision)
        throw new ApiError(
          409,
          'DRAFT_CHANGED',
          'L’evento è già stato modificato. Ricarica la pagina e ripeti le modifiche.',
        );
      if (isOnSale(event))
        return this.save(
          session,
          event,
          await requestSaleChange(this.db, session, event, event.title, configuration, now),
        );
      await collections(this.db).layouts.replaceOne(
        { _id: id },
        { layout: layout ?? null },
        { session, upsert: true },
      );
      return this.save(session, event, { configuration: stored, draftConfiguration: null });
    });
    return this.detail(updated, isOnSale(updated) ? undefined : (layout ?? null));
  }

  /**
   * Bozza incompleta di luogo, date e categorie (UC-EVT-01, flusso 3a): si salva quello che c'è,
   * dopo aver controllato i dati presenti. Serve solo finché l'evento non ha la configurazione
   * completa: per pubblicare quella è necessaria (UC-EVT-04).
   */
  async configureDraft(
    actor: UserIdentity,
    organizerId: string,
    id: string,
    revision: number,
    input: unknown,
  ) {
    requireManager(actor, organizerId);
    const draft = parseInput(partialConfigurationSchema, input);
    if (draft.categories?.some((category) => category.priceMinor > this.maximumPriceMinor))
      throw new ApiError(422, 'PRICE_LIMIT', 'Il prezzo supera il limite ammesso.', {
        categories: [`Al massimo ${this.maximumPriceMinor} centesimi di euro.`],
      });
    const updated = await runTransaction(this.client, async (session) => {
      const event = await ownEvent(this.db, organizerId, id, session);
      assertNotEnded(event, new Date());
      assertNotProvisioning(event);
      if (event.revision !== revision)
        throw new ApiError(
          409,
          'DRAFT_CHANGED',
          'L’evento è già stato modificato. Ricarica la pagina e ripeti le modifiche.',
        );
      if (event.publication && event.publication.state !== 'FAILED')
        throw new ApiError(
          409,
          'EVENT_PUBLISHED',
          'L’evento è già pubblicato: le modifiche si salvano con tutti i dati compilati.',
        );
      // Con tutti i dati già salvati la bozza parziale li cancellerebbe: si usa il modulo completo.
      if (event.configuration)
        throw new ApiError(
          409,
          'EVENT_CONFIGURED',
          'L’evento ha già tutti i dati: salva le modifiche con il modulo completo.',
        );
      return this.save(session, event, { draftConfiguration: draft });
    });
    return this.detail(updated);
  }

  /** Salva le modifiche e le annuncia agli altri servizi, nella stessa transazione. */
  private async save(session: ClientSession, event: EventDocument, fields: Partial<EventDocument>) {
    const updated = await collections(this.db).events.findOneAndUpdate(
      { _id: event._id },
      { $set: { ...fields, updatedAt: new Date() }, $inc: { revision: 1, announcedVersion: 1 } },
      { session, returnDocument: 'after' },
    );
    if (!updated) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
    await announceEvent(this.db, session, updated, EVENT_EVENTS.updated);
    return updated;
  }

  /** UC-EVT-02, eccezione 4b: un evento pubblicato conserva i dati obbligatori. */
  private assertComplete(description: string, categoryId: string | null) {
    const fields = {
      ...(description ? {} : { description: ['Serve una descrizione.'] }),
      ...(categoryId ? {} : { categoryId: ['Serve una categoria.'] }),
    };
    if (Object.keys(fields).length)
      throw new ApiError(
        422,
        'EVENT_INCOMPLETE',
        'Un evento pubblicato deve avere sempre descrizione e categoria.',
        fields,
      );
  }

  private async detail(event: EventDocument, known?: SeatLayout | null) {
    const [categories, stored] = await Promise.all([
      categoriesById(this.db, [event.categoryId]),
      known !== undefined || !event.configuration
        ? null
        : collections(this.db).layouts.findOne({ _id: event._id }),
    ]);
    return eventDetail(
      event,
      categories.get(event.categoryId ?? ''),
      known !== undefined ? known : stored?.layout,
      new Date(),
    );
  }
}
