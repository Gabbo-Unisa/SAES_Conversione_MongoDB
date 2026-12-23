/**
 * Il servizio Reservation vero, su un database MongoDB temporaneo. I posti arrivano come il
 * messaggio vero di Event (vendita.attivazione-richiesta); i token li firma un finto Identity.
 * Con `namespace` partono anche i lavori di RabbitMQ, su code separate da quelle del sito.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApplication } from '../../packages/service-runtime/dist/index.js';
import { message } from '../../packages/event-contracts/dist/index.js';
import { AppModule } from '../../services/reservations/dist/app.module.js';
import { collections, seatKey } from '../../services/reservations/dist/collections.js';
import { readReservationsConfig } from '../../services/reservations/dist/config.js';
import { SaleMessages } from '../../services/reservations/dist/sales/messages.js';
import { applyMongoSchema } from '../../services/reservations/dist/mongo-schema.js';
import { ReservationTimer } from '../../services/reservations/dist/reservations/timer.js';
import { jsonRequest, testIdentity } from './identity.mjs';
import { mongoDatabase } from './mongo-database.mjs';

const DAY = 86_400_000;
export const customer = {
  roles: ['customer'],
  aud: ['eventflow-reservations', 'eventflow-orders', 'eventflow-payments', 'eventflow-tickets'],
};

/** I posti di una vendita: `seats` posti, 50 per fila, divisi tra le categorie date. */
export function saleSnapshot({
  seats = 8,
  categories,
  organizerId = randomUUID(),
  ...overrides
} = {}) {
  const now = Date.now();
  const kinds = categories ?? [{ id: 'standard', name: 'Platea', priceMinor: 2500 }];
  // I posti stanno solo nelle categorie senza quantità: le altre contano i biglietti.
  const seated = kinds.filter((kind) => kind.quantity === undefined);
  return {
    organizationId: organizerId,
    title: 'Concerto di prova',
    currency: 'EUR',
    timeZone: 'Europe/Rome',
    venueName: 'Teatro di prova',
    city: 'Salerno',
    address: 'Via Roma 1',
    startsAt: new Date(now + DAY).toISOString(),
    endsAt: new Date(now + DAY + 10_800_000).toISOString(),
    salesStartsAt: new Date(now - DAY).toISOString(),
    salesEndsAt: new Date(now + DAY - 3_600_000).toISOString(),
    categories: kinds,
    seats: Array.from({ length: seats }, (_, i) => ({
      seatId: `r${Math.floor(i / 50) + 1}-s${(i % 50) + 1}`,
      row: Math.floor(i / 50) + 1,
      number: (i % 50) + 1,
      categoryId: seated[Math.floor((i * seated.length) / seats)].id,
    })),
    ...overrides,
  };
}

export const provision = (id, snapshot) =>
  message('events', 'vendita.attivazione-richiesta', id, 1, snapshot);

/** Event chiede di modificare un evento in vendita (UC-EVT-02, UC-EVT-03). */
export const saleChange = (id, snapshot, changeVersion = 1) =>
  message('events', 'vendita.modifica-richiesta', id, 1, { ...snapshot, changeVersion });

/** Data e luogo come li vede il cliente: quello che conferma prenotando e pagando. */
export const seenEvent = ({ startsAt, venueName, city, address }) => ({
  startsAt: startsAt instanceof Date ? startsAt.toISOString() : startsAt,
  venueName,
  city,
  address,
});
export async function reservationsService({
  namespace,
  identity: given,
  database,
  automaticTimer = false,
  ...overrides
} = {}) {
  const identity = given ?? (await testIdentity());
  let fixture, app;
  async function close() {
    try {
      await app?.close();
    } finally {
      if (!database) await fixture?.close();
      if (!given) await identity.close();
    }
  }
  try {
    fixture = database ?? (await mongoDatabase('reservations', applyMongoSchema));
    const config = readReservationsConfig({
      ...process.env,
      RESERVATIONS_MONGODB_URL: fixture.url,
      IDENTITY_ISSUER: identity.issuer,
      EVENTFLOW_WORKLOAD: namespace ? 'combined' : 'http',
      MESSAGE_NAMESPACE: namespace ?? `eventflow-test-${randomUUID()}`,
      ...overrides,
    });
    app = await createApplication(AppModule.configure(config), { name: 'reservations' });
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const { db } = fixture;
    const data = collections(db);
    const timer = app.get(ReservationTimer);
    // Di solito la scadenza la decide il test: il Timer gira solo quando lo si chiama.
    if (!automaticTimer) await timer.stop();
    const request = (...args) => jsonRequest(origin, ...args);
    const buyer = (subject = `cliente-${randomUUID()}`, claims = {}) =>
      identity.token(subject, { ...customer, ...claims });
    const service = () =>
      identity.token('eventflow-orders', {
        aud: 'eventflow-reservations',
        azp: 'eventflow-orders',
        roles: ['reservations-payment'],
      });

    /** Data e luogo attuali dell'evento; inventati se l'evento non esiste. */
    async function facts(eventId) {
      const sale = eventId && (await data.sales.findOne({ _id: eventId }));
      const place = { venueName: 'Teatro di prova', city: 'Salerno', address: 'Via Roma 1' };
      return { startsAt: sale?.startsAt ?? new Date(), ...place, ...sale?.place };
    }
    /** Quello che il cliente vede e conferma: evento e totale ai prezzi attuali. */
    async function offer(id, { seatIds, tickets }) {
      const eventId = id.toLowerCase();
      const sale = await data.sales.findOne({ _id: eventId });
      const prices = new Map(sale?.categories.map(({ id, priceMinor }) => [id, priceMinor]));
      const seats = seatIds
        ? await data.seats.find({ eventId, seatId: { $in: seatIds } }).toArray()
        : [];
      const totalMinor = [
        ...seats.map(({ categoryId }) => prices.get(categoryId)),
        ...(tickets ?? []).map(
          ({ categoryId, quantity }) => (prices.get(categoryId) ?? 0) * quantity,
        ),
      ].reduce((sum, price) => sum + price, 0);
      return { event: seenEvent(await facts(eventId)), totalMinor };
    }

    return {
      app,
      db,
      data,
      fixture,
      identity,
      origin,
      timer,
      request,
      buyer,
      service,
      close,
      /** Mette in vendita un evento come farebbe Event e restituisce il suo id. */
      async sale(options = {}) {
        const id = options.id ?? randomUUID();
        delete options.id;
        const snapshot = saleSnapshot(options);
        await app.get(SaleMessages).handle(provision(id, snapshot));
        assert.ok(await data.sales.findOne({ _id: id }), 'La vendita non è stata creata');
        return { id, organizerId: snapshot.organizationId, snapshot };
      },
      /**
       * Prenota confermando la data, il luogo e il totale che la pagina mostrerebbe adesso.
       * `confirmed` sostituisce quello che il cliente conferma.
       */
      async reserve(token, eventId, choice, key = randomUUID(), target = origin, confirmed = {}) {
        const input = Array.isArray(choice) ? { seatIds: choice } : choice;
        return jsonRequest(
          target,
          '/api/v1/reservations',
          token,
          'POST',
          { eventId, ...input, ...(await offer(eventId, input)), ...confirmed },
          key,
        );
      },
      event: async (eventId) => seenEvent(await facts(eventId)),
      /** Chiamate di Order: avvio del pagamento ed esito. */
      async pay(reservationId, buyerSubject, orderId = randomUUID(), event) {
        const reservation = await data.reservations.findOne({ _id: reservationId });
        const result = await request(
          `/internal/reservations/${reservationId}/payment`,
          await service(),
          'POST',
          { orderId, buyerSubject, event: event ?? seenEvent(await facts(reservation?.eventId)) },
        );
        return { ...result, orderId };
      },
      /** Event chiede una modifica: restituisce la risposta che Event riceverebbe. */
      async change(eventId, snapshot, changeVersion = 1) {
        const request = saleChange(eventId, snapshot, changeVersion);
        await app.get(SaleMessages).handle(request);
        const [answer] = await db
          .collection('outbox')
          .find({ 'envelope.causationId': request.eventId })
          .toArray();
        assert.ok(answer, 'La modifica non ha avuto risposta');
        return answer.envelope;
      },
      settle: async (reservationId, orderId, outcome, verifiedAt = new Date().toISOString()) =>
        request(
          `/internal/reservations/${reservationId}/payment-outcome`,
          await service(),
          'POST',
          {
            orderId,
            outcome,
            ...(outcome === 'ACCETTATO' ? { verifiedAt } : {}),
          },
        ),
      stored: (id) => data.reservations.findOne({ _id: id }),
      seat: (eventId, seatId) => data.seats.findOne({ _id: seatKey(eventId, seatId) }),
      countSeats: (eventId, state) => data.seats.countDocuments({ eventId, state }),
      /** Sposta nel passato la scadenza originaria (o la porta a `expiresAt`). */
      expireAt: (id, expiresAt = new Date(Date.now() - 1)) =>
        data.reservations.updateOne(
          { _id: id },
          { $set: { expiresAt, createdAt: new Date(+expiresAt - 600_000) } },
        ),
      /** Sposta nel passato il tempo massimo di attesa del pagamento. */
      paymentDeadlineAt: (id, deadline = new Date(Date.now() - 1)) =>
        data.reservations.updateOne(
          { _id: id },
          {
            $set: {
              'payment.deadline': deadline,
              'payment.startedAt': new Date(+deadline - 600_000),
            },
          },
        ),
      /** I messaggi usciti dal servizio, di un certo tipo e per una certa prenotazione. */
      messages: (aggregateId, eventType) =>
        db
          .collection('outbox')
          .find({ 'envelope.aggregateId': aggregateId, 'envelope.eventType': eventType })
          .map((item) => item.envelope)
          .toArray(),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
