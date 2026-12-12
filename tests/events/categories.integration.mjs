/** UC-ADM-02: categorie di evento, anche con richieste contemporanee. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { eventsService } from '../helpers/events-service.mjs';

const CATEGORIES = '/api/v1/admin/categories';
let events, admin;
before(async () => {
  events = await eventsService();
  admin = await events.admin();
});
after(() => events?.close());

const find = async (id) =>
  (await events.ok(CATEGORIES, admin)).categories.find((category) => category.id === id);

test('una categoria nasce attiva, si rinomina con lo stesso id e ha un nome unico', async () => {
  const created = await events.request(CATEGORIES, admin, 'POST', {
    name: '  Musica   dal vivo ',
    description: 'Concerti e festival',
  });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body, {
    id: created.body.id,
    name: 'Musica dal vivo',
    description: 'Concerti e festival',
    active: true,
    publishedEvents: 0,
  });
  const path = `${CATEGORIES}/${created.body.id}`;
  // Eccezione 4a: il nome non può ripetersi, nemmeno cambiando le maiuscole.
  const duplicate = await events.request(CATEGORIES, admin, 'POST', { name: 'MUSICA DAL VIVO' });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'CATEGORY_NAME_TAKEN');
  const renamed = await events.ok(path, admin, 'PATCH', { name: 'Musica Dal Vivo' });
  assert.equal(renamed.id, created.body.id);
  assert.equal(renamed.name, 'Musica Dal Vivo');
  const other = await events.category();
  assert.equal(
    (await events.request(path, admin, 'PATCH', { name: other.name.toUpperCase() })).status,
    409,
  );
  assert.equal((await events.request(CATEGORIES, admin, 'POST', { name: ' ' })).status, 422);
});

test('due richieste contemporanee con lo stesso nome creano una sola categoria', async () => {
  const results = await Promise.all(
    ['Danza', 'DANZA', 'danza'].map((name) => events.request(CATEGORIES, admin, 'POST', { name })),
  );
  assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409, 409]);
});

test('solo l’amministratore gestisce le categorie; il gestore vede quelle attive', async () => {
  const owner = await events.organizer();
  const { id } = await events.category();
  for (const [path, method, body] of [
    [CATEGORIES, 'GET'],
    [CATEGORIES, 'POST', { name: 'Abusiva' }],
    [`${CATEGORIES}/${id}`, 'PATCH', { name: 'Abusiva' }],
    [`${CATEGORIES}/${id}/deactivate`, 'POST'],
    [`${CATEGORIES}/${id}`, 'DELETE'],
  ])
    assert.equal((await events.request(path, owner.auth, method, body)).status, 403, path);
  assert.equal((await events.request(CATEGORIES)).status, 401);
  await events.ok(`${CATEGORIES}/${id}/deactivate`, admin, 'POST');
  const ids = async () =>
    (await events.ok('/api/v1/event-categories', owner.auth)).categories.map((item) => item.id);
  assert.equal((await ids()).includes(id), false);
  assert.equal((await events.ok(`${CATEGORIES}/${id}/reactivate`, admin, 'POST')).active, true);
  assert.ok((await ids()).includes(id));
});

test('disattivata: i pubblicati la mantengono, le bozze devono sceglierne un’altra', async () => {
  const owner = await events.organizer();
  const { id, name } = await events.category();
  const live = await events.published(owner, { categoryId: id });
  const draft = await events.readyDraft(owner, { categoryId: id });
  assert.equal((await find(id)).publishedEvents, 1);
  await events.ok(`${CATEGORIES}/${id}/deactivate`, admin, 'POST');
  assert.equal((await events.ok(`/api/v1/events/${live.id}`)).category.name, name);
  // Un evento pubblicato si può ancora modificare senza cambiare categoria.
  await events.ok(live.path, owner.auth, 'PATCH', {
    title: 'Concerto d’estate',
    description: 'Programma aggiornato.',
    categoryId: id,
  });
  const check = await events.ok(`${draft.path}/publication`, owner.auth);
  assert.equal(check.summary, null);
  assert.deepEqual(
    check.problems.map((problem) => problem.section),
    ['details'],
  );
  const refused = await events.request(`${draft.path}/publication`, owner.auth, 'POST', {
    revision: draft.revision,
  });
  assert.equal(refused.status, 422);
  // Nemmeno un evento nuovo la può scegliere (UC-EVT-01, eccezione 4b).
  const created = await events.request(owner.path, owner.auth, 'POST', {
    title: 'Evento nuovo',
    categoryId: id,
  });
  assert.equal(created.status, 422);
  assert.equal(created.body.code, 'CATEGORY_NOT_ACTIVE');
});

test('si elimina solo se nessun evento pubblicato la usa; le bozze restano senza', async () => {
  const owner = await events.organizer();
  const used = await events.category();
  await events.published(owner, { categoryId: used.id });
  const refused = await events.request(`${CATEGORIES}/${used.id}`, admin, 'DELETE');
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'CATEGORY_IN_USE');
  assert.match(refused.body.message, /disattivarla/);
  assert.ok(await find(used.id));
  const free = await events.category();
  const draft = await events.readyDraft(owner, { categoryId: free.id });
  await events.ok(`${CATEGORIES}/${free.id}`, admin, 'DELETE');
  const view = await events.ok(draft.path, owner.auth);
  assert.equal(view.categoryId, free.id);
  assert.equal(view.category, null);
  assert.equal((await events.request(`${CATEGORIES}/${free.id}`, admin, 'DELETE')).status, 404);
  assert.equal(
    (await events.request(`${CATEGORIES}/${randomUUID()}/deactivate`, admin, 'POST')).status,
    404,
  );
});

test('pubblicazione ed eliminazione nello stesso momento: ne passa una sola', async () => {
  const owner = await events.organizer();
  for (let round = 0; round < 8; round++) {
    const { id } = await events.category();
    const draft = await events.readyDraft(owner, { categoryId: id });
    const [publication, removal] = await Promise.all([
      events.request(`${draft.path}/publication`, owner.auth, 'POST', { revision: draft.revision }),
      events.request(`${CATEGORIES}/${id}`, admin, 'DELETE'),
    ]);
    const outcome = [publication.status, removal.status].join();
    // Mai entrambe: un evento in vendita avrebbe una categoria che non esiste più.
    assert.ok(['201,409', '422,200'].includes(outcome), outcome);
    assert.equal(!!(await find(id)), publication.status === 201);
  }
});
