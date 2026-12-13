import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import {
  commissionOf,
  DEFAULT_TICKETS_PER_RESERVATION,
  MAX_ORDER_TOTAL_MINOR,
  MAX_SEAT_PRICE_MINOR,
  orderCompletedSchema,
  orderPaidSchema,
  paymentOutcomeSchema,
  provisionSchema,
  reservationOutcomeInput,
  saleChangeSchema,
  startPaymentInput,
  TICKETS_PER_RESERVATION_LIMIT,
} from '../src/index';

const now = '2035-06-01T16:00:00Z';
const sale = {
  organizationId: randomUUID(),
  title: 'Concert',
  currency: 'EUR',
  timeZone: 'Europe/Chisinau',
  startsAt: now,
  endsAt: now,
  salesStartsAt: now,
  salesEndsAt: now,
};
const seat = {
  seatId: 'r50-s50',
  row: 50,
  number: 50,
  categoryId: 'floor',
  categoryName: 'Floor',
  priceMinor: MAX_SEAT_PRICE_MINOR,
};
const items = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...seat,
    sectorName: '',
    seatId: `r1-s${index + 1}`,
    row: 1,
    number: index + 1,
  }));
const paid = (totalMinor: number, basisPoints = 500) => {
  const { commissionMinor, netMinor } = commissionOf(totalMinor, basisPoints);
  return {
    orderId: randomUUID(),
    reservationId: randomUUID(),
    eventId: randomUUID(),
    organizerId: sale.organizationId,
    buyerSubject: 'cliente',
    title: sale.title,
    items: items(DEFAULT_TICKETS_PER_RESERVATION),
    currency: 'EUR',
    totalMinor,
    commissionBasisPoints: basisPoints,
    commissionMinor,
    netMinor,
    paidAt: now,
    payment: { attemptId: randomUUID(), providerPaymentId: 'fake-payment' },
  };
};

test('l’importo massimo copre tutti i posti di una prenotazione al prezzo massimo', () => {
  expect(MAX_ORDER_TOTAL_MINOR).toBe(DEFAULT_TICKETS_PER_RESERVATION * MAX_SEAT_PRICE_MINOR);
  const payment = {
    orderId: randomUUID(),
    buyerSubject: 'cliente',
    amountMinor: MAX_ORDER_TOTAL_MINOR,
    currency: 'EUR',
    deadline: now,
  };
  expect(startPaymentInput.parse(payment)).toEqual(payment);
  expect(
    startPaymentInput.safeParse({ ...payment, amountMinor: MAX_ORDER_TOTAL_MINOR + 1 }).success,
  ).toBe(false);
  expect(
    orderPaidSchema.safeParse({
      ...paid(MAX_ORDER_TOTAL_MINOR),
      items: items(TICKETS_PER_RESERVATION_LIMIT + 1),
    }).success,
  ).toBe(false);
});

test('commissione e ricavo netto danno sempre l’importo lordo, al centesimo', () => {
  expect(commissionOf(5001, 500)).toEqual({
    basisPoints: 500,
    commissionMinor: 250,
    netMinor: 4751,
  });
  expect(commissionOf(1, 9900)).toEqual({ basisPoints: 9900, commissionMinor: 1, netMinor: 0 });
  expect(commissionOf(5000, 0)).toEqual({ basisPoints: 0, commissionMinor: 0, netMinor: 5000 });
  for (const basisPoints of [0, 1, 333, 500, 1250, 9900])
    for (const total of [1, 99, 2500, 12_345, MAX_ORDER_TOTAL_MINOR]) {
      const order = paid(total, basisPoints);
      expect(order.commissionMinor + order.netMinor).toBe(total);
      expect(orderPaidSchema.parse(order)).toEqual(order);
    }
  const wrong = { ...paid(5000), commissionMinor: 0 };
  expect(orderPaidSchema.safeParse(wrong).success).toBe(false);
});

test('un ordine completato porta i totali, senza dati del cliente', () => {
  const { items: tickets, title, buyerSubject, payment, reservationId, ...rest } = paid(10_000);
  const completed = { ...rest, ticketCount: tickets.length, completedAt: now };
  expect(orderCompletedSchema.parse(completed)).toEqual(completed);
  expect(orderCompletedSchema.safeParse({ ...completed, buyerSubject }).success).toBe(false);
  expect([title, payment.providerPaymentId, reservationId].every(Boolean)).toBe(true);
});

test('lo stesso posto non può comparire due volte in un ordine', () => {
  const [first] = items(1);
  expect(orderPaidSchema.safeParse({ ...paid(5000), items: [first, first] }).success).toBe(false);
});

test('l’esito positivo dice quando è stato verificato, quello negativo no', () => {
  const orderId = randomUUID();
  const accepted = { outcome: 'ACCETTATO', orderId, verifiedAt: now };
  expect(reservationOutcomeInput.parse(accepted)).toEqual(accepted);
  expect(reservationOutcomeInput.safeParse({ outcome: 'ACCETTATO', orderId }).success).toBe(false);
  expect(reservationOutcomeInput.parse({ outcome: 'RIFIUTATO', orderId }).outcome).toBe(
    'RIFIUTATO',
  );
  const outcome = {
    orderId,
    attemptId: randomUUID(),
    outcome: 'RIFIUTATO',
    provider: 'fake',
    providerPaymentId: 'fake-payment',
    buyerSubject: 'cliente',
    amountMinor: 5000,
    currency: 'EUR',
    verifiedAt: now,
  };
  expect(paymentOutcomeSchema.parse(outcome)).toEqual(outcome);
  expect(paymentOutcomeSchema.safeParse({ ...outcome, card: '4242' }).success).toBe(false);
});

test('la vendita controlla codici dei posti, prezzi, valuta e luogo', () => {
  const place = { seatId: 'r50-s50', row: 50, number: 50, categoryId: 'floor' };
  const snapshot = {
    ...sale,
    venueName: 'Arena',
    city: 'Salerno',
    address: 'Via del Mare 1',
    categories: [{ id: 'floor', name: 'Platea', priceMinor: MAX_SEAT_PRICE_MINOR }],
    seats: [place],
  };
  const valid = (changes: object) => provisionSchema.safeParse({ ...snapshot, ...changes }).success;
  const priced = (priceMinor: number) => ({
    categories: [{ ...snapshot.categories[0], priceMinor }],
  });
  expect(provisionSchema.parse(snapshot)).toEqual(snapshot);
  // Una modifica porta gli stessi dati, con il suo numero.
  const change = { ...snapshot, changeVersion: 3 };
  expect(saleChangeSchema.parse(change)).toEqual(change);
  // I biglietti gratuiti sono ammessi.
  expect(valid(priced(0))).toBe(true);
  for (const wrong of [
    priced(-1),
    priced(MAX_SEAT_PRICE_MINOR + 1),
    { seats: [{ ...place, seatId: 'r050-s050' }] },
    { currency: 'USD' },
    { venueName: '' },
    { categories: [] },
  ])
    expect(valid(wrong)).toBe(false);
});
