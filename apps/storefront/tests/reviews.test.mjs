import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_REVIEW_COMMENT_LENGTH } from '@eventflow/event-contracts';
import { averageLabel, blockedReasons, checkReview, stars } from '../app/booking/review-form.ts';

// UC-CAT-02, passo 5 ed eccezione 5a: il modulo dice il campo da correggere.
test('il modulo chiede un voto da 1 a 5 e un commento non troppo lungo', () => {
  for (const rating of [null, 0, 6, 2.5])
    assert.equal(checkReview(rating, '')?.field, 'rating', String(rating));
  assert.equal(checkReview(3, 'x'.repeat(MAX_REVIEW_COMMENT_LENGTH + 1))?.field, 'comment');
  assert.equal(checkReview(5, ''), null);
  assert.equal(checkReview(1, 'x'.repeat(MAX_REVIEW_COMMENT_LENGTH)), null);
  // Gli spazi ai bordi non contano: il server li toglie.
  assert.equal(checkReview(4, `  ${'x'.repeat(MAX_REVIEW_COMMENT_LENGTH)}  `), null);
});

test('la media e le stelle si leggono bene', () => {
  assert.equal(stars(4), '★★★★☆');
  assert.equal(stars(0), '☆☆☆☆☆');
  assert.equal(averageLabel({ count: 0, average: null }), 'Ancora nessuna recensione');
  assert.equal(averageLabel({ count: 1, average: 5 }), '5,0 su 5 · 1 recensione');
  assert.equal(averageLabel({ count: 12, average: 3.5 }), '3,5 su 5 · 12 recensioni');
});

// UC-CAT-02, eccezione 2a: il motivo è detto al cliente.
test('ogni motivo di rifiuto ha il suo testo', () => {
  assert.match(blockedReasons.EVENT_NOT_CONCLUDED, /concluso/);
  assert.match(blockedReasons.NO_USED_TICKET, /entrato/);
});
