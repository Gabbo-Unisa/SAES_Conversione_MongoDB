import type { ClientSession, Db, MongoClient } from 'mongodb';
import { message } from '@eventflow/event-contracts';
import { enqueue, runTransaction } from '@eventflow/mongo';
import { ApiError, type UserIdentity } from '@eventflow/service-runtime';
import { requireManager } from '../access';
import { categoriesById, claimActiveCategory } from '../categories/category.service';
import { collections, type EventDocument, type PublicationFields } from '../collections';
import { storedView } from '../events/configuration';
import { assertNotEnded, ownEvent } from '../events/draft.service';
import { publicationView } from '../events/view';
import { checkPublication, type PublicationProblem } from './checks';

const draftChanged = () =>
  new ApiError(
    409,
    'DRAFT_CHANGED',
    'L’evento è cambiato dopo il riepilogo. Ricontrolla i dati e conferma di nuovo.',
  );

function incomplete(problems: PublicationProblem[]) {
  const fields: Record<string, string[]> = {};
  for (const { section, message } of problems) (fields[section] ??= []).push(message);
  return new ApiError(
    422,
    'EVENT_INCOMPLETE',
    `L’evento non si può ancora pubblicare. ${problems.map(({ message }) => message).join(' ')}`,
    fields,
  );
}

/**
 * Pubblicazione di un evento (UC-EVT-04). Il gestore vede prima un riepilogo (preview) e poi
 * conferma la revisione che ha visto (publish). La messa in vendita passa da Reservation, che crea
 * i posti: fino alla sua risposta l'evento è «in preparazione» e non compare nel catalogo.
 */
export class PublicationService {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  /** Passi 2 e 3: cosa manca, oppure il riepilogo da confermare. Non scrive nulla. */
  async preview(actor: UserIdentity, organizerId: string, eventId: string) {
    requireManager(actor, organizerId);
    const event = await ownEvent(this.db, organizerId, eventId);
    const { problems, sale, category } = await this.check(event);
    return {
      revision: event.revision,
      problems,
      summary:
        !problems.length && sale && event.configuration && category
          ? {
              title: event.title,
              description: event.description,
              categoryName: category.name,
              ...storedView(event.configuration),
              categories: storedView(event.configuration).categories.map((ticket) => ({
                ...ticket,
                seats: sale.listing.ticketCategories.find(({ id }) => id === ticket.id)?.seats ?? 0,
              })),
              capacity: sale.listing.capacity,
            }
          : null,
    };
  }

  /** Passi 4 e 5. Una richiesta ripetuta trova la pubblicazione già avviata e la restituisce. */
  async publish(actor: UserIdentity, organizerId: string, eventId: string, revision: number) {
    requireManager(actor, organizerId);
    const event = await ownEvent(this.db, organizerId, eventId);
    if (event.publication) return publicationView(event.publication);
    if (event.revision !== revision) throw draftChanged();
    // Il calcolo dei posti si fa prima della transazione. Resta valido perché la transazione
    // accetta solo la stessa revisione: ogni modifica, anche della mappa, la fa crescere.
    const { problems, sale } = await this.check(event);
    if (problems.length || !sale) throw incomplete(problems);
    const request = message('events', 'vendita.attivazione-richiesta', eventId, 1, sale.data);
    const publication: PublicationFields = {
      state: 'PROVISIONING',
      version: 1,
      attempt: 1,
      requestId: request.eventId,
      failureCode: null,
      snapshotHash: sale.snapshotHash,
      requestedAt: new Date(),
      publishedAt: null,
      desiredPaused: false,
      acknowledgedPaused: false,
      commandVersion: 0,
      acknowledgedVersion: 0,
    };
    const result = await runTransaction(this.client, async (session) => {
      const current = await ownEvent(this.db, organizerId, eventId, session);
      if (current.publication) return current.publication;
      if (current.revision !== revision) throw draftChanged();
      await this.claimCategory(session, current);
      await collections(this.db).events.updateOne(
        { _id: eventId },
        { $set: { publication, listing: sale.listing, updatedAt: new Date() } },
        { session },
      );
      await enqueue(this.db, session, request);
      return publication;
    });
    return publicationView(result);
  }

  /** Ripete una messa in vendita rifiutata. La stessa chiave non crea un secondo tentativo. */
  async retry(
    actor: UserIdentity,
    organizerId: string,
    eventId: string,
    expectedAttempt: number,
    idempotencyKey: string,
  ) {
    requireManager(actor, organizerId);
    const checked = await ownEvent(this.db, organizerId, eventId);
    const { problems, sale } = await this.check(checked);
    const result = await runTransaction(this.client, async (session) => {
      const { events, retries } = collections(this.db);
      const event = await ownEvent(this.db, organizerId, eventId, session);
      const { publication } = event;
      const previous = await retries.findOne({ _id: idempotencyKey }, { session });
      if (previous) {
        if (
          !publication ||
          previous.eventId !== eventId ||
          previous.attempt !== expectedAttempt + 1
        )
          throw new ApiError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'La chiave di ripetizione è già stata usata per un’altra richiesta.',
          );
        return publication;
      }
      if (publication?.state !== 'FAILED' || publication.attempt !== expectedAttempt)
        throw new ApiError(
          409,
          'PUBLICATION_CHANGED',
          'Lo stato della pubblicazione è cambiato. Ricarica la pagina.',
        );
      if (event.revision !== checked.revision) throw draftChanged();
      if (problems.length || !sale) throw incomplete(problems);
      await this.claimCategory(session, event);
      const request = message(
        'events',
        'vendita.attivazione-richiesta',
        eventId,
        publication.version,
        sale.data,
      );
      const next: PublicationFields = {
        ...publication,
        state: 'PROVISIONING',
        attempt: expectedAttempt + 1,
        requestId: request.eventId,
        failureCode: null,
        snapshotHash: sale.snapshotHash,
      };
      await retries.insertOne({ _id: idempotencyKey, eventId, attempt: next.attempt }, { session });
      await events.updateOne(
        { _id: eventId },
        { $set: { publication: next, listing: sale.listing, updatedAt: new Date() } },
        { session },
      );
      await enqueue(this.db, session, request);
      return next;
    });
    return publicationView(result);
  }

  /** Sospende o riprende la vendita: lo stato vale quando Reservation lo conferma. */
  async setPaused(
    actor: UserIdentity,
    organizerId: string,
    eventId: string,
    paused: boolean,
    expectedVersion: number,
  ) {
    requireManager(actor, organizerId);
    const result = await runTransaction(this.client, async (session) => {
      const event = await ownEvent(this.db, organizerId, eventId, session);
      assertNotEnded(event, new Date());
      const { publication } = event;
      if (publication?.state !== 'PUBLISHED')
        throw new ApiError(409, 'NOT_PUBLISHED', 'Attendi la conferma della pubblicazione.');
      if (publication.commandVersion !== expectedVersion)
        throw new ApiError(
          409,
          'COMMAND_CHANGED',
          'Lo stato della vendita è già cambiato. Ricarica la pagina.',
        );
      if (publication.desiredPaused === paused) return publication;
      const next = {
        ...publication,
        desiredPaused: paused,
        commandVersion: publication.commandVersion + 1,
      };
      await collections(this.db).events.updateOne(
        { _id: eventId },
        { $set: { publication: next, updatedAt: new Date() } },
        { session },
      );
      await enqueue(
        this.db,
        session,
        message('events', 'vendita.disponibilita-richiesta', eventId, publication.version, {
          commandVersion: next.commandVersion,
          paused,
        }),
      );
      return next;
    });
    return publicationView(result);
  }

  private async check(event: EventDocument) {
    const [categories, layout] = await Promise.all([
      categoriesById(this.db, [event.categoryId]),
      event.configuration ? collections(this.db).layouts.findOne({ _id: event._id }) : null,
    ]);
    const category = categories.get(event.categoryId ?? '');
    return { category, ...checkPublication(event, category, layout?.layout, new Date()) };
  }

  /** La categoria deve essere ancora attiva nel momento esatto della pubblicazione. */
  private async claimCategory(session: ClientSession, event: EventDocument) {
    if (!event.categoryId) throw draftChanged();
    await claimActiveCategory(this.db, session, event.categoryId);
  }
}
