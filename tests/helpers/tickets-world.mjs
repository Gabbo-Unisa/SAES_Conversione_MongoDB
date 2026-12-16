/**
 * Dati di prova per i test di Ticket. Eventi, addetti e ordini arrivano come i messaggi veri:
 * evento.* da Event, addetto.* da Identity, ordine.pagato da Order.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { commissionOf, message } from '../../packages/event-contracts/dist/index.js';
import { AssignedEvents } from '../../services/tickets/dist/assigned-events.js';
import { StaffAssignments } from '../../services/tickets/dist/assignments.js';
import { CheckIn } from '../../services/tickets/dist/check-in.js';
import { IssueTickets } from '../../services/tickets/dist/issue.js';
import { Projections } from '../../services/tickets/dist/projections.js';
import { QrCredentials } from '../../services/tickets/dist/qr-credentials.js';

/** Anticipo di apertura dei varchi usato nei test (il valore iniziale della traccia). */
export const LEAD_MINUTES = 120;
const MINUTE = 60_000;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const randomStaffCode = () =>
  'ADD-' + Array.from(randomBytes(6), (byte) => CODE_LETTERS[byte % CODE_LETTERS.length]).join('');
/** Id di un account di Identity: un ObjectId di MongoDB in esadecimale. */
export const randomAccountId = () => randomBytes(12).toString('hex');

/** Orari relativi ad adesso: inizio tra `startsIn` minuti (anche negativo), durata `lasts`. */
export function schedule(startsIn, lasts = 180) {
  const now = Date.now();
  return {
    startsAt: new Date(now + startsIn * MINUTE).toISOString(),
    endsAt: new Date(now + (startsIn + lasts) * MINUTE).toISOString(),
    timeZone: 'Europe/Rome',
    venueName: 'Auditorium del Porto',
    city: 'Salerno',
    address: 'Via Giovanni Paolo II, 132',
  };
}

/** Errore HTTP del servizio con stato e codice attesi (per assert.rejects). */
export const httpError = (status, code) => (error) => {
  assert.equal(error.getStatus?.(), status, error.message);
  assert.equal(error.getResponse().code, code);
  return true;
};

/**
 * ordine.pagato come lo pubblica Order: `seats` posti della stessa fila. `changes` cambia il
 * contenuto del messaggio.
 */
export function paidOrder(orderId, { seats = 1, priceMinor = 2500, ...changes } = {}) {
  const totalMinor = priceMinor * seats;
  const { basisPoints, commissionMinor, netMinor } = commissionOf(totalMinor, 500);
  return message('orders', 'ordine.pagato', orderId, 2, {
    orderId,
    reservationId: randomUUID(),
    eventId: randomUUID(),
    organizerId: randomUUID(),
    buyerSubject: 'cliente-di-prova',
    title: 'Concerto di prova',
    items: Array.from({ length: seats }, (_, index) => ({
      seatId: `A-r1-s${index + 1}`,
      row: 1,
      number: index + 1,
      sectorName: 'Platea',
      categoryId: 'intero',
      categoryName: 'Intero',
      priceMinor,
    })),
    currency: 'EUR',
    totalMinor,
    commissionBasisPoints: basisPoints,
    commissionMinor,
    netMinor,
    paidAt: new Date().toISOString(),
    payment: { attemptId: randomUUID(), providerPaymentId: `fake_${randomUUID()}` },
    ...changes,
  });
}

export function world({ db, client }, keys = `v1:${randomBytes(32).toString('hex')}`) {
  const qr = new QrCredentials(keys);
  const projections = new Projections(db, client);
  const issue = new IssueTickets(db, client, qr);
  const events = new Map();
  const people = new Map();

  async function announce(eventId, type) {
    const state = events.get(eventId);
    state.version += 1;
    const { version, ...data } = state;
    await projections.handle(message('events', type, eventId, version, { eventId, ...data }));
  }

  async function announceStaff(person, type) {
    person.version += 1;
    const { organizerId, userId, staffCode, email, givenName, familyName, active } = person;
    const data = { organizerId, userId, staffCode, email, givenName, familyName, active };
    await projections.handle(message('identity', type, organizerId, person.version, data));
  }

  return {
    db,
    qr,
    projections,
    issue,
    checkIn: new CheckIn(db, client, LEAD_MINUTES),
    assignments: new StaffAssignments(db, client),
    assigned: new AssignedEvents(db, LEAD_MINUTES),

    /** Un evento pubblicato (o in bozza) che parte tra `startsIn` minuti. */
    async event(organizerId, { startsIn = 30, lasts = 180, status = 'PUBBLICATO', title } = {}) {
      const eventId = randomUUID();
      events.set(eventId, {
        organizerId,
        title: title ?? `Concerto ${eventId.slice(0, 8)}`,
        status,
        schedule: status === 'BOZZA' ? null : schedule(startsIn, lasts),
        version: 0,
      });
      await announce(eventId, 'evento.creato');
      return eventId;
    },

    /** Event annuncia una modifica: orari nuovi o pubblicazione. */
    async changeEvent(eventId, { startsIn, lasts = 180, status }) {
      const state = events.get(eventId);
      if (startsIn !== undefined) state.schedule = schedule(startsIn, lasts);
      if (status) state.status = status;
      await announce(eventId, status === 'PUBBLICATO' ? 'evento.pubblicato' : 'evento.modificato');
    },

    /** Un addetto creato in Identity (addetto.creato). */
    async staff(organizerId, givenName = 'Anna') {
      const userId = randomAccountId();
      const person = {
        organizerId,
        userId,
        staffCode: randomStaffCode(),
        email: `${userId}@staff.test`,
        givenName,
        familyName: 'Rossi',
        active: true,
        version: 0,
        actor: { userId, organizerId },
      };
      people.set(userId, person);
      await announceStaff(person, 'addetto.creato');
      return person;
    },

    /** Disattivazione o riattivazione decisa in Identity. */
    async setActive(person, active) {
      person.active = active;
      await announceStaff(person, active ? 'addetto.riattivato' : 'addetto.disattivato');
    },

    /** Un ordine pagato con `seats` posti: i biglietti e le loro credenziali (il contenuto del QR). */
    async sell(eventId, seats = 1) {
      const { organizerId, title } = events.get(eventId);
      const orderId = randomUUID();
      await issue.handle(paidOrder(orderId, { seats, eventId, organizerId, title }));
      const stored = await db.collection('tickets').find({ orderId }).sort({ number: 1 }).toArray();
      assert.equal(stored.length, seats);
      return {
        orderId,
        tickets: stored.map((ticket) => ({
          id: ticket._id,
          credential: qr.reveal({
            id: ticket._id,
            qrKeyId: ticket.qrKeyId,
            qrEncrypted: ticket.qrEncrypted.value(),
          }),
        })),
      };
    },
  };
}
