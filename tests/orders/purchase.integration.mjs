/**
 * Completare l'acquisto (UC-ACQ-03): dall'avvio del pagamento all'ordine completato, con le
 * ripetizioni, i rifiuti e gli esiti in ritardo. Reservation è il servizio vero.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  orderCancelledSchema,
  orderCompletedSchema,
  orderPaidSchema,
} from '../../packages/event-contracts/dist/index.js';
import { ordersService } from '../helpers/orders-service.mjs';

let service, reservations;
before(async () => {
  service = await ordersService();
  reservations = service.reservations;
});
after(() => service?.close());

/** Prenotazione fatta e pagamento avviato. */
async function started(subject, options) {
  const { sale, reservation } = await service.reserved(subject, undefined, options);
  const token = await service.buyer(subject);
  const { status, body } = await service.start(token, reservation.id);
  assert.equal(status, 201, JSON.stringify(body));
  return { sale, reservation, token, id: body.id, order: body };
}
const reservationOf = ({ reservation }) => reservations.stored(reservation.id);

test('avviare il pagamento crea l’ordine in attesa e blocca la prenotazione', async () => {
  const made = await started('avvia');
  assert.equal(made.order.state, 'IN_ATTESA');
  assert.equal(made.order.totalMinor, 5000);
  assert.equal(made.order.items.length, 2);
  assert.ok(!JSON.stringify(made.order).includes('@'), 'La risposta non deve contenere contatti');
  const reservation = await reservationOf(made);
  assert.deepEqual([reservation.state, reservation.payment.orderId], ['IN_PAGAMENTO', made.id]);
  const attempt = service.payments.attempts.get(made.id);
  assert.deepEqual(attempt.input, {
    orderId: made.id,
    buyerSubject: 'avvia',
    amountMinor: 5000,
    currency: 'EUR',
    // Si smette di pagare 15 secondi prima che i posti tornino liberi.
    deadline: new Date(+reservation.payment.deadline - 15_000).toISOString(),
  });
  assert.equal(made.order.paymentDeadline, attempt.input.deadline);
  // Nome ed email del cliente restano solo cifrati.
  const saved = JSON.stringify(await service.stored(made.id));
  for (const secret of ['avvia@esempio.it', 'Ada', 'Rossi']) assert.ok(!saved.includes(secret));
});

test('la stessa richiesta ripetuta, o da un altro dispositivo, porta allo stesso ordine', async () => {
  const { reservation } = await service.reserved('ripete');
  const token = await service.buyer('ripete');
  const key = randomUUID();
  const results = await Promise.all([
    ...Array.from({ length: 8 }, () => service.start(token, reservation.id, key)),
    ...Array.from({ length: 4 }, () => service.start(token, reservation.id)),
  ]);
  for (const { status, body } of results) assert.equal(status, 201, JSON.stringify(body));
  const ids = new Set(results.map((r) => r.body.id));
  assert.equal(ids.size, 1);
  assert.equal(await service.data.orders.countDocuments({ reservationId: reservation.id }), 1);
  // La chiave vale per quella prenotazione soltanto.
  const [second, third] = [await service.reserved('ripete'), await service.reserved('ripete')];
  const used = randomUUID();
  assert.equal((await service.start(token, second.reservation.id, used)).status, 201);
  const conflict = await service.start(token, third.reservation.id, used);
  assert.deepEqual([conflict.status, conflict.body.code], [409, 'IDEMPOTENCY_CONFLICT']);
});

test('pagamento accettato: ordine Pagato con commissione, poi Completato con i biglietti', async () => {
  const made = await started('accettato');
  const before = Date.now();
  await service.deliver(service.outcome(made.id, 'ACCETTATO'));
  const paid = await service.stored(made.id);
  assert.equal(paid.state, 'PAGATO');
  assert.ok(+paid.paidAt >= before - 1000);
  assert.deepEqual(paid.commission, { basisPoints: 500, commissionMinor: 250, netMinor: 4750 });
  assert.equal((await reservationOf(made)).state, 'CONVERTITA');
  assert.equal(await reservations.countSeats(made.sale.id, 'VENDUTO'), 2);
  const [announced, ...others] = await service.messages(made.id, 'ordine.pagato');
  assert.equal(others.length, 0);
  const data = orderPaidSchema.parse(announced.data);
  assert.deepEqual(
    [data.totalMinor, data.commissionMinor, data.netMinor, data.items.length],
    [5000, 250, 4750, 2],
  );
  assert.ok(!JSON.stringify(announced).includes('esempio.it'));

  // I biglietti sono pronti (anche annunciati due volte): l'ordine è Completato una volta sola.
  await service.deliver(service.issued(paid));
  await service.deliver(service.issued(paid));
  const read = await service.request(`/api/v1/orders/${made.id}`, made.token);
  assert.equal(read.body.state, 'COMPLETATO');
  const completed = await service.messages(made.id, 'ordine.completato');
  assert.equal(completed.length, 1);
  assert.equal(orderCompletedSchema.parse(completed[0].data).ticketCount, 2);
  // Chi preme ancora «paga» ritrova l'ordine completato (eccezione 3b).
  const again = await service.start(made.token, made.reservation.id);
  assert.deepEqual([again.body.id, again.body.state], [made.id, 'COMPLETATO']);
});

test('lo stesso esito ricevuto più volte, anche insieme, vale una volta sola', async () => {
  const made = await started('doppio-esito');
  const first = service.outcome(made.id, 'ACCETTATO');
  // Lo stesso messaggio consegnato due volte, e una copia con un altro identificativo.
  const copy = { ...first, eventId: randomUUID() };
  await Promise.all([first, first, copy, first].map((event) => service.deliver(event)));
  await service.deliver(copy);
  assert.equal((await service.stored(made.id)).state, 'PAGATO');
  assert.equal((await service.messages(made.id, 'ordine.pagato')).length, 1);
  assert.equal(await service.data.latePayments.countDocuments({ orderId: made.id }), 0);
});

test('pagamento non avviato dal provider: ordine Annullato con il suo motivo, prenotazione Attiva', async () => {
  const made = await started('non-avviato');
  await service.deliver(
    service.outcome(made.id, 'RIFIUTATO', { providerPaymentId: 'non_avviato_x', notStarted: true }),
  );
  const order = await service.stored(made.id);
  assert.deepEqual([order.state, order.cancelReason], ['ANNULLATO', 'PAGAMENTO_NON_AVVIATO']);
  assert.equal((await reservationOf(made)).state, 'ATTIVA');
});

test('pagamento rifiutato: ordine Annullato, prenotazione di nuovo Attiva, si può riprovare', async () => {
  const made = await started('rifiutato');
  const refused = service.outcome(made.id, 'RIFIUTATO');
  await Promise.all([service.deliver(refused), service.deliver(refused)]);
  const order = await service.stored(made.id);
  assert.deepEqual([order.state, order.cancelReason], ['ANNULLATO', 'PAGAMENTO_RIFIUTATO']);
  assert.equal((await reservationOf(made)).state, 'ATTIVA');
  const cancelled = await service.messages(made.id, 'ordine.annullato');
  assert.equal(cancelled.length, 1);
  assert.equal(orderCancelledSchema.parse(cancelled[0].data).reason, 'PAGAMENTO_RIFIUTATO');
  const second = await service.start(made.token, made.reservation.id);
  assert.equal(second.status, 201);
  assert.notEqual(second.body.id, made.id);
  // Il rifiuto del primo ordine, riconsegnato, non disturba il secondo.
  await service.deliver({ ...refused, eventId: randomUUID() });
  await service.deliver(service.outcome(second.body.id, 'ACCETTATO'));
  assert.equal((await service.stored(second.body.id)).state, 'PAGATO');
});

test('prenotazione scaduta durante il pagamento: ordine Annullato e mai più riaperto', async () => {
  const made = await started('tardivo');
  await reservations.paymentDeadlineAt(made.reservation.id);
  await reservations.timer.sweep();
  const [expired] = await reservations.messages(made.reservation.id, 'prenotazione.scaduta');
  await service.deliver(expired);
  await service.deliver(expired);
  let order = await service.stored(made.id);
  assert.deepEqual([order.state, order.cancelReason], ['ANNULLATO', 'TEMPO_SCADUTO']);
  // L'esito positivo tardivo si registra per la verifica, una volta, e non cambia nulla (6c).
  const late = service.outcome(made.id, 'ACCETTATO');
  await Promise.all([service.deliver(late), service.deliver({ ...late, eventId: randomUUID() })]);
  order = await service.stored(made.id);
  assert.equal(order.state, 'ANNULLATO');
  const recorded = await service.data.latePayments.find({ orderId: made.id }).toArray();
  assert.deepEqual(
    recorded.map((p) => [p.amountMinor, p.provider]),
    [[5000, 'fake']],
  );
  assert.equal((await service.messages(made.id, 'ordine.pagato')).length, 0);
  assert.equal((await service.messages(made.id, 'ordine.annullato')).length, 1);
  assert.equal(await reservations.countSeats(made.sale.id, 'LIBERO'), 8);
});

test('esito positivo verificato dopo il limite, prima del Timer: annullato e registrato', async () => {
  const made = await started('tardivo-prima-del-timer');
  await reservations.paymentDeadlineAt(made.reservation.id);
  await service.deliver(service.outcome(made.id, 'ACCETTATO'));
  const order = await service.stored(made.id);
  assert.deepEqual([order.state, order.cancelReason], ['ANNULLATO', 'TEMPO_SCADUTO']);
  assert.equal(await service.data.latePayments.countDocuments({ orderId: made.id }), 1);
  assert.equal((await reservationOf(made)).state, 'SCADUTA');
});

test('conferma e scadenza insieme: ordine e posti raccontano sempre la stessa storia', async () => {
  for (let round = 0; round < 8; round++) {
    const made = await started(`insieme-${round}`);
    const deadline = new Date(Date.now() - 1);
    await reservations.paymentDeadlineAt(made.reservation.id, deadline);
    const outcome = service.outcome(made.id, 'ACCETTATO', {
      verifiedAt: new Date(+deadline - 10).toISOString(),
    });
    await Promise.all(
      round % 2
        ? [service.deliver(outcome), reservations.timer.sweep()]
        : [reservations.timer.sweep(), service.deliver(outcome)],
    );
    for (const event of await reservations.messages(made.reservation.id, 'prenotazione.scaduta'))
      await service.deliver(event);
    const order = await service.stored(made.id);
    const sold = await reservations.countSeats(made.sale.id, 'VENDUTO');
    const reservation = await reservationOf(made);
    const late = await service.data.latePayments.countDocuments({ orderId: made.id });
    assert.deepEqual(
      [order.state, reservation.state, sold, late],
      order.state === 'PAGATO' ? ['PAGATO', 'CONVERTITA', 2, 0] : ['ANNULLATO', 'SCADUTA', 0, 1],
    );
  }
});

test('se Reservation non risponde l’esito non si perde: si riprova e poi va a buon fine', async () => {
  const made = await started('irraggiungibile');
  const isolated = await ordersService({
    reservations,
    database: service.fixture,
    RESERVATIONS_URL: 'http://127.0.0.1:9',
  });
  const outcome = service.outcome(made.id, 'ACCETTATO');
  try {
    await assert.rejects(
      isolated.deliver(outcome),
      (error) => error.constructor.name !== 'PermanentMessageError',
    );
    assert.equal((await service.stored(made.id)).state, 'IN_ATTESA');
    const { reservation } = await service.reserved('irraggiungibile-2');
    const refused = await isolated.start(await service.buyer('irraggiungibile-2'), reservation.id);
    assert.deepEqual([refused.status, refused.body.retryable], [503, true]);
    assert.equal(await service.data.orders.countDocuments({ reservationId: reservation.id }), 0);
  } finally {
    await isolated.close();
  }
  await service.deliver(outcome);
  assert.equal((await service.stored(made.id)).state, 'PAGATO');
});

test('se il pagamento non può partire, l’ordine è Annullato e la prenotazione torna Attiva (6b)', async () => {
  const { reservation } = await service.reserved('non-parte');
  const token = await service.buyer('non-parte');
  service.payments.state.status = 503;
  let failed;
  try {
    failed = await service.start(token, reservation.id);
  } finally {
    service.payments.state.status = 200;
  }
  assert.equal(failed.status, 201, JSON.stringify(failed.body));
  assert.deepEqual(
    [failed.body.state, failed.body.cancelReason],
    ['ANNULLATO', 'PAGAMENTO_NON_AVVIATO'],
  );
  assert.equal((await reservations.stored(reservation.id)).state, 'ATTIVA');
  assert.equal((await service.messages(failed.body.id, 'ordine.annullato')).length, 1);
  const retried = await service.start(token, reservation.id);
  assert.equal(retried.body.state, 'IN_ATTESA');
});

test('se Payment rifiuta l’importo il cliente legge il motivo, e la prenotazione torna Attiva', async () => {
  const { reservation } = await service.reserved('importo');
  service.payments.state.status = 422;
  let refused;
  try {
    refused = await service.start(await service.buyer('importo'), reservation.id);
  } finally {
    service.payments.state.status = 200;
  }
  assert.deepEqual([refused.status, refused.body.message], [422, 'Prova']);
  const [order] = await service.data.orders.find({ reservationId: reservation.id }).toArray();
  assert.deepEqual([order.state, order.cancelReason], ['ANNULLATO', 'PAGAMENTO_NON_AVVIATO']);
  assert.equal((await reservations.stored(reservation.id)).state, 'ATTIVA');
});

test('due richieste insieme, una riesce e una fallisce: l’ordine resta coerente', async () => {
  const { state } = service.payments;
  for (const failsLast of [true, false]) {
    const subject = `insieme-${failsLast}`;
    const { reservation } = await service.reserved(subject);
    const token = await service.buyer(subject);
    const key = randomUUID();
    let calls = 0;
    let finish, arrived;
    const finished = new Promise((done) => (finish = done));
    const waiting = new Promise((done) => (arrived = done));
    // La prima chiamata a Payment resta ferma finché la seconda richiesta non ha finito.
    state.before = async () => {
      if (++calls > 1) return failsLast ? 200 : 503;
      arrived();
      await finished;
      return failsLast ? 503 : 200;
    };
    let slow, fast;
    try {
      const first = service.start(token, reservation.id, key);
      await waiting;
      fast = await service.start(token, reservation.id, key);
      finish();
      slow = await first;
    } finally {
      finish();
      state.before = null;
    }
    assert.equal(slow.body.id, fast.body.id);
    assert.equal(slow.body.state, fast.body.state);
    const order = await service.stored(slow.body.id);
    const held = await reservations.stored(reservation.id);
    assert.deepEqual(
      [order.state, order.paymentStarted, held.state],
      failsLast ? ['IN_ATTESA', true, 'IN_PAGAMENTO'] : ['ANNULLATO', false, 'ATTIVA'],
    );
  }
});

test('un ordine rimasto In attesa si chiude da solo, se i posti non sono già venduti', async () => {
  const past = (minutes) => new Date(Date.now() - minutes * 60_000);
  const abandoned = async (subject, changes) => {
    const made = await started(subject);
    await service.data.orders.updateOne({ _id: made.id }, { $set: changes });
    return made;
  };
  // Order si è fermato prima di sapere se il pagamento era partito.
  const interrupted = await abandoned('fermo', { paymentStarted: false, paymentDeadline: past(3) });
  // Il pagamento era partito, ma l'avviso di scadenza si è perso.
  const expired = await abandoned('avviso-perso', { paymentDeadline: past(3) });
  await reservations.paymentDeadlineAt(expired.reservation.id);
  await reservations.timer.sweep();
  // Pagato: i posti sono già venduti a questo ordine e l'esito è ancora in viaggio.
  const paid = await abandoned('esito-in-viaggio', { paymentDeadline: past(3) });
  const { reservation } = paid;
  await reservations.settle(reservation.id, paid.id, 'ACCETTATO');
  // Appena scaduto: ci pensano ancora l'esito o la scadenza.
  const recent = await abandoned('recente', { paymentDeadline: past(1) });

  await Promise.all([service.staleOrders.sweep(), service.staleOrders.sweep()]);
  const outcome = async ({ id }) => {
    const { state, cancelReason } = await service.stored(id);
    return [state, cancelReason];
  };
  assert.deepEqual(await outcome(interrupted), ['ANNULLATO', 'PAGAMENTO_NON_AVVIATO']);
  assert.deepEqual(await outcome(expired), ['ANNULLATO', 'TEMPO_SCADUTO']);
  assert.deepEqual(await outcome(paid), ['IN_ATTESA', null]);
  assert.deepEqual(await outcome(recent), ['IN_ATTESA', null]);
  assert.equal((await service.messages(interrupted.id, 'ordine.annullato')).length, 1);
  assert.equal((await reservationOf(interrupted)).state, 'ATTIVA');
  await service.deliver(service.outcome(paid.id, 'ACCETTATO'));
  assert.equal((await service.stored(paid.id)).state, 'PAGATO');
});

test('non si paga una prenotazione scaduta, annullata o di un altro cliente', async () => {
  const { reservation } = await service.reserved('scaduta');
  const token = await service.buyer('scaduta');
  assert.equal((await service.start(await service.buyer('ladro'), reservation.id)).status, 404);
  await reservations.expireAt(reservation.id);
  const refused = await service.start(token, reservation.id);
  assert.deepEqual([refused.status, refused.body.code], [409, 'RESERVATION_EXPIRED']);
  assert.equal((await service.start(token, randomUUID())).status, 404);
  for (const roles of [[], ['organizer'], ['staff'], ['admin']])
    assert.equal(
      (await service.start(await service.buyer('x', { roles }), reservation.id)).status,
      403,
    );
  assert.equal((await service.start(undefined, reservation.id)).status, 401);
  assert.equal(await service.data.orders.countDocuments({ reservationId: reservation.id }), 0);
});

test('un esito che non corrisponde all’ordine finisce negli scarti senza effetti', async () => {
  const made = await started('diverso');
  for (const changes of [{ amountMinor: 1 }, { buyerSubject: 'un-altro' }, { outcome: 'FORSE' }])
    await assert.rejects(
      service.deliver(service.outcome(made.id, 'ACCETTATO', changes)),
      (error) => error.constructor.name === 'PermanentMessageError',
    );
  const fake = { ...service.outcome(made.id, 'ACCETTATO'), producer: 'tickets' };
  await assert.rejects(service.deliver(fake));
  assert.equal((await service.stored(made.id)).state, 'IN_ATTESA');
  assert.equal((await reservationOf(made)).state, 'IN_PAGAMENTO');
});

test('il metodo di pagamento scelto arriva a Payment, e senza scelta non si inventa nulla', async () => {
  const token = await service.buyer('metodo');
  const chosen = await service.reserved('metodo');
  const stripe = await service.start(
    token,
    chosen.reservation.id,
    undefined,
    undefined,
    undefined,
    'stripe',
  );
  assert.equal(stripe.status, 201, JSON.stringify(stripe.body));
  assert.equal(service.payments.attempts.get(stripe.body.id).input.method, 'stripe');

  const other = await service.reserved('metodo');
  const plain = await service.start(token, other.reservation.id);
  assert.equal(plain.status, 201, JSON.stringify(plain.body));
  assert.equal('method' in service.payments.attempts.get(plain.body.id).input, false);

  const third = await service.reserved('metodo');
  const unknown = await service.start(
    token,
    third.reservation.id,
    undefined,
    undefined,
    undefined,
    'bitcoin',
  );
  assert.equal(unknown.status, 422);
  assert.equal(
    await service.data.orders.countDocuments({ reservationId: third.reservation.id }),
    0,
  );
});

test('due dispositivi scelgono metodi diversi insieme: un solo ordine, vale la prima scelta', async () => {
  for (let round = 0; round < 5; round++) {
    const subject = `due-metodi-${round}`;
    const token = await service.buyer(subject);
    const { reservation } = await service.reserved(subject);
    const results = await Promise.all(
      ['stripe', 'fake', 'stripe', 'fake'].map((method) =>
        service.start(token, reservation.id, undefined, undefined, undefined, method),
      ),
    );
    for (const { status, body } of results) assert.equal(status, 201, JSON.stringify(body));
    assert.equal(new Set(results.map(({ body }) => body.id)).size, 1);
    const order = await service.stored(results[0].body.id);
    assert.equal(order.state, 'IN_ATTESA');
    assert.equal(await service.data.orders.countDocuments({ reservationId: reservation.id }), 1);
    assert.ok(service.payments.attempts.has(order._id));
  }
});
