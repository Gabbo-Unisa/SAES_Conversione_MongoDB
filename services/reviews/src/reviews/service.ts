import { randomUUID } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { eventState, reviewInputSchema, type ReviewBlockReason } from '@eventflow/event-contracts';
import { runTransaction } from '@eventflow/mongo';
import { ApiError, parseInput, type UserIdentity } from '@eventflow/service-runtime';
import { collections, type ReviewDocument } from '../collections';

const LIST_LIMIT = 50;
const BLOCKED: Record<ReviewBlockReason, string> = {
  EVENT_NOT_CONCLUDED: 'Puoi recensire l’evento quando è concluso.',
  NO_USED_TICKET: 'Puoi recensire solo gli eventi a cui sei entrato con un tuo biglietto.',
};

export type ReviewView = {
  id: string;
  authorName: string;
  rating: number;
  comment: string | null;
  createdAt: string;
};

const view = (review: ReviewDocument): ReviewView => ({
  id: review._id,
  authorName: review.authorName,
  rating: review.rating,
  comment: review.comment,
  createdAt: review.createdAt.toISOString(),
});

/** Nome e iniziale del cognome («Mario R.»): nelle recensioni pubbliche non si mostra l'email. */
export function authorName(user: Pick<UserIdentity, 'givenName' | 'familyName' | 'name'>) {
  const given = user.givenName?.trim() || user.name.trim().split(/\s+/)[0] || 'Cliente';
  const family = user.familyName?.trim();
  return (family ? `${given} ${[...family][0]!.toUpperCase()}.` : given).slice(0, 120);
}

/** La media con una cifra decimale, o null se nessuno ha ancora votato. */
export const average = (count: number, sum: number) =>
  count === 0 ? null : Math.round((sum / count) * 10) / 10;

/**
 * Valutare e recensire un evento (UC-CAT-02). Chi può recensire lo decide Review da solo, con le
 * copie che riceve dai messaggi: l'evento è Concluso (eventState, la stessa funzione di Event e
 * Ticket) e il cliente è entrato con un suo biglietto.
 */
export class ReviewsService {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  /** Media e recensioni di un evento, per tutti (UC-CAT-01, passo 6c). */
  async list(eventId: string) {
    const { reviews, ratings } = collections(this.db);
    const [rating, recent] = await Promise.all([
      ratings.findOne({ _id: eventId }),
      reviews.find({ eventId }).sort({ createdAt: -1, _id: 1 }).limit(LIST_LIMIT).toArray(),
    ]);
    const count = rating?.count ?? 0;
    return {
      summary: { count, average: average(count, rating?.sum ?? 0) },
      reviews: recent.map(view),
    };
  }

  /** Lo stato del cliente per questo evento: la sua recensione, oppure se può farla (UC-CAT-02, 2). */
  async mine(user: UserIdentity, eventId: string) {
    const { reviews } = collections(this.db);
    const existing = await reviews.findOne({ eventId, customerId: user.subject });
    if (existing) return { review: view(existing), canReview: false, reason: null };
    const reason = await this.blockedReason(eventId, user.subject);
    return { review: null, canReview: reason === null, reason };
  }

  /**
   * Il controllo che il cliente non abbia già recensito e il salvataggio avvengono in un'unica
   * transazione, con l'indice unico a fare da ultima difesa. Se due richieste arrivano nello stesso
   * istante, una sola salva e la media conta un solo voto; l'altra riceve la recensione già
   * pubblicata (UC-CAT-02, eccezione 5b).
   */
  async create(user: UserIdentity, eventId: string, body: unknown) {
    const input = parseInput(reviewInputSchema, body);
    const { reviews, ratings } = collections(this.db);
    return runTransaction(this.client, async (session) => {
      const existing = await reviews.findOne({ eventId, customerId: user.subject }, { session });
      if (existing) return { review: view(existing), created: false };
      const reason = await this.blockedReason(eventId, user.subject, session);
      if (reason) throw new ApiError(422, reason, BLOCKED[reason]);
      const review: ReviewDocument = {
        _id: randomUUID(),
        eventId,
        customerId: user.subject,
        authorName: authorName(user),
        rating: input.rating,
        comment: input.comment ? input.comment : null,
        createdAt: new Date(),
      };
      await reviews.insertOne(review, { session });
      await ratings.updateOne(
        { _id: eventId },
        { $inc: { count: 1, sum: input.rating } },
        { upsert: true, session },
      );
      return { review: view(review), created: true };
    });
  }

  private async blockedReason(
    eventId: string,
    customerId: string,
    session?: ClientSession,
  ): Promise<ReviewBlockReason | null> {
    const { events, attendances } = collections(this.db);
    const options = session ? { session } : {};
    const event = await events.findOne({ _id: eventId }, options);
    if (!event) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
    const state = eventState(
      { status: 'PUBBLICATO', schedule: { startsAt: event.startsAt, endsAt: event.endsAt } },
      new Date(),
    );
    if (state !== 'CONCLUSO') return 'EVENT_NOT_CONCLUDED';
    const used = await attendances.findOne({ eventId, customerId }, options);
    return used ? null : 'NO_USED_TICKET';
  }
}
