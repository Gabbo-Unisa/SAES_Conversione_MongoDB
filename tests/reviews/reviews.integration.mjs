/**
 * UC-CAT-02: valutare e recensire un evento. Chi può recensire lo decide Review da solo, dai
 * messaggi: evento Concluso e biglietto usato. Una recensione per cliente ed evento, anche con più
 * richieste nello stesso istante, e la media conta ogni voto una volta sola.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { reviewsService } from '../helpers/reviews-service.mjs';

let service;
before(async () => {
  service = await reviewsService();
});
after(() => service?.close());

const reviewsOf = (event) => `/api/v1/events/${event.id}/reviews`;
const rating = (event) => service.data.ratings.findOne({ _id: event.id });

test('evento non concluso o nessun biglietto usato: si dice il motivo (eccezione 2a)', async () => {
  const future = await service.published({ future: true });
  const ended = await service.published();
  const auth = await service.customer('cliente-a');
  await service.attended(future, 'cliente-a');
  // L'evento non è ancora Concluso, anche se il cliente è già entrato.
  let blocked = await service.request('POST', reviewsOf(future), auth, { rating: 5 });
  assert.equal(blocked.status, 422);
  assert.equal(blocked.body.code, 'EVENT_NOT_CONCLUDED');
  // Concluso, ma questo cliente non ha usato nessun biglietto (un altro sì).
  await service.attended(ended, 'cliente-b');
  blocked = await service.request('POST', reviewsOf(ended), auth, { rating: 5 });
  assert.equal(blocked.status, 422);
  assert.equal(blocked.body.code, 'NO_USED_TICKET');
  const mine = await service.request('GET', `${reviewsOf(ended)}/mine`, auth);
  assert.deepEqual(mine.body, { review: null, canReview: false, reason: 'NO_USED_TICKET' });
  assert.equal(
    (await service.request('GET', `${reviewsOf(future)}/mine`, auth)).body.reason,
    'EVENT_NOT_CONCLUDED',
  );
  assert.equal(
    await service.data.reviews.countDocuments({ eventId: { $in: [future.id, ended.id] } }),
    0,
  );
});

test('il cliente entrato recensisce: la recensione compare e la media si aggiorna', async () => {
  const event = await service.published();
  await service.attended(event, 'cliente-c');
  await service.attended(event, 'cliente-d');
  const first = await service.request(
    'POST',
    reviewsOf(event),
    await service.customer('cliente-c'),
    {
      rating: 5,
      comment: '  Serata splendida  ',
    },
  );
  assert.equal(first.status, 201);
  assert.equal(first.body.created, true);
  // Nome e iniziale del cognome, mai l'email.
  assert.equal(first.body.review.authorName, 'Mario R.');
  assert.equal(first.body.review.comment, 'Serata splendida');
  assert.ok(!JSON.stringify(first.body).includes('eventflow.test'));
  await service.request('POST', reviewsOf(event), await service.customer('cliente-d'), {
    rating: 2,
  });

  // Lettura pubblica: senza accesso si vedono media e recensioni.
  const list = await service.request('GET', reviewsOf(event));
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.summary, { count: 2, average: 3.5 });
  assert.deepEqual(list.body.reviews.map((review) => review.rating).sort(), [2, 5]);
  assert.equal(list.body.reviews.find((review) => review.rating === 2).comment, null);
  const mine = await service.request(
    'GET',
    `${reviewsOf(event)}/mine`,
    await service.customer('cliente-c'),
  );
  assert.equal(mine.body.review.id, first.body.review.id);
  assert.equal(mine.body.canReview, false);
});

test('un evento senza recensioni ha media nulla', async () => {
  const event = await service.published();
  const list = await service.request('GET', reviewsOf(event));
  assert.deepEqual(list.body, { summary: { count: 0, average: null }, reviews: [] });
});

test('dati non validi: voto assente o fuori intervallo, commento troppo lungo (eccezione 5a)', async () => {
  const event = await service.published();
  await service.attended(event, 'cliente-e');
  const auth = await service.customer('cliente-e');
  for (const body of [
    {},
    { rating: 0 },
    { rating: 6 },
    { rating: 2.5 },
    { rating: '5' },
    { rating: 5, comment: 'x'.repeat(1001) },
    { rating: 5, extra: true },
  ]) {
    const response = await service.request('POST', reviewsOf(event), auth, body);
    assert.equal(response.status, 422, JSON.stringify(body).slice(0, 60));
    assert.equal(response.body.code, 'VALIDATION_FAILED');
  }
  assert.equal(await service.data.reviews.countDocuments({ eventId: event.id }), 0);
  // Il massimo ammesso passa.
  const ok = await service.request('POST', reviewsOf(event), auth, {
    rating: 1,
    comment: 'x'.repeat(1000),
  });
  assert.equal(ok.status, 201);
});

test('seconda recensione dello stesso cliente: si mostra la prima e la media non cambia (2b)', async () => {
  const event = await service.published();
  await service.attended(event, 'cliente-f');
  const auth = await service.customer('cliente-f');
  const first = await service.request('POST', reviewsOf(event), auth, { rating: 4 });
  const again = await service.request('POST', reviewsOf(event), auth, {
    rating: 1,
    comment: 'Ci ho ripensato',
  });
  assert.equal(again.status, 200);
  assert.equal(again.body.created, false);
  assert.deepEqual(again.body.review, first.body.review);
  assert.deepEqual(await rating(event), { _id: event.id, count: 1, sum: 4 });
});

test('dieci richieste nello stesso istante: una sola recensione e un solo voto nella media (5b)', async () => {
  const event = await service.published();
  // Il cliente è entrato con tre biglietti: non cambia nulla, la recensione è per cliente ed evento.
  for (let ticket = 0; ticket < 3; ticket++) await service.attended(event, 'cliente-g');
  const auth = await service.customer('cliente-g');
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      service.request('POST', reviewsOf(event), auth, { rating: (index % 5) + 1 }),
    ),
  );
  assert.equal(results.filter((result) => result.body.created).length, 1);
  assert.equal(results.filter((result) => result.status === 201).length, 1);
  assert.equal(results.filter((result) => result.status === 200).length, 9);
  const stored = await service.data.reviews.find({ eventId: event.id }).toArray();
  assert.equal(stored.length, 1);
  assert.deepEqual(
    new Set(results.map((result) => result.body.review.id)),
    new Set([stored[0]._id]),
  );
  const total = await rating(event);
  assert.deepEqual([total.count, total.sum], [1, stored[0].rating]);
});

test('clienti diversi nello stesso istante: tutti i voti contano, la media è esatta', async () => {
  const event = await service.published();
  const customers = Array.from({ length: 12 }, (_, index) => `cliente-h${index}`);
  for (const customer of customers) await service.attended(event, customer);
  const results = await Promise.all(
    customers.map(async (customer, index) =>
      service.request('POST', reviewsOf(event), await service.customer(customer), {
        rating: (index % 5) + 1,
      }),
    ),
  );
  assert.ok(results.every((result) => result.status === 201));
  const expected = customers.reduce((sum, _, index) => sum + ((index % 5) + 1), 0);
  assert.deepEqual(await rating(event), { _id: event.id, count: 12, sum: expected });
  const list = await service.request('GET', reviewsOf(event));
  assert.equal(list.body.summary.average, Math.round((expected / 12) * 10) / 10);
});

test('accesso: serve la sessione per recensire; evento sconosciuto; id non valido', async () => {
  const event = await service.published();
  assert.equal(
    (await service.request('POST', reviewsOf(event), undefined, { rating: 5 })).status,
    401,
  );
  assert.equal((await service.request('GET', `${reviewsOf(event)}/mine`)).status, 401);
  // Un token destinato a un altro servizio non vale.
  const other = await service.identity.token('cliente-x', { aud: 'eventflow-orders' });
  assert.equal((await service.request('POST', reviewsOf(event), other, { rating: 5 })).status, 401);
  const unknown = `/api/v1/events/${randomUUID()}/reviews`;
  const auth = await service.customer('cliente-x');
  assert.equal((await service.request('POST', unknown, auth, { rating: 5 })).status, 404);
  assert.equal((await service.request('GET', `${unknown}/mine`, auth)).status, 404);
  assert.equal((await service.request('GET', '/api/v1/events/non-un-id/reviews')).status, 422);
});
