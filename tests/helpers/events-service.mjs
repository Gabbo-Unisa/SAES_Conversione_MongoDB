/**
 * Il servizio Event vero, su un database MongoDB temporaneo. I token li firma un finto Identity
 * (tests/helpers/identity.mjs); organizzatori e conferme di vendita arrivano come i messaggi veri.
 * Con `namespace` partono anche i lavori di RabbitMQ, su code separate da quelle del sito.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApplication } from '../../packages/service-runtime/dist/index.js';
import { IDENTITY_EVENTS, message } from '../../packages/event-contracts/dist/index.js';
import { AppModule } from '../../services/events/dist/app.module.js';
import { collections } from '../../services/events/dist/collections.js';
import { readEventsConfig } from '../../services/events/dist/config.js';
import { EventMessages } from '../../services/events/dist/messages.js';
import { applyMongoSchema } from '../../services/events/dist/mongo-schema.js';
import { testIdentity } from './identity.mjs';
import { mongoDatabase } from './mongo-database.mjs';

const DAY = 86_400_000;

/** Luogo, date e posti validi: 5 posti su due file, uno disattivato. */
export function configuration(changes = {}) {
  return {
    venueName: 'Teatro Verdi',
    city: 'Salerno',
    address: 'Piazza Matteo Luciani 1',
    timeZone: 'Europe/Rome',
    startsAt: '2035-06-01T18:00:00.000Z',
    endsAt: '2035-06-01T21:00:00.000Z',
    salesStartsAt: '2035-05-01T09:00:00.000Z',
    salesEndsAt: '2035-06-01T17:30:00.000Z',
    currency: 'EUR',
    categories: [
      { id: 'standard', name: 'Platea', priceMinor: 2500 },
      { id: 'front', name: 'Prima fila', priceMinor: 4000 },
    ],
    layout: {
      rows: 2,
      columns: 3,
      defaultCategoryId: 'standard',
      overrides: [
        { row: 1, number: 1, categoryId: 'front', disabled: false },
        { row: 2, number: 3, categoryId: 'standard', disabled: true },
      ],
    },
    ...changes,
  };
}

/** Date relative a oggi, in giorni: servono per gli eventi in corso e conclusi. */
export const daysFromNow = (days) => new Date(Date.now() + days * DAY);

export async function eventsService({ namespace, ...overrides } = {}) {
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
    fixture = await mongoDatabase('events', applyMongoSchema);
    const config = readEventsConfig({
      ...process.env,
      EVENTS_MONGODB_URL: fixture.url,
      IDENTITY_ISSUER: identity.issuer,
      EVENTFLOW_WORKLOAD: namespace ? 'combined' : 'http',
      MESSAGE_NAMESPACE: namespace ?? `eventflow-test-${randomUUID()}`,
      ...overrides,
    });
    app = await createApplication(AppModule.configure(config), { name: 'events' });
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const { db, client } = fixture;
    const data = collections(db);
    const messages = app.get(EventMessages);

    const token = (subject, claims = {}) =>
      identity.token(subject, { aud: 'eventflow-events', ...claims });
    const manager = (organizerId, claims = {}) =>
      token(`gestore-${organizerId}`, {
        roles: ['organizer'],
        organizer_id: organizerId,
        ...claims,
      });
    const admin = () => token('amministratore', { roles: ['admin'] });

    async function request(path, auth, method = 'GET', body, headers = {}) {
      const response = await fetch(origin + path, {
        method,
        headers: {
          ...(auth ? { authorization: `Bearer ${auth}` } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          connection: 'close',
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, headers: response.headers, body: await response.json() };
    }
    /** Come request, ma pretende che la richiesta riesca e restituisce solo il contenuto. */
    async function ok(...args) {
      const result = await request(...args);
      assert.ok(result.status < 300, `${args[2] ?? 'GET'} ${args[0]}: ${JSON.stringify(result)}`);
      return result.body;
    }
    /** Un organizzatore come lo registra l'amministratore in Identity (UC-ADM-01). */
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
      const auth = await manager(id);
      return { id, name, auth, path: `/api/v1/organizations/${id}/events` };
    }
    const category = async (name = `Categoria ${randomUUID().slice(0, 8)}`) =>
      ok('/api/v1/admin/categories', await admin(), 'POST', { name });

    /** Una locandina già caricata, scritta nel database: l'archivio S3 si prova in covers. */
    async function addCover(eventId) {
      const _id = randomUUID();
      await data.covers.insertOne({
        _id,
        eventId,
        objectKey: `prova/${_id}.webp`,
        width: 640,
        height: 480,
        bytes: 1000,
        isPublic: false,
        createdAt: new Date(),
      });
      await data.events.updateOne(
        { _id: eventId },
        { $set: { coverId: _id }, $inc: { revision: 1 } },
      );
      return _id;
    }
    /** Una bozza completa, pronta per la pubblicazione. */
    async function readyDraft(owner, { categoryId, config, ...fields } = {}) {
      const created = await ok(owner.path, owner.auth, 'POST', {
        title: 'Concerto d’estate',
        description: 'Musica dal vivo in teatro.',
        categoryId: categoryId ?? (await category()).id,
        ...fields,
      });
      const path = `${owner.path}/${created.id}`;
      await ok(`${path}/configuration`, owner.auth, 'PUT', {
        revision: created.revision,
        configuration: configuration(config),
      });
      const coverId = await addCover(created.id);
      const { revision } = await ok(path, owner.auth);
      return { id: created.id, path, revision, coverId };
    }
    /** L'ultima richiesta di messa in vendita spedita per un evento. */
    async function provisionRequest(eventId) {
      const [row] = await db
        .collection('outbox')
        .find({
          'envelope.aggregateId': eventId,
          'envelope.eventType': 'vendita.attivazione-richiesta',
        })
        .sort({ 'envelope.occurredAt': -1 })
        .limit(1)
        .toArray();
      return row?.envelope;
    }
    /** La conferma di Reservation: i posti sono in vendita, l'evento diventa Pubblicato. */
    async function confirm(eventId) {
      const { publication } = await data.events.findOne({ _id: eventId });
      await messages.handle(
        message('reservations', 'vendita.attivata', eventId, publication.version, {
          snapshotHash: publication.snapshotHash,
        }),
      );
    }
    async function published(owner, options) {
      const draft = await readyDraft(owner, options);
      await ok(`${draft.path}/publication`, owner.auth, 'POST', { revision: draft.revision });
      await confirm(draft.id);
      return draft;
    }
    /**
     * Sposta l'evento nel tempo, come se i giorni fossero passati davvero. Si sposta anche la
     * vendita: il database non accetta una vendita che finisce dopo l'inizio dell'evento.
     */
    const reschedule = (eventId, startsAt, endsAt) =>
      data.events.updateOne(
        { _id: eventId },
        {
          $set: {
            'configuration.startsAt': startsAt,
            'configuration.endsAt': endsAt,
            'configuration.salesStartsAt': new Date(startsAt.getTime() - 30 * DAY),
            'configuration.salesEndsAt': startsAt,
            'listing.localDate': startsAt.toISOString().slice(0, 10),
          },
        },
      );
    return {
      ...{ app, db, client, data, messages, origin, identity, close },
      ...{ token, manager, admin, request, ok },
      ...{ organizer, category, addCover, readyDraft, provisionRequest, confirm, published },
      reschedule,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
