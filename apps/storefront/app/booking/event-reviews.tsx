'use client';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { unwrap, type Schemas } from '@eventflow/api-client';
import { MAX_REVIEW_COMMENT_LENGTH } from '@eventflow/event-contracts';
import { Alert, Button } from '@eventflow/ui';
import { BookingProvider, useBuyer, type BuyerApi } from './client';
import { averageLabel, blockedReasons, checkReview, stars } from './review-form';

const dateFormat = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long' });

function Review({ review }: { review: Schemas['Review'] }) {
  return (
    <li className="review">
      <p>
        <span className="review-stars" role="img" aria-label={`Voto ${review.rating} su 5`}>
          {stars(review.rating)}
        </span>{' '}
        <strong>{review.authorName}</strong>{' '}
        <time dateTime={review.createdAt}>{dateFormat.format(new Date(review.createdAt))}</time>
      </p>
      {review.comment && <p className="review-comment">{review.comment}</p>}
    </li>
  );
}

/** Il modulo: un voto da 1 a 5 e un commento facoltativo (UC-CAT-02, passi 3 e 4). */
function ReviewForm({ api, id, onDone }: { api: BuyerApi; id: string; onDone: () => void }) {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null);
  const send = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.client.POST('/api/v1/events/{id}/reviews', {
          params: { path: { id } },
          body: { rating: rating ?? 0, ...(comment.trim() ? { comment: comment.trim() } : {}) },
        }),
      ),
    onSuccess: onDone,
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const found = checkReview(rating, comment);
    setProblem(found);
    if (!found) send.mutate();
  }
  return (
    <form className="review-form" onSubmit={submit} noValidate>
      <fieldset>
        <legend>Il tuo voto</legend>
        {[1, 2, 3, 4, 5].map((value) => (
          <label key={value} className="review-vote">
            <input
              type="radio"
              name="rating"
              value={value}
              checked={rating === value}
              onChange={() => setRating(value)}
            />{' '}
            {value} {stars(value)}
          </label>
        ))}
      </fieldset>
      {problem?.field === 'rating' && <p role="alert">{problem.message}</p>}
      <label>
        Commento (facoltativo)
        <textarea
          value={comment}
          maxLength={MAX_REVIEW_COMMENT_LENGTH}
          rows={4}
          onChange={(event) => setComment(event.target.value)}
        />
      </label>
      {problem?.field === 'comment' && <p role="alert">{problem.message}</p>}
      {send.error && <p role="alert">{send.error.message}</p>}
      <Button type="submit" disabled={send.isPending}>
        Pubblica la recensione
      </Button>
    </form>
  );
}

/** Lo stato del cliente: la sua recensione, il modulo, oppure perché non può ancora recensire. */
function Mine({ api, id }: { api: BuyerApi; id: string }) {
  const cache = useQueryClient();
  const mine = useQuery({
    queryKey: ['my-review', id],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/events/{id}/reviews/mine', {
          params: { path: { id } },
          signal,
        }),
      ),
  });
  if (mine.isPending) return <p role="status">Controllo se puoi recensire…</p>;
  if (mine.isError)
    return (
      <p className="muted" role="status">
        Non riesco a controllare se puoi recensire questo evento. Riprova più tardi.
      </p>
    );
  const { review, canReview, reason } = mine.data;
  if (review)
    return (
      <div className="my-review">
        <h3>La tua recensione</h3>
        <ul className="review-list">
          <Review review={review} />
        </ul>
      </div>
    );
  if (canReview)
    return (
      <div className="my-review">
        <h3>Scrivi una recensione</h3>
        <ReviewForm
          api={api}
          id={id}
          onDone={() => {
            void cache.invalidateQueries({ queryKey: ['my-review', id] });
            void cache.invalidateQueries({ queryKey: ['reviews', id] });
          }}
        />
      </div>
    );
  return reason ? <p className="muted">{blockedReasons[reason]}</p> : null;
}

function Reviews({ id }: { id: string }) {
  const { api, session } = useBuyer();
  const reviews = useQuery({
    queryKey: ['reviews', id],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.client.GET('/api/v1/events/{id}/reviews', { params: { path: { id } }, signal }),
      ),
  });
  return (
    <>
      {reviews.isError ? (
        <Alert>
          Impossibile caricare le recensioni.{' '}
          <Button onClick={() => void reviews.refetch()}>Riprova</Button>
        </Alert>
      ) : reviews.isPending ? (
        <p role="status">Carico le recensioni…</p>
      ) : (
        <>
          <p className="review-summary" role="status">
            {averageLabel(reviews.data.summary)}
          </p>
          {reviews.data.reviews.length > 0 && (
            <ul className="review-list">
              {reviews.data.reviews.map((review) => (
                <Review key={review.id} review={review} />
              ))}
            </ul>
          )}
        </>
      )}
      {session.data?.user && <Mine api={api} id={id} />}
    </>
  );
}

/** Media e recensioni dell'evento (UC-CAT-01, 6c) e modulo del cliente entrato (UC-CAT-02). */
export function EventReviews({ id }: { id: string }) {
  return (
    <BookingProvider>
      <Reviews id={id} />
    </BookingProvider>
  );
}
