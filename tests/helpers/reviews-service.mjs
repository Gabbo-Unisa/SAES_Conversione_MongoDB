/**
 * Il servizio Review vero, su un database MongoDB temporaneo. I token li firma un finto Identity
 * (tests/helpers/identity.mjs); le date degli eventi e gli ingressi arrivano con i messaggi, come
 * quelli veri.
 */
import { randomUUID } from 'node:crypto';
import { createApplication } from '../../packages/service-runtime/dist/index.js';
import { message } from '../../packages/event-contracts/dist/index.js';
import { AppModule } from '../../services/reviews/dist/app.module.js';
import { collections } from '../../services/reviews/dist/collections.js';
import { readReviewsConfig } from '../../services/reviews/dist/config.js';
import { ReviewsMessages } from '../../services/reviews/dist/consumer.js';
import { applyMongoSchema } from '../../services/reviews/dist/mongo-schema.js';
import { testIdentity } from './identity.mjs';
import { mongoDatabase } from './mongo-database.mjs';

const HOUR = 3_600_000;

export async function reviewsService() {
  const identity = await testIdentity();
  let fixture, app;
  async function close() {
    try {
      await app?.close();
    } finally {
      await fixture?.close();
      await identity.close();
    }
  }
  try {
    fixture = await mongoDatabase('reviews', applyMongoSchema);
    const config = readReviewsConfig({
      ...process.env,
      REVIEWS_MONGODB_URL: fixture.url,
      IDENTITY_ISSUER: identity.issuer,
      EVENTFLOW_WORKLOAD: 'http',
      MESSAGE_NAMESPACE: `eventflow-test-${randomUUID()}`,
    });
    app = await createApplication(AppModule.configure(config), { name: 'reviews' });
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const { db, client } = fixture;
    const messages = app.get(ReviewsMessages);

    /** Il token di un cliente (il sito di Review accetta solo token con questo destinatario). */
    const customer = (subject, claims = {}) =>
      identity.token(subject, {
        aud: 'eventflow-reviews',
        roles: ['customer'],
        given_name: 'Mario',
        family_name: 'Rossi',
        ...claims,
      });

    async function request(method, path, auth, body) {
      const response = await fetch(origin + path, {
        method,
        headers: {
          ...(auth ? { authorization: `Bearer ${auth}` } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          connection: 'close',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, headers: response.headers, body: await response.json() };
    }

    /** Il messaggio di un evento come lo pubblica Event. */
    function eventMessage({
      id = randomUUID(),
      title = 'Concerto d’estate',
      startsAt = new Date(Date.now() - 5 * HOUR).toISOString(),
      endsAt = new Date(+new Date(startsAt) + 3 * HOUR).toISOString(),
      status = 'PUBBLICATO',
      version = 1,
      type = 'evento.pubblicato',
    } = {}) {
      return message('events', type, id, version, {
        eventId: id,
        organizerId: randomUUID(),
        title,
        status,
        schedule: {
          startsAt,
          endsAt,
          timeZone: 'Europe/Rome',
          city: 'Salerno',
          address: 'Piazza Matteo Luciani 1',
        },
        capacity: 10,
      });
    }
    /** Un evento già concluso (di base) o ancora da venire (`future: true`). */
    async function published({ future = false, ...options } = {}) {
      const startsAt = new Date(Date.now() + (future ? 48 : -5) * HOUR).toISOString();
      const envelope = eventMessage({ startsAt, ...options });
      await messages.handle(envelope);
      return { id: envelope.aggregateId };
    }

    /** ingresso.registrato come lo pubblica Ticket. */
    function entered(event, customerId, { ticketId = randomUUID() } = {}) {
      return message('tickets', 'ingresso.registrato', ticketId, 1, {
        ticketId,
        eventId: event.id,
        organizerId: randomUUID(),
        customerId,
        enteredAt: new Date(Date.now() - 4 * HOUR).toISOString(),
      });
    }
    /** Il cliente è entrato all'evento con uno dei suoi biglietti. */
    async function attended(event, customerId) {
      await messages.handle(entered(event, customerId));
    }

    return {
      ...{ db, client, data: collections(db), messages, identity, close },
      ...{ customer, request, eventMessage, published, entered, attended },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
