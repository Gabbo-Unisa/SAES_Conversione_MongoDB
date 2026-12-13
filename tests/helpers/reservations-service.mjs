/**
 * Il servizio Reservation vero, su un database MongoDB temporaneo. I posti arrivano come il
 * messaggio vero di Event (SaleProvisionRequested.v1); i token li firma un finto Identity.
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
  return {
    organizationId: organizerId,
    title: 'Concerto di prova',
    currency: 'EUR',
    timeZone: 'Europe/Rome',
    startsAt: new Date(now + DAY).toISOString(),
    endsAt: new Date(now + DAY + 10_800_000).toISOString(),
    salesStartsAt: new Date(now - DAY).toISOString(),
    salesEndsAt: new Date(now + DAY - 3_600_000).toISOString(),
    seats: Array.from({ length: seats }, (_, i) => {
      const kind = kinds[Math.floor((i * kinds.length) / seats)];
      return {
        seatId: `r${Math.floor(i / 50) + 1}-s${(i % 50) + 1}`,
        row: Math.floor(i / 50) + 1,
        number: (i % 50) + 1,
        categoryId: kind.id,
        categoryName: kind.name,
        priceMinor: kind.priceMinor,
      };
    }),
    ...overrides,
  };
}

export const provision = (id, snapshot) =>
  message('events', 'SaleProvisionRequested.v1', id, 1, snapshot);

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
      reserve: (token, eventId, choice, key = randomUUID(), target = origin) =>
        jsonRequest(
          target,
          '/api/v1/reservations',
          token,
          'POST',
          { eventId, ...(Array.isArray(choice) ? { seatIds: choice } : choice) },
          key,
        ),
      /** Chiamate di Order: avvio del pagamento ed esito. */
      async pay(reservationId, buyerSubject, orderId = randomUUID()) {
        const result = await request(
          `/internal/reservations/${reservationId}/payment`,
          await service(),
          'POST',
          { orderId, buyerSubject },
        );
        return { ...result, orderId };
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
              'payment.startedAt': new Date(+deadline - 120_000),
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
