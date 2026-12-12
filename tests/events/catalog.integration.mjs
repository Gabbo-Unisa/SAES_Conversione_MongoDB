/** UC-CAT-01 (catalogo pubblico), UC-ADM-04 (ricerca dell'amministratore) e stati automatici. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { listingFields } from '../../services/events/dist/events/configuration.js';
import { configuration, daysFromNow, eventsService } from '../helpers/events-service.mjs';

let events, admin, verdi, arena, music, theatre, live;
const titles = (result) => result.events.map((event) => event.title);
const search = (query = '') => events.ok(`/api/v1/events?${query}`);
const platform = (query = '') => events.ok(`/api/v1/admin/events?${query}`, admin);
const config = (startsAt, changes = {}) => ({
  startsAt,
  endsAt: startsAt.replace('T18', 'T22'),
  salesEndsAt: startsAt,
  ...changes,
});

before(async () => {
  events = await eventsService();
  admin = await events.admin();
  verdi = await events.organizer('Teatro Verdi Srl');
  arena = await events.organizer('Arena Eventi');
  music = await events.category('Musica');
  theatre = await events.category('Teatro');
  const cheap = { categories: [{ id: 'standard', name: 'Posto unico', priceMinor: 1000 }] };
  const layout = { rows: 1, columns: 2, defaultCategoryId: 'standard', overrides: [] };
  live = {
    concerto: await events.published(verdi, {
      title: 'Concerto al 100%',
      description: 'Musica classica',
      categoryId: music.id,
      config: config('2035-06-01T18:00:00.000Z'),
    }),
    amleto: await events.published(verdi, {
      title: 'Amleto',
      description: 'Tragedia in cinque atti',
      categoryId: theatre.id,
      config: config('2035-06-02T18:00:00.000Z', { ...cheap, layout }),
    }),
    festa: await events.published(arena, {
      title: 'Festa del mare',
      description: 'Concerto sulla spiaggia',
      categoryId: music.id,
      config: config('2035-07-01T18:00:00.000Z', {
        venueName: 'Arena del mare',
        city: 'Napoli',
        address: 'Lungomare 1',
      }),
    }),
  };
  await events.readyDraft(verdi, { title: 'Bozza segreta', categoryId: music.id });
});
after(() => events?.close());

test('il catalogo mostra solo gli eventi pubblicati, in ordine di data, senza dati interni', async () => {
  const response = await events.request('/api/v1/events');
  assert.match(response.headers.get('cache-control'), /public, max-age=15/);
  assert.deepEqual(titles(response.body), ['Concerto al 100%', 'Amleto', 'Festa del mare']);
  const [first] = response.body.events;
  assert.deepEqual(first, {
    id: live.concerto.id,
    title: 'Concerto al 100%',
    description: 'Musica classica',
    state: 'PUBBLICATO',
    organizer: { id: verdi.id, name: 'Teatro Verdi Srl' },
    category: { id: music.id, name: 'Musica' },
    venueName: 'Teatro Verdi',
    city: 'Salerno',
    address: 'Piazza Matteo Luciani 1',
    timeZone: 'Europe/Rome',
    startsAt: '2035-06-01T18:00:00.000Z',
    endsAt: '2035-06-01T22:00:00.000Z',
    localDate: '2035-06-01',
    minPriceMinor: 2500,
    currency: 'EUR',
    capacity: 5,
    coverId: live.concerto.coverId,
  });
});

test('testo, città, categoria, organizzatore, date e prezzo si combinano', async () => {
  const found = async (query) => titles(await search(query));
  assert.deepEqual(await found('q=CONCERTO&sort=relevance'), [
    'Concerto al 100%',
    'Festa del mare',
  ]);
  // Il testo è cercato alla lettera: % e . non sono simboli speciali.
  assert.deepEqual(await found('q=%25'), ['Concerto al 100%']);
  assert.deepEqual(await found('q=.*'), []);
  assert.deepEqual(await found('q=arena'), ['Festa del mare']);
  assert.deepEqual(await found('city=napoli'), ['Festa del mare']);
  assert.deepEqual(await found(`categoryId=${theatre.id}`), ['Amleto']);
  assert.deepEqual(await found(`organizerId=${arena.id}`), ['Festa del mare']);
  assert.deepEqual(await found(`organizerId=${verdi.id}&categoryId=${music.id}`), [
    'Concerto al 100%',
  ]);
  assert.deepEqual(await found('from=2035-06-02&to=2035-06-30'), ['Amleto']);
  assert.deepEqual(await found('maxPriceMinor=1500'), ['Amleto']);
  assert.deepEqual((await found('sort=price_asc'))[0], 'Amleto');
  for (const query of [
    'page=0',
    'pageSize=1000',
    'from=2035-02-30',
    'from=2035-07-01&to=2035-06-01',
    'minPriceMinor=5&maxPriceMinor=1',
    'q=a&q=b',
    'categoryId=musica',
    'sconosciuto=x',
  ])
    assert.equal((await events.request(`/api/v1/events?${query}`)).status, 422, query);
});

test('i filtri disponibili contano gli eventi senza escludere le altre scelte', async () => {
  const { facets } = await search(`city=salerno&categoryId=${music.id}`);
  assert.deepEqual(
    facets.cities.map(({ value, count }) => [value, count]),
    [
      ['Napoli', 1],
      ['Salerno', 1],
    ],
  );
  assert.deepEqual(Object.fromEntries(facets.categories.map(({ name, count }) => [name, count])), {
    Musica: 1,
    Teatro: 1,
  });
  assert.deepEqual(facets.organizers, [{ id: verdi.id, name: 'Teatro Verdi Srl', count: 1 }]);
  assert.deepEqual(facets.price, { min: 2500, max: 2500 });
});

test('le pagine sono stabili e una pagina oltre la fine è vuota', async () => {
  const first = await search('pageSize=2');
  const second = await search('pageSize=2&page=2');
  assert.equal(first.total, 3);
  assert.equal(first.pages, 2);
  assert.deepEqual([...titles(first), ...titles(second)], titles(await search()));
  assert.deepEqual((await search('pageSize=2&page=9')).events, []);
});

test('il dettaglio aggiunge vendita e categorie di biglietto; le bozze non esistono', async () => {
  const detail = await events.ok(`/api/v1/events/${live.concerto.id}`);
  assert.equal(detail.salesStartsAt, '2035-05-01T09:00:00.000Z');
  assert.deepEqual(detail.ticketCategories, [
    { id: 'standard', name: 'Platea', priceMinor: 2500, seats: 4 },
    { id: 'front', name: 'Prima fila', priceMinor: 4000, seats: 1 },
  ]);
  const draft = await events.readyDraft(verdi);
  const hidden = await events.request(`/api/v1/events/${draft.id}`);
  assert.equal(hidden.status, 404);
  assert.equal(hidden.headers.get('cache-control'), 'no-store');
  assert.equal((await events.request(`/api/v1/events/${randomUUID()}`)).status, 404);
  assert.equal((await events.request('/api/v1/events/non-un-id')).status, 422);
});

test('categoria e organizzatore rinominati cambiano subito in tutti gli eventi', async () => {
  const { id } = await events.category('Nome vecchio');
  const event = await events.published(arena, { title: 'Rinominato', categoryId: id });
  await events.ok(`/api/v1/admin/categories/${id}`, admin, 'PATCH', { name: 'Nome nuovo' });
  assert.equal((await events.ok(`/api/v1/events/${event.id}`)).category.name, 'Nome nuovo');
  await events.data.events.deleteOne({ _id: event.id });
});

test('In corso e Concluso sono automatici: i conclusi escono dal catalogo ma restano leggibili', async () => {
  const event = await events.published(arena, { title: 'Evento nel tempo', categoryId: music.id });
  const state = async () => (await events.ok(`/api/v1/events/${event.id}`)).state;
  const listed = async () => titles(await search('q=tempo'));
  const administered = async (value) => titles(await platform(`q=tempo&state=${value}`));
  assert.equal(await state(), 'PUBBLICATO');
  assert.deepEqual(await administered('PUBBLICATO'), ['Evento nel tempo']);
  await events.reschedule(event.id, daysFromNow(-1), daysFromNow(1));
  assert.equal(await state(), 'IN_CORSO');
  assert.deepEqual(await listed(), ['Evento nel tempo']);
  assert.deepEqual(await administered('IN_CORSO'), ['Evento nel tempo']);
  assert.deepEqual(await administered('PUBBLICATO'), []);
  await events.reschedule(event.id, daysFromNow(-2), daysFromNow(-1));
  assert.equal(await state(), 'CONCLUSO');
  assert.deepEqual(await listed(), []);
  assert.deepEqual(await administered('CONCLUSO'), ['Evento nel tempo']);
  await events.data.events.deleteOne({ _id: event.id });
});

test('UC-ADM-04: l’amministratore cerca tra tutti gli eventi, mai tra le bozze', async () => {
  const all = await platform();
  assert.deepEqual(titles(all), ['Festa del mare', 'Amleto', 'Concerto al 100%']);
  assert.deepEqual(titles(await platform(`organizerId=${verdi.id}&categoryId=${theatre.id}`)), [
    'Amleto',
  ]);
  assert.deepEqual(titles(await platform('from=2035-06-02&to=2035-06-02')), ['Amleto']);
  assert.deepEqual(titles(await platform('q=segreta')), []);
  const paged = await platform('pageSize=2&page=2');
  assert.deepEqual([paged.events.length, paged.total, paged.pages], [1, 3, 2]);
  const detail = await events.ok(`/api/v1/admin/events/${live.amleto.id}`, admin);
  assert.deepEqual(detail.ticketCategories, [
    { id: 'standard', name: 'Posto unico', priceMinor: 1000, seats: 2 },
  ]);
  const draft = await events.readyDraft(verdi);
  assert.equal((await events.request(`/api/v1/admin/events/${draft.id}`, admin)).status, 404);
  assert.equal((await events.request('/api/v1/admin/events?state=BOZZA', admin)).status, 422);
  const { organizations } = await events.ok('/api/v1/admin/published-events', admin);
  assert.deepEqual(
    Object.fromEntries(organizations.map((item) => [item.organizationId, item.publishedEvents])),
    { [verdi.id]: 2, [arena.id]: 1 },
  );
  for (const path of ['events', `events/${live.amleto.id}`, 'published-events'])
    assert.equal((await events.request(`/api/v1/admin/${path}`, verdi.auth)).status, 403, path);
});

test('il giorno è quello del luogo e il prezzo minimo ignora i posti non in vendita', () => {
  const { categories } = configuration();
  const listing = listingFields(
    { startsAt: new Date('2035-06-01T22:30:00Z'), timeZone: 'Europe/Rome', categories },
    [{ categoryId: 'front', priceMinor: 4000 }],
  );
  assert.equal(listing.localDate, '2035-06-02');
  assert.equal(listing.minPriceMinor, 4000);
  assert.equal(listing.capacity, 1);
  assert.deepEqual(
    listing.ticketCategories.map(({ seats }) => seats),
    [0, 1],
  );
});
