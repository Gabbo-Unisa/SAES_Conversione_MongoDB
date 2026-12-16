import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { realtimeHints } from '../dist/realtime/events.js';
import { message, realtimeInvalidation } from '@eventflow/event-contracts';

const orderId = randomUUID();
const eventId = randomUUID();
const organizerId = randomUUID();
const now = new Date().toISOString();
const amounts = {
  currency: 'EUR',
  totalMinor: 2500,
  commissionBasisPoints: 500,
  commissionMinor: 125,
  netMinor: 2375,
};
const completed = message('orders', 'ordine.completato', orderId, 3, {
  orderId,
  eventId,
  organizerId,
  ticketCount: 1,
  ...amounts,
  paidAt: now,
  completedAt: now,
});

test('ai browser arriva solo «ricarica»: niente dati dell’ordine, del cliente o del pagamento', () => {
  const order = { scope: 'order', id: orderId };
  assert.deepEqual(realtimeHints(completed), [
    order,
    { scope: 'organizer-orders', id: eventId, organizationId: organizerId },
  ]);
  const outcome = message('payments', 'pagamento.esito', orderId, 1, {
    orderId,
    attemptId: randomUUID(),
    outcome: 'ACCETTATO',
    provider: 'fake',
    providerPaymentId: 'pagamento-riservato',
    buyerSubject: 'cliente-riservato',
    amountMinor: 2500,
    currency: 'EUR',
    verifiedAt: now,
  });
  assert.deepEqual(realtimeHints(outcome), [order]);
  const cancelled = message('orders', 'ordine.annullato', orderId, 2, {
    orderId,
    reservationId: randomUUID(),
    eventId,
    reason: 'TEMPO_SCADUTO',
  });
  assert.deepEqual(realtimeHints(cancelled), [order]);
  assert.deepEqual(realtimeHints(realtimeInvalidation('tickets', orderId)), [order]);
  const sale = [{ scope: 'sale', id: eventId }];
  assert.deepEqual(realtimeHints(realtimeInvalidation('reservations', eventId)), sale);
  const paused = { commandVersion: 1, paused: true };
  assert.deepEqual(
    realtimeHints(message('reservations', 'vendita.disponibilita-cambiata', eventId, 1, paused)),
    sale,
  );
});

test('mittenti sbagliati, campi in più e avvisi su cose di altri sono rifiutati', () => {
  const event = realtimeInvalidation('reservations', eventId);
  for (const forged of [
    // Payment avvisa solo di un ordine, non dei posti.
    { ...event, producer: 'payments' },
    { ...event, producer: 'events' },
    { ...event, aggregateId: randomUUID() },
    { ...event, data: { ...event.data, email: 'private@example.test' } },
    { ...event, eventType: 'Unknown.v1' },
    { ...event, eventType: 'toString' },
    { ...completed, producer: 'payments' },
    { ...completed, aggregateId: randomUUID() },
    { ...completed, data: { ...completed.data, buyerSubject: 'cliente-riservato' } },
  ])
    assert.throws(() => realtimeHints(forged), /tempo reale non valido/);
});
