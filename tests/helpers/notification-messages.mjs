/** I messaggi che arrivano a Notification, come li pubblicano Order ed Event. */
import { randomUUID } from 'node:crypto';
import { commissionOf, message } from '../../packages/event-contracts/dist/index.js';

/** ordine.completato (Order). */
export function completedOrder({
  orderId = randomUUID(),
  completedAt = new Date().toISOString(),
} = {}) {
  const totalMinor = 5000;
  const { basisPoints, commissionMinor, netMinor } = commissionOf(totalMinor, 500);
  return message('orders', 'ordine.completato', orderId, 3, {
    orderId,
    eventId: randomUUID(),
    organizerId: randomUUID(),
    ticketCount: 2,
    currency: 'EUR',
    totalMinor,
    commissionBasisPoints: basisPoints,
    commissionMinor,
    netMinor,
    paidAt: completedAt,
    completedAt,
  });
}

export const before = {
  startsAt: '2035-06-01T18:00:00.000Z',
  endsAt: '2035-06-01T21:00:00.000Z',
  timeZone: 'Europe/Rome',
  venueName: 'Teatro Verdi',
  city: 'Salerno',
  address: 'Piazza Matteo Luciani 1',
};

/** evento.modificato (Event). Con `change` null è una modifica di cui non si avvisa. */
export function movedEvent({
  eventId = randomUUID(),
  organizerId = randomUUID(),
  title = 'Concerto d’estate',
  status = 'PUBBLICATO',
  version = 1,
  change = {
    version,
    previous: before,
    current: { ...before, venueName: 'Arena del Mare', address: 'Lungomare Trieste 1' },
  },
} = {}) {
  const current = change?.current ?? before;
  return message('events', 'evento.modificato', eventId, version + 1, {
    eventId,
    organizerId,
    title,
    status,
    schedule: {
      startsAt: current.startsAt,
      endsAt: current.endsAt,
      timeZone: current.timeZone,
      city: current.city,
      address: current.address,
    },
    capacity: 100,
    ...(change ? { change } : {}),
  });
}
