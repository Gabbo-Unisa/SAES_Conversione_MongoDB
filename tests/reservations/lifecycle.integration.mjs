/** Scadenza, annullamento e pagamento di una prenotazione (UC-ACQ-03, UC-ACQ-04). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import {
  reservationExpiredSchema,
  reservationPaymentSchema,
} from '../../packages/event-contracts/dist/index.js';
import { reservationsService } from '../helpers/reservations-service.mjs';

let service;
before(async () => {
  service = await reservationsService();
});
after(() => service?.close());

async function reserved(subject, seats = ['r1-s1', 'r1-s2']) {
  const sale = await service.sale();
  const token = await service.buyer(subject);
  const { status, body } = await service.reserve(token, sale.id, seats);
  assert.equal(status, 201, JSON.stringify(body));
  return { sale, token, subject, id: body.id, reservation: body };
}
const read = async ({ id, token }) =>
  (await service.request(`/api/v1/reservations/${id}`, token)).body;

test('annullare libera tutti i posti una volta sola, anche ripetendo la richiesta', async () => {
  const made = await reserved('annulla');
  for (let i = 0; i < 2; i++) {
    const { status, body } = await service.request(
      `/api/v1/reservations/${made.id}/cancel`,
      made.token,
      'POST',
    );
    assert.deepEqual([status, body.state], [200, 'ANNULLATA']);
  }
  assert.equal(await service.countSeats(made.sale.id, 'LIBERO'), 8);
  // Annullata dal cliente: non è una scadenza, e non c'è nessun ordine da chiudere.
  assert.equal((await service.messages(made.id, 'prenotazione.scaduta')).length, 0);
  // Dopo l'annullamento si può prenotare di nuovo (UC-ACQ-01, flusso 1b).
  assert.equal((await service.reserve(made.token, made.sale.id, ['r1-s1'])).status, 201);
});

test('il Timer fa scadere la prenotazione una volta sola e avvisa Order', async () => {
  const made = await reserved('timer');
  await service.timer.sweep();
  assert.equal((await service.stored(made.id)).state, 'ATTIVA');
  await service.expireAt(made.id);
  // Scaduta per il cliente già prima del passaggio del Timer.
  assert.equal((await read(made)).state, 'SCADUTA');
  await Promise.all([service.timer.sweep(), service.timer.sweep()]);
  await service.timer.sweep();
  assert.equal((await service.stored(made.id)).state, 'SCADUTA');
  assert.equal(await service.countSeats(made.sale.id, 'LIBERO'), 8);
  const messages = await service.messages(made.id, 'prenotazione.scaduta');
  assert.equal(messages.length, 1);
  assert.deepEqual(reservationExpiredSchema.parse(messages[0].data), {
    reservationId: made.id,
    eventId: made.sale.id,
    orderId: null,
  });
});

test('un posto scaduto si può prendere prima del Timer, che poi non tocca il nuovo cliente', async () => {
  const old = await reserved('vecchio');
  await service.expireAt(old.id);
  const taken = await service.reserve(await service.buyer('nuovo'), old.sale.id, ['r1-s1']);
  assert.equal(taken.status, 201, JSON.stringify(taken.body));
  assert.equal((await service.stored(old.id)).state, 'SCADUTA');
  await Promise.all([service.timer.sweep(), service.timer.sweep()]);
  assert.equal((await service.seat(old.sale.id, 'r1-s1')).reservationId, taken.body.id);
  assert.equal((await service.seat(old.sale.id, 'r1-s2')).state, 'LIBERO');
  assert.equal((await service.messages(old.id, 'prenotazione.scaduta')).length, 1);
});

test('durante il pagamento i posti restano riservati anche oltre la scadenza originaria', async () => {
  const made = await reserved('paga');
  const started = await service.pay(made.id, made.subject);
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const payment = reservationPaymentSchema.parse(started.body);
  assert.deepEqual([payment.state, payment.orderId], ['IN_PAGAMENTO', started.orderId]);
  assert.equal(payment.totalMinor, 5000);
  // L'attesa massima è di 10 minuti dal passaggio a In pagamento.
  assert.ok(Math.abs(Date.parse(payment.deadline) - Date.now() - 600_000) < 5_000);
  await service.expireAt(made.id);
  await service.timer.sweep();
  assert.equal((await read(made)).state, 'IN_PAGAMENTO');
  const again = await service.request(`/api/v1/reservations/${made.id}/cancel`, made.token, 'POST');
  assert.deepEqual([again.status, again.body.code], [409, 'PAYMENT_IN_PROGRESS']);
  const other = await service.reserve(made.token, made.sale.id, ['r1-s3']);
  assert.equal(other.body.code, 'PAYMENT_IN_PROGRESS');
  assert.equal(
    (await service.reserve(await service.buyer(), made.sale.id, ['r1-s1'])).body.code,
    'SEATS_UNAVAILABLE',
  );
});

test('pagamento accettato, anche più volte: posti venduti una volta e mai più liberi', async () => {
  const made = await reserved('accettato');
  const { orderId } = await service.pay(made.id, made.subject);
  const verifiedAt = new Date().toISOString();
  const results = await Promise.all(
    Array.from({ length: 8 }, () => service.settle(made.id, orderId, 'ACCETTATO', verifiedAt)),
  );
  for (const { status, body } of results)
    assert.deepEqual([status, body], [200, { state: 'CONVERTITA', converted: true }]);
  await service.paymentDeadlineAt(made.id);
  await service.expireAt(made.id);
  await service.timer.sweep();
  assert.equal(await service.countSeats(made.sale.id, 'VENDUTO'), 2);
  // Chi riprova a pagare ritrova lo stesso ordine (UC-ACQ-03, eccezione 3b).
  const again = await service.pay(made.id, made.subject);
  assert.deepEqual([again.body.state, again.body.orderId], ['CONVERTITA', orderId]);
  const cancel = await service.request(
    `/api/v1/reservations/${made.id}/cancel`,
    made.token,
    'POST',
  );
  assert.deepEqual([cancel.status, cancel.body.code], [409, 'ALREADY_PURCHASED']);
  // Il cliente può comprare altri biglietti dello stesso evento.
  assert.equal((await service.reserve(made.token, made.sale.id, ['r1-s5'])).status, 201);
});

test('pagamento rifiutato: di nuovo Attiva con la stessa scadenza, e si può riprovare', async () => {
  const made = await reserved('rifiutato');
  const first = await service.pay(made.id, made.subject);
  const settled = await service.settle(made.id, first.orderId, 'RIFIUTATO');
  assert.deepEqual(settled.body, { state: 'ATTIVA', converted: false });
  const reopened = await read(made);
  assert.deepEqual([reopened.state, reopened.expiresAt], ['ATTIVA', made.reservation.expiresAt]);
  assert.equal(await service.countSeats(made.sale.id, 'RISERVATO'), 2);
  const second = await service.pay(made.id, made.subject);
  assert.equal(second.body.orderId, second.orderId);
  // Il rifiuto del primo ordine, ricevuto di nuovo, non tocca il secondo.
  assert.deepEqual((await service.settle(made.id, first.orderId, 'RIFIUTATO')).body, {
    state: 'IN_PAGAMENTO',
    converted: false,
  });
});

test('pagamento rifiutato dopo la scadenza originaria: la prenotazione scade (flusso 2c)', async () => {
  const made = await reserved('rifiutato-tardi');
  const { orderId } = await service.pay(made.id, made.subject);
  await service.expireAt(made.id);
  assert.deepEqual((await service.settle(made.id, orderId, 'RIFIUTATO')).body, {
    state: 'SCADUTA',
    converted: false,
  });
  assert.equal(await service.countSeats(made.sale.id, 'LIBERO'), 8);
  const [message] = await service.messages(made.id, 'prenotazione.scaduta');
  assert.equal(message.data.orderId, orderId);
});

test('nessun esito entro il tempo massimo: la prenotazione scade, l’esito tardivo non vale (2b, 6c)', async () => {
  const made = await reserved('senza-esito');
  const { orderId } = await service.pay(made.id, made.subject);
  await service.paymentDeadlineAt(made.id);
  const late = await service.settle(made.id, orderId, 'ACCETTATO');
  assert.deepEqual(late.body, { state: 'SCADUTA', converted: false });
  assert.equal(await service.countSeats(made.sale.id, 'LIBERO'), 8);
  // I posti passano a un altro cliente: un'altra copia dell'esito tardivo non glieli toglie.
  const next = await service.reserve(await service.buyer(), made.sale.id, ['r1-s1', 'r1-s2']);
  assert.equal(next.status, 201);
  assert.equal((await service.settle(made.id, orderId, 'ACCETTATO')).body.converted, false);
  assert.equal((await service.seat(made.sale.id, 'r1-s1')).reservationId, next.body.id);
  const messages = await service.messages(made.id, 'prenotazione.scaduta');
  assert.deepEqual(
    messages.map((m) => m.data.orderId),
    [orderId],
  );
});

test('una prenotazione scaduta o annullata non si può più pagare', async () => {
  const expired = await reserved('scaduta');
  await service.expireAt(expired.id);
  const refused = await service.pay(expired.id, expired.subject);
  assert.deepEqual([refused.status, refused.body.code], [409, 'RESERVATION_EXPIRED']);
  const cancelled = await reserved('annullata');
  await service.request(`/api/v1/reservations/${cancelled.id}/cancel`, cancelled.token, 'POST');
  assert.equal(
    (await service.pay(cancelled.id, cancelled.subject)).body.code,
    'RESERVATION_CANCELLED',
  );
});

test('le chiamate interne sono solo di Order, e solo per il cliente giusto', async () => {
  const made = await reserved('interne');
  const path = `/internal/reservations/${made.id}/payment`;
  const body = { orderId: randomUUID(), buyerSubject: made.subject };
  assert.equal((await service.request(path, undefined, 'POST', body)).status, 401);
  assert.equal((await service.request(path, made.token, 'POST', body)).status, 403);
  const delivery = await service.identity.token('eventflow-notification', {
    aud: 'eventflow-reservations',
    azp: 'eventflow-notification',
    roles: ['orders-delivery'],
  });
  assert.equal((await service.request(path, delivery, 'POST', body)).status, 403);
  assert.equal((await service.pay(made.id, 'un-altro-cliente')).status, 404);
  assert.equal((await read(made)).state, 'ATTIVA');
});
