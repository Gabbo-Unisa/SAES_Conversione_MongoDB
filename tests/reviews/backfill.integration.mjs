/** Travaso una tantum dei dati di prima del passo 7b in Review. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { backfillReviews } from '../../scripts/reviews-backfill.mjs';
import { applyMongoSchema } from '../../services/reviews/dist/mongo-schema.js';
import { mongoDatabase } from '../helpers/mongo-database.mjs';

const databases = {};
const opened = [];
before(async () => {
  for (const name of ['events', 'tickets', 'reviews']) {
    // Le sorgenti si leggono soltanto: senza schema bastano i campi che il travaso usa.
    const fixture = await mongoDatabase(
      name,
      name === 'reviews' ? applyMongoSchema : async () => {},
    );
    opened.push(fixture);
    databases[name] = fixture.db;
  }
});
after(() => Promise.all(opened.map((fixture) => fixture.close())));

test('copia una volta sola gli eventi pubblicati e gli ingressi, con il cliente', async () => {
  const [organizer, published, draft, ticket] = Array.from({ length: 4 }, () => randomUUID());
  const startsAt = new Date('2020-06-01T18:00:00.000Z');
  const endsAt = new Date('2020-06-01T21:00:00.000Z');
  await databases.events.collection('events').insertMany([
    {
      _id: published,
      organizerId: organizer,
      title: 'Concerto',
      announcedVersion: 4,
      publication: { state: 'PUBLISHED' },
      configuration: { startsAt, endsAt },
    },
    { _id: draft, organizerId: organizer, title: 'Bozza', publication: null },
  ]);
  const common = { eventId: published, organizerId: organizer };
  await databases.tickets.collection('tickets').insertMany([
    { _id: ticket, ...common, buyerSubject: 'cliente-k', entry: { at: startsAt } },
    { _id: randomUUID(), ...common, buyerSubject: 'cliente-l', entry: null },
  ]);

  assert.deepEqual(await backfillReviews(databases), { events: 1, attendances: 1 });
  const events = await databases.reviews.collection('events').find().toArray();
  assert.deepEqual(
    events.map(({ _id, title, version }) => [_id, title, version]),
    [[published, 'Concerto', 4]],
  );
  const [attendance] = await databases.reviews.collection('attendances').find().toArray();
  assert.deepEqual(
    [attendance._id, attendance.eventId, attendance.customerId],
    [ticket, published, 'cliente-k'],
  );
  // Una seconda volta non fa niente; un dato già arrivato con un messaggio non si sovrascrive.
  assert.equal(await backfillReviews(databases), null);
  await databases.reviews.collection('backfills').deleteMany({});
  await databases.reviews
    .collection('events')
    .updateOne({ _id: published }, { $set: { title: 'Più recente', version: 5 } });
  await backfillReviews(databases);
  assert.equal(
    (await databases.reviews.collection('events').findOne({ _id: published })).title,
    'Più recente',
  );
});
