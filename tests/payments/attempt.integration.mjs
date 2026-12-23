/**
 * UC-ACQ-03: il tentativo di pagamento di un ordine, con il pagamento simulato. L'esito si annuncia
 * una volta sola, anche con guasti del provider, controlli ripetuti o due copie del servizio.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { paymentOutcomeSchema } from '../../packages/event-contracts/dist/index.js';
import { PermanentMessageError } from '../../packages/messaging/dist/index.js';
import { ProcessAttempt } from '../../services/payments/dist/attempts/process.js';
import { Reconciler } from '../../services/payments/dist/reconciler.js';
import { paymentsService } from '../helpers/payments-service.mjs';

let service;
before(async () => {
  service = await paymentsService();
});
after(() => service?.close());

test('un ordine ha un solo pagamento: ripetere la richiesta ritrova lo stesso', async () => {
  const body = service.input();
  const answers = await Promise.all(Array.from({ length: 10 }, () => service.start(body)));
  assert.deepEqual([...new Set(answers.map(({ status }) => status))], [200]);
  assert.equal(new Set(answers.map((answer) => answer.body.attemptId)).size, 1);
  assert.equal(await service.data.attempts.countDocuments({ orderId: body.orderId }), 1);

  const other = await service.start({ ...body, amountMinor: body.amountMinor + 1 });
  assert.equal(other.status, 409);
  assert.equal(other.body.code, 'PAYMENT_CONFLICT');
  const late = await service.start(
    service.input({ deadline: new Date(Date.now() - 1).toISOString() }),
  );
  assert.equal(late.status, 409);
  assert.equal(late.body.code, 'ORDER_CLOSED');
});

test('pagamento riuscito: l’esito verificato arriva a Order una volta sola', async () => {
  const order = await service.payable();
  const { body: before } = await service.status(order);
  assert.equal(before.state, 'DA_PAGARE');
  assert.equal(before.canPay, true);
  assert.equal(before.amountMinor, order.amountMinor);
  assert.equal(before.deadline, order.deadline);

  assert.equal((await service.confirm(order, 'success')).status, 202);
  // La pagina ha ricevuto la conferma, ma decide solo il controllo presso il provider.
  assert.deepEqual(await service.messages(order.orderId), []);
  await service.process(order);
  await service.process(order);

  const [outcome, ...others] = await service.messages(order.orderId);
  assert.equal(others.length, 0);
  assert.equal(outcome.producer, 'payments');
  assert.deepEqual(
    { ...paymentOutcomeSchema.parse(outcome.data), verifiedAt: null },
    {
      orderId: order.orderId,
      attemptId: order.attemptId,
      outcome: 'ACCETTATO',
      provider: 'fake',
      providerPaymentId: `fake_pi_${order.attemptId}`,
      buyerSubject: order.buyerSubject,
      amountMinor: order.amountMinor,
      currency: 'EUR',
      verifiedAt: null,
    },
  );
  const { body: after } = await service.status(order);
  assert.equal(after.state, 'ACCETTATO');
  assert.equal(after.canPay, false);
  const again = await service.confirm(order, 'decline');
  assert.equal(again.status, 409);
  assert.equal(again.body.code, 'PAYMENT_NOT_PAYABLE');
});

test('pagamento rifiutato: il tentativo si chiude e Order lo sa (6b)', async () => {
  const order = await service.payable();
  assert.equal((await service.confirm(order, 'decline')).status, 202);
  await service.process(order);
  const [outcome, ...others] = await service.messages(order.orderId);
  assert.equal(outcome.data.outcome, 'RIFIUTATO');
  assert.equal(others.length, 0);
  assert.equal((await service.stored(order)).state, 'RIFIUTATO');
  assert.equal((await service.confirm(order, 'success')).status, 409);
});

test('elaborazione lunga: l’esito positivo arrivato dopo il limite si annuncia lo stesso', async () => {
  const order = await service.payable();
  await service.confirm(order, 'processing');
  await service.process(order);
  assert.equal((await service.stored(order)).state, 'IN_ELABORAZIONE');
  await service.deadlineAt(order);
  await service.deliver(service.cancelled(order.orderId));
  await service.process(order);
  // Il provider sta ancora lavorando: non si può chiudere, e non si smette di controllare.
  assert.equal((await service.stored(order)).state, 'IN_ELABORAZIONE');
  assert.deepEqual(await service.messages(order.orderId), []);

  // L'elaborazione simulata dura 11 minuti, più dell'attesa massima: qui la si fa finire subito.
  const { matchedCount } = await service.data.fakePayments.updateOne(
    { attemptId: order.attemptId, settlesAt: { $gt: new Date(Date.now() + 600_000) } },
    { $set: { settlesAt: new Date() } },
  );
  assert.equal(matchedCount, 1);
  await service.process(order);
  // Sarà Order a registrarlo come pagamento tardivo, senza riaprire l'ordine (6c).
  const [outcome] = await service.messages(order.orderId);
  assert.equal(outcome.data.outcome, 'ACCETTATO');
});

test('tempo massimo passato senza pagare: il pagamento si chiude anche presso il provider', async () => {
  const order = await service.payable();
  await service.deadlineAt(order);
  const { body } = await service.status(order);
  assert.equal(body.canPay, false);
  assert.equal((await service.confirm(order, 'success')).status, 409);
  await service.process(order);
  assert.equal((await service.stored(order)).state, 'CHIUSO');
  const payment = await service.data.fakePayments.findOne({ attemptId: order.attemptId });
  assert.equal(payment.status, 'cancelled');
  // La scadenza dell'ordine la decide il Timer di Reservation: qui nessun esito da annunciare.
  assert.deepEqual(await service.messages(order.orderId), []);
});

test('ordine annullato: il suo pagamento si chiude, e se non c’è ancora non si apre più', async () => {
  const open = await service.payable();
  const event = service.cancelled(open.orderId);
  await service.deliver(event);
  await service.deliver(event);
  await service.processor.run(open.attemptId);
  assert.equal((await service.stored(open)).state, 'CHIUSO');
  assert.equal((await service.confirm(open, 'success')).status, 409);

  const body = service.input();
  await service.deliver(service.cancelled(body.orderId));
  const refused = await service.start(body);
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'ORDER_CLOSED');
  await assert.rejects(
    service.deliver({ ...service.cancelled(body.orderId), producer: 'reservations' }),
    PermanentMessageError,
  );
});

test('annullamento e apertura insieme: di un ordine annullato non resta un pagamento aperto', async () => {
  for (let i = 0; i < 12; i++) {
    const body = service.input();
    const [started] = await Promise.all([
      service.start(body),
      service.deliver(service.cancelled(body.orderId)),
    ]);
    if (started.status !== 200) {
      assert.equal(started.body.code, 'ORDER_CLOSED');
      continue;
    }
    const order = { ...body, attemptId: started.body.attemptId };
    await service.process(order);
    const { state, closeRequested } = await service.stored(order);
    assert.equal(closeRequested, true);
    assert.equal(state, 'CHIUSO');
  }
});

test('pagamento e chiusura insieme: vale quello che è successo presso il provider', async () => {
  for (let i = 0; i < 12; i++) {
    const order = await service.payable();
    await Promise.all([
      service.confirm(order, 'success'),
      service.deliver(service.cancelled(order.orderId)).then(() => service.process(order)),
    ]);
    await service.process(order);
    const { status } = await service.data.fakePayments.findOne({ attemptId: order.attemptId });
    const { state } = await service.stored(order);
    const outcomes = (await service.messages(order.orderId)).map(({ data }) => data.outcome);
    if (status === 'succeeded') {
      assert.equal(state, 'ACCETTATO');
      assert.deepEqual(outcomes, ['ACCETTATO']);
    } else {
      assert.equal(status, 'cancelled');
      assert.equal(state, 'CHIUSO');
      assert.deepEqual(outcomes, []);
    }
  }
});

test('risposta persa dal provider: si riprova senza creare un secondo pagamento', async () => {
  const body = service.input();
  const { body: attempt } = await service.start(body);
  const order = { ...body, ...attempt, token: await service.buyer(body.buyerSubject) };
  service.provider.inject('create', { loseResponse: true });
  await service.processor.run(order.attemptId);
  const failed = await service.stored(order);
  assert.equal(failed.state, 'IN_PREPARAZIONE');
  assert.equal(failed.failures, 1);
  assert.equal(failed.lease, null);
  assert.ok(failed.nextRunAt > failed.updatedAt, 'Il prossimo controllo è più avanti');
  await service.process(order);
  assert.equal((await service.stored(order)).state, 'DA_PAGARE');
  assert.equal(await service.data.fakePayments.countDocuments({ orderId: order.orderId }), 1);

  service.provider.inject('retrieve', { failBefore: true });
  const unknown = await service.status(order);
  assert.equal(unknown.status, 503);
  assert.equal(unknown.body.retryable, true);
  assert.equal((await service.status(order)).body.canPay, true);
});

test('provider che non apre il pagamento: oltre il limite il tentativo si chiude come non avviato (QA-DSP-03)', async () => {
  const body = service.input();
  const { body: attempt } = await service.start(body);
  const order = { ...body, ...attempt, token: await service.buyer(body.buyerSubject) };
  // Il tentativo è aperto da 9 secondi e il provider ancora non risponde.
  await service.data.attempts.updateOne(
    { _id: order.attemptId },
    { $set: { createdAt: new Date(Date.now() - 9_000) } },
  );
  service.provider.inject('create', { failBefore: true });
  await service.processor.run(order.attemptId);
  const closed = await service.stored(order);
  assert.equal(closed.state, 'RIFIUTATO');
  assert.equal(closed.providerPaymentId, `non_avviato_${order.attemptId}`);
  assert.equal(closed.lease, null);
  const [outcome, ...others] = await service.messages(order.orderId);
  assert.equal(others.length, 0);
  assert.equal(outcome.data.outcome, 'RIFIUTATO');
  assert.equal(outcome.data.notStarted, true);
  assert.equal(paymentOutcomeSchema.safeParse(outcome.data).success, true);
  assert.equal(await service.data.fakePayments.countDocuments({ orderId: order.orderId }), 0);
  // Un esito definitivo non si ricontrolla più, e la pagina non riceve i dati per pagare.
  assert.equal(await service.process(order), false);
  assert.equal((await service.status(order)).body.canPay, false);

  // Ordine già annullato: il tentativo si chiude senza annunciare un esito che nessuno aspetta.
  const other = service.input();
  const { body: second } = await service.start(other);
  const cancelled = { ...other, ...second };
  await service.deliver(service.cancelled(other.orderId));
  await service.data.attempts.updateOne(
    { _id: second.attemptId },
    { $set: { createdAt: new Date(Date.now() - 9_000) } },
  );
  service.provider.inject('create', { failBefore: true });
  await service.processor.run(second.attemptId);
  assert.equal((await service.stored(cancelled)).state, 'CHIUSO');
  assert.deepEqual(await service.messages(other.orderId), []);
});

test('provider fermo: dopo 5 guasti di fila non lo si chiama più, finché non passa la prova', async () => {
  // Una copia a parte: il suo circuito aperto non disturba gli altri test.
  const copy = new ProcessAttempt(service.db, service.fixture.client, service.providers);
  const attempts = [];
  for (let i = 0; i < 6; i++) attempts.push((await service.start(service.input())).body);
  for (const { attemptId } of attempts.slice(0, 5)) {
    service.provider.inject('create', { failBefore: true });
    await copy.run(attemptId);
  }
  const [sixth] = attempts.slice(5);
  await copy.run(sixth.attemptId);
  const waiting = await service.stored(sixth);
  assert.deepEqual([waiting.state, waiting.failures], ['IN_PREPARAZIONE', 1]);
  assert.equal(await service.data.fakePayments.countDocuments({ orderId: sixth.orderId }), 0);
  // Il provider risponde di nuovo: il tentativo riparte da dov'era.
  await service.processor.wake(sixth.attemptId);
  await service.processor.run(sixth.attemptId);
  assert.equal((await service.stored(sixth)).state, 'DA_PAGARE');
});

test('provider lento: chi ha già aspettato in coda non aspetta altri 8 secondi (QA-DSP-03)', async () => {
  const body = service.input();
  const { body: attempt } = await service.start(body);
  // È in coda da 7,5 secondi: la risposta del provider arriverebbe dopo altri 5.
  await service.data.attempts.updateOne(
    { _id: attempt.attemptId },
    { $set: { createdAt: new Date(Date.now() - 7_500) } },
  );
  service.provider.inject('create', { delayMs: 5_000, failBefore: true });
  const from = performance.now();
  await service.processor.run(attempt.attemptId);
  assert.ok(performance.now() - from < 2_500);
  assert.equal((await service.stored(attempt)).state, 'RIFIUTATO');
  const [outcome] = await service.messages(body.orderId);
  assert.equal(outcome.data.notStarted, true);
});

test('un controllo lento non fa aspettare un pagamento arrivato dopo', async () => {
  const done = [];
  const queue = [['lento', 2_500]];
  const attempts = {
    async run() {
      const [name, ms] = queue.shift() ?? [];
      if (!name) return false;
      await sleep(ms);
      done.push(name);
      return true;
    },
  };
  const reconciler = new Reconciler(attempts, { run: async () => {} });
  reconciler.start();
  await sleep(200);
  queue.push(['arrivato dopo', 10]);
  await sleep(1_300);
  assert.deepEqual(done, ['arrivato dopo']);
  await reconciler.stop();
  assert.deepEqual(done, ['arrivato dopo', 'lento']);
});

test('i tentativi si controllano 5 alla volta, e chi si ferma aspetta quelli in corso', async () => {
  let left = 9;
  let running = 0;
  let most = 0;
  const attempts = {
    async run() {
      if (!left) return false;
      const number = left--;
      running++;
      most = Math.max(most, running);
      try {
        if (number === 9) throw new Error('database non raggiungibile');
        await sleep(100);
        return true;
      } finally {
        running--;
      }
    },
  };
  const reconciler = new Reconciler(attempts, { run: async () => {} });
  reconciler.start();
  while (left > 4) await sleep(5);
  await reconciler.stop();
  assert.equal(running, 0);
  assert.ok(most > 1 && most <= 5, `insieme: ${most}`);
});

test('due copie del servizio sullo stesso tentativo annunciano un solo esito', async () => {
  const copy = new ProcessAttempt(service.db, service.fixture.client, service.providers);
  for (let i = 0; i < 10; i++) {
    const order = await service.payable();
    await service.confirm(order, 'success');
    await Promise.all([
      service.process(order),
      copy.run(order.attemptId),
      service.process(order),
      copy.run(order.attemptId),
    ]);
    // Una copia può aver ceduto il tentativo all'altra: al giro dopo l'esito c'è comunque.
    await service.process(order);
    assert.equal((await service.messages(order.orderId)).length, 1);
    assert.equal((await service.stored(order)).state, 'ACCETTATO');
  }
});

test('una copia caduta a metà controllo non blocca il tentativo', async () => {
  const order = await service.payable();
  await service.confirm(order, 'success');
  await service.data.attempts.updateOne(
    { _id: order.attemptId },
    { $set: { lease: randomUUID(), nextRunAt: new Date(Date.now() + 60_000) } },
  );
  assert.equal(await service.processor.run(order.attemptId), false);
  await service.data.attempts.updateOne(
    { _id: order.attemptId },
    { $set: { nextRunAt: new Date(Date.now() - 1) } },
  );
  assert.equal(await service.processor.run(order.attemptId), true);
  assert.equal((await service.stored(order)).state, 'ACCETTATO');
});

test('un pagamento diverso da quello richiesto si ferma e aspetta una persona', async () => {
  const order = await service.payable();
  await service.data.fakePayments.updateOne(
    { attemptId: order.attemptId },
    { $set: { status: 'succeeded', amountMinor: order.amountMinor - 1 } },
  );
  await service.process(order);
  const stored = await service.stored(order);
  assert.equal(stored.state, 'DA_VERIFICARE');
  assert.equal(stored.reviewCode, 'PROVIDER_BINDING_MISMATCH');
  assert.deepEqual(await service.messages(order.orderId), []);
  assert.equal(await service.process(order), false);
});

test('la pagina si aggiorna solo quando lo stato cambia davvero', async () => {
  const order = await service.payable();
  const hints = () => service.messages(order.orderId, 'dati.invalidati');
  const initial = (await hints()).length;
  assert.equal(initial, 2);
  await service.process(order);
  await service.process(order);
  assert.equal((await hints()).length, initial);
  await service.confirm(order, 'success');
  await service.process(order);
  const all = await hints();
  assert.equal(all.length, initial + 1);
  assert.deepEqual(all[0].data, { scope: 'order', id: order.orderId });
});

test('ognuno vede solo il proprio pagamento, e solo Order ne può aprire uno', async () => {
  const order = await service.payable();
  const stranger = { ...order, token: await service.buyer('un-altro-cliente') };
  assert.equal((await service.status(stranger)).status, 404);
  assert.equal((await service.confirm(stranger, 'success')).status, 404);
  assert.equal((await service.status({ ...order, token: undefined })).status, 401);
  assert.equal((await service.confirm(order, 'regalo')).status, 422);

  const path = '/internal/payment-attempts';
  const body = service.input();
  for (const token of [
    undefined,
    order.token,
    await service.identity.token('eventflow-orders', {
      aud: 'eventflow-payments',
      azp: 'eventflow-orders',
      roles: [],
    }),
    await service.identity.token('eventflow-notification', {
      aud: 'eventflow-payments',
      azp: 'eventflow-notification',
      roles: ['payments-start'],
    }),
  ]) {
    const { status } = await service.request(path, token, 'POST', body);
    assert.ok([401, 403].includes(status), `Risposta inattesa: ${status}`);
  }
  assert.equal(await service.data.attempts.countDocuments({ orderId: body.orderId }), 0);
});

test('MongoDB rifiuta tentativi incoerenti, anche se il codice sbagliasse', async () => {
  const order = await service.payable();
  const stored = await service.stored(order);
  const copy = (changes) => ({
    ...stored,
    _id: randomUUID(),
    orderId: randomUUID(),
    providerPaymentId: `fake_pi_${randomUUID()}`,
    ...changes,
  });
  const refused = (changes) =>
    assert.rejects(service.data.attempts.insertOne(copy(changes)), { code: 121 });
  await refused({ state: 'ACCETTATO', providerPaymentId: null });
  await refused({ state: 'DA_VERIFICARE', reviewCode: null });
  await refused({ amountMinor: -1 });
  await refused({ state: 'PAGATO' });
  await assert.rejects(service.data.attempts.insertOne(copy({ orderId: stored.orderId })), {
    code: 11000,
  });
  await assert.rejects(
    service.data.attempts.insertOne(copy({ providerPaymentId: stored.providerPaymentId })),
    { code: 11000 },
  );
});

test('biglietti gratuiti: niente provider, il pagamento nasce accettato una volta sola', async () => {
  const body = service.input({ amountMinor: 0 });
  const results = await Promise.all([1, 2, 3].map(() => service.start(body)));
  for (const { status, body: answer } of results) assert.ok(status < 300, JSON.stringify(answer));
  const { attemptId } = results[0].body;
  const stored = await service.stored({ attemptId });
  assert.equal(stored.state, 'ACCETTATO');
  assert.equal(await service.processor.run(attemptId), false);
  const outcomes = await service.messages(body.orderId);
  assert.deepEqual(
    outcomes.map(({ data }) => [data.outcome, data.amountMinor]),
    [['ACCETTATO', 0]],
  );
});

test('senza Stripe c’è solo il pagamento simulato, e un altro metodo è rifiutato', async () => {
  const token = await service.buyer('solo-simulato');
  const methods = await service.request('/api/v1/payment-methods', token);
  assert.deepEqual(methods.body, { methods: ['fake'], preferred: 'fake' });
  assert.equal((await service.request('/api/v1/payment-methods', undefined)).status, 401);

  const body = service.input({ method: 'stripe' });
  const refused = await service.start(body);
  assert.deepEqual([refused.status, refused.body.code], [422, 'PAYMENT_METHOD_UNAVAILABLE']);
  assert.equal(await service.data.attempts.countDocuments({ orderId: body.orderId }), 0);

  const chosen = await service.payable({ method: 'fake' });
  assert.equal((await service.stored(chosen)).provider, 'fake');
  // Senza scelta vale il metodo proposto.
  const proposed = await service.payable();
  assert.equal((await service.stored(proposed)).provider, 'fake');
});
