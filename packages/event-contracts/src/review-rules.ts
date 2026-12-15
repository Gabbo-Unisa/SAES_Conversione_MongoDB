import { z } from 'zod';

export const MIN_REVIEW_RATING = 1;
export const MAX_REVIEW_RATING = 5;
export const MAX_REVIEW_COMMENT_LENGTH = 1000;

/** Il modulo della recensione: voto da 1 a 5 e commento facoltativo (UC-CAT-02, passo 3). */
export const reviewInputSchema = z.strictObject({
  rating: z.number().int().min(MIN_REVIEW_RATING).max(MAX_REVIEW_RATING),
  comment: z.string().trim().max(MAX_REVIEW_COMMENT_LENGTH).optional(),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

/** Perché un cliente non può (ancora) recensire un evento (UC-CAT-02, eccezione 2a). */
export const reviewBlockReasons = ['EVENT_NOT_CONCLUDED', 'NO_USED_TICKET'] as const;
export type ReviewBlockReason = (typeof reviewBlockReasons)[number];
