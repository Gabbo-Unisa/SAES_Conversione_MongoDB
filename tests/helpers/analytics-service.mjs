/**
 * Il servizio Analytics vero, su un database MongoDB temporaneo. I token li firma un finto Identity
 * (tests/helpers/identity.mjs); i dati arrivano con i messaggi, come quelli veri.
 */
import { randomUUID } from 'node:crypto';
import { createApplication } from '../../packages/service-runtime/dist/index.js';
import {
  commissionOf,
  IDENTITY_EVENTS,
  message,
} from '../../packages/event-contracts/dist/index.js';
import { AppModule } from '../../services/analytics/dist/app.module.js';
import { collections } from '../../services/analytics/dist/collections.js';
import { readAnalyticsConfig } from '../../services/analytics/dist/config.js';
import { AnalyticsMessages } from '../../services/analytics/dist/consumer.js';
import { applyMongoSchema } from '../../services/analytics/dist/mongo-schema.js';
import { testIdentity } from './identity.mjs';
import { mongoDatabase } from './mongo-database.mjs';

export async function analyticsService() {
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
    fixture = await mongoDatabase('analytics', applyMongoSchema);
    const config = readAnalyticsConfig({
      ...process.env,
      ANALYTICS_MONGODB_URL: fixture.url,
      IDENTITY_ISSUER: identity.issuer,
      EVENTFLOW_WORKLOAD: 'http',
      MESSAGE_NAMESPACE: `eventflow-test-${randomUUID()}`,
    });
    app = await createApplication(AppModule.configure(config), { name: 'analytics' });
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const { db, client } = fixture;
    const messages = app.get(AnalyticsMessages);

    const token = (subject, claims = {}) =>
      identity.token(subject, { aud: 'eventflow-analytics', ...claims });
    const manager = (organizerId, claims = {}) =>
      token(`gestore-${organizerId}`, {
        roles: ['organizer'],
        organizer_id: organizerId,
        ...claims,
      });
    const admin = () => token('amministratore', { roles: ['admin'] });

    async function request(path, auth) {
      const response = await fetch(origin + path, {
        headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), connection: 'close' },
      });
      return { status: response.status, headers: response.headers, body: await response.json() };
    }

    /** Un organizzatore come lo annuncia Identity (UC-ADM-01). */
    async function organizer(name = 'Organizzatore di prova') {
      const id = randomUUID();
      await messages.handle(
        message('identity', IDENTITY_EVENTS.organizerRegistered, id, 1, {
          organizerId: id,
          name,
          contactEmail: 'contatti@eventflow.test',
          manager: {
            userId: `gestore-${id}`,
            email: 'gestore@eventflow.test',
            givenName: 'Gestore',
            familyName: 'Prova',
          },
        }),
      );
      return { id, name, auth: await manager(id) };
    }

    /** Il messaggio di un evento come lo pubblica Event. */
    function eventMessage(
      owner,
      {
        id = randomUUID(),
        title = 'Concerto d’estate',
        startsAt = '2035-06-01T18:00:00.000Z',
        endsAt = new Date(+new Date(startsAt) + 3 * 3_600_000).toISOString(),
        status = 'PUBBLICATO',
        capacity = 10,
        version = 1,
        type = 'evento.pubblicato',
      } = {},
    ) {
      return message('events', type, id, version, {
        eventId: id,
        organizerId: owner.id,
        title,
        status,
        schedule: {
          startsAt,
          endsAt,
          timeZone: 'Europe/Rome',
          city: 'Salerno',
          address: 'Piazza Matteo Luciani 1',
        },
        capacity,
      });
    }
    async function published(owner, options) {
      const envelope = eventMessage(owner, options);
      await messages.handle(envelope);
      return { id: envelope.aggregateId, owner };
    }

    /** ordine.completato come lo pubblica Order, con la commissione del 5%. */
    function completed(event, { orderId = randomUUID(), totalMinor = 5000, ...changes } = {}) {
      const { basisPoints, commissionMinor, netMinor } = commissionOf(totalMinor, 500);
      return message('orders', 'ordine.completato', orderId, 3, {
        orderId,
        eventId: event.id,
        organizerId: event.owner.id,
        ticketCount: 2,
        currency: 'EUR',
        totalMinor,
        commissionBasisPoints: basisPoints,
        commissionMinor,
        netMinor,
        paidAt: '2026-11-05T10:01:00.000Z',
        completedAt: '2026-11-05T10:01:02.000Z',
        ...changes,
      });
    }

    /** ingresso.registrato come lo pubblica Ticket. */
    function entered(event, { ticketId = randomUUID(), customerId = 'cliente-prova' } = {}) {
      return message('tickets', 'ingresso.registrato', ticketId, 1, {
        ticketId,
        eventId: event.id,
        organizerId: event.owner.id,
        customerId,
        enteredAt: '2035-06-01T17:00:00.000Z',
      });
    }

    return {
      ...{ db, client, data: collections(db), messages, identity, close },
      ...{ token, manager, admin, request },
      ...{ organizer, eventMessage, published, completed, entered },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
