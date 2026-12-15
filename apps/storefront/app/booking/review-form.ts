import { MAX_REVIEW_COMMENT_LENGTH } from '@eventflow/event-contracts';

/** Perché il cliente non può recensire (UC-CAT-02, eccezione 2a), con le parole del sito. */
export const blockedReasons = {
  EVENT_NOT_CONCLUDED: 'Potrai recensire l’evento quando sarà concluso, se ci sei entrato.',
  NO_USED_TICKET: 'Puoi recensire solo gli eventi a cui sei entrato con un tuo biglietto.',
} as const;

/** Il voto in stelle, per gli schermi e per chi legge con un lettore di schermo. */
export function stars(rating: number) {
  const whole = Math.max(0, Math.min(5, Math.round(rating)));
  return '★'.repeat(whole) + '☆'.repeat(5 - whole);
}

export function averageLabel(summary: { count: number; average: number | null }) {
  if (summary.count === 0 || summary.average === null) return 'Ancora nessuna recensione';
  const average = summary.average.toLocaleString('it-IT', { minimumFractionDigits: 1 });
  return `${average} su 5 · ${summary.count} ${summary.count === 1 ? 'recensione' : 'recensioni'}`;
}

/** Controlla il modulo prima di inviarlo (UC-CAT-02, eccezione 5a): dice il campo da correggere. */
export function checkReview(rating: number | null, comment: string) {
  if (rating === null || !Number.isInteger(rating) || rating < 1 || rating > 5)
    return { field: 'rating', message: 'Scegli un voto da 1 a 5.' } as const;
  if (comment.trim().length > MAX_REVIEW_COMMENT_LENGTH)
    return {
      field: 'comment',
      message: `Il commento può avere al massimo ${MAX_REVIEW_COMMENT_LENGTH} caratteri.`,
    } as const;
  return null;
}
