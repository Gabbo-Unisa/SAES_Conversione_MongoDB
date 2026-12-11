/**
 * Passo 2b: organizzatori (UC-ADM-01), staff (UC-STF-01), password temporanee, disattivazione e
 * scadenza per inattività (UC-ACC-02). Contro il servizio vero, dentro la rete di compose:
 *   docker compose run --rm test-identity
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { MongoClient, ObjectId } from 'mongodb';
import { hashPassword } from 'better-auth/crypto';
import { routeIdentityRequests, TokenVerifier } from '@eventflow/service-runtime';
import {
  identityApi,
  identityRequest,
  signIn,
  signUp,
  uniqueEmail,
  userTokenOf,
} from '../../../tests/helpers/identity-live.mjs';

const PASSWORD = 'password-definitiva';
let client, db;
const verifier = () => new TokenVerifier(process.env.IDENTITY_ISSUER, 'eventflow-identity');

before(async () => {
  routeIdentityRequests(process.env);
  client = await new MongoClient(process.env.IDENTITY_MONGODB_URL).connect();
  db = client.db();
});
after(async () => {
  await client?.close();
});

/** Un amministratore solo per i test, scritto in MongoDB come lo scriverebbe Better Auth. */
async function adminToken() {
  const email = uniqueEmail('admin-test');
  const id = new ObjectId();
  const now = new Date();
  await db.collection('user').insertOne({
    _id: id,
    name: 'Admin Test',
    email,
    emailVerified: true,
    role: 'admin',
    banned: false,
    givenName: 'Admin',
    familyName: 'Test',
    mustChangePassword: false,
    createdAt: now,
    updatedAt: now,
  });
  await db.collection('account').insertOne({
    accountId: id.toHexString(),
    providerId: 'credential',
    userId: id,
    password: await hashPassword(PASSWORD),
    createdAt: now,
    updatedAt: now,
  });
  const signedIn = await signIn(email, PASSWORD);
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body));
  return (await userTokenOf(signedIn.cookie)).token;
}

/** Primo accesso con la password temporanea, poi la password definitiva. */
async function firstAccess(email, temporaryPassword) {
  const signedIn = await signIn(email, temporaryPassword);
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.body));
  const changed = await identityRequest('/change-password', {
    cookie: signedIn.cookie,
    body: { currentPassword: temporaryPassword, newPassword: PASSWORD, revokeOtherSessions: true },
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  return changed.cookie ?? signedIn.cookie;
}

async function registerOrganizer(admin, overrides = {}) {
  const suffix = randomUUID().slice(0, 8);
  return identityApi('/api/v1/admin/organizers', {
    token: admin,
    body: {
      name: `Organizzatore ${suffix}`,
      contactEmail: `contatti-${suffix}@eventflow.test`,
      manager: { givenName: 'Giulia', familyName: 'Verdi', email: uniqueEmail('gestore') },
      ...overrides,
    },
  });
}

/** Un organizzatore con il gestore già entrato: restituisce il suo token. */
async function managerOfNewOrganizer(admin) {
  const created = await registerOrganizer(admin);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const cookie = await firstAccess(
    created.body.credentials.email,
    created.body.credentials.temporaryPassword,
  );
  return { organizer: created.body.organizer, token: (await userTokenOf(cookie)).token };
}

const outbox = (eventType, aggregateId) =>
  db
    .collection('outbox')
    .find({ 'envelope.eventType': eventType, 'envelope.aggregateId': aggregateId })
    .toArray();

test('il primo amministratore esiste dall’installazione, con le credenziali nel file', async () => {
  const email = (process.env.ADMIN_EMAIL ?? 'admin@saes-ops.test').toLowerCase();
  const admin = await db.collection('user').findOne({ email });
  assert.ok(admin, 'manca il primo amministratore');
  assert.equal(admin.role, 'admin');
  assert.ok(process.env.ADMIN_CREDENTIALS_FILE);
});

test('passo 4a: l’installazione annuncia una volta gli addetti già esistenti, per Ticket', async () => {
  const done = await db.collection('backfills').findOne({ _id: 'passo-4a-addetti-a-ticket' });
  assert.ok(done, 'manca il lavoro di installazione');
  const staff = await db
    .collection('user')
    .find({ staffCode: { $type: 'string' }, createdAt: { $lte: done.doneAt } })
    .toArray();
  assert.ok(staff.length >= 1, 'manca l’addetto di prova');
  assert.equal(done.count, staff.length);
  for (const member of staff) {
    const [sent] = (await outbox('addetto.modificato', member.organizerId)).filter(
      (item) => item.envelope.data.userId === member._id.toHexString(),
    );
    assert.ok(sent, 'addetto non annunciato');
    assert.equal(sent.envelope.aggregateVersion, member.staffVersion ?? 1);
    assert.equal(sent.envelope.data.staffCode, member.staffCode);
    assert.equal(sent.envelope.data.active, member.banned !== true);
  }
});

test('organizzatori: solo l’amministratore li registra e li vede', async () => {
  const customer = await signUp({ email: uniqueEmail('cliente-admin') });
  const { token } = await userTokenOf(customer.cookie);
  assert.equal((await identityApi('/api/v1/admin/organizers', { token })).status, 403);
  assert.equal((await identityApi('/api/v1/admin/organizers')).status, 401);
  assert.equal((await registerOrganizer(token)).status, 403);
});

test('UC-ADM-01: organizzatore e gestore insieme; password temporanea da cambiare al primo accesso', async () => {
  const admin = await adminToken();
  const tag = randomUUID().slice(0, 6);
  const created = await registerOrganizer(admin, { name: `  Teatro   della Luna ${tag} ` });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const { organizer, credentials } = created.body;
  // Spazi tolti ai lati e spazi doppi ridotti a uno.
  assert.equal(organizer.name, `Teatro della Luna ${tag}`);
  assert.match(credentials.temporaryPassword, /^[\w]{4}-[\w]{4}-[\w]{4}$/);
  // Il messaggio per il catalogo è nell'outbox, salvato nella stessa transazione.
  const [message] = await outbox('organizzatore.registrato', organizer.id);
  assert.equal(message.envelope.data.manager.email, credentials.email);
  assert.equal(message.envelope.aggregateVersion, 1);
  // Primo accesso: il token non ha ruoli e chiede il cambio della password.
  const signedIn = await signIn(credentials.email, credentials.temporaryPassword);
  assert.equal(signedIn.status, 200);
  const temporary = await userTokenOf(signedIn.cookie);
  const payload = JSON.parse(Buffer.from(temporary.token.split('.')[1], 'base64url').toString());
  assert.deepEqual(payload.roles, []);
  assert.equal(payload.password_change_required, true);
  assert.equal((await identityApi('/api/v1/staff', { token: temporary.token })).status, 403);
  // Dopo il cambio della password: ruolo di gestore e organizzatore nel token.
  const cookie = await firstAccess(credentials.email, credentials.temporaryPassword);
  const user = await verifier().user(`Bearer ${(await userTokenOf(cookie)).token}`);
  assert.deepEqual(user.roles, ['organizer']);
  assert.equal(user.organizerId, organizer.id);
  assert.equal((await signIn(credentials.email, credentials.temporaryPassword)).status, 401);
});

test('UC-ADM-01: denominazione unica senza maiuscole e minuscole, anche con 8 richieste insieme', async () => {
  const admin = await adminToken();
  const base = `Stessa Denominazione ${randomUUID().slice(0, 6)}`;
  const managers = Array.from({ length: 8 }, () => uniqueEmail('gara-nome'));
  const results = await Promise.all(
    managers.map((email, index) =>
      registerOrganizer(admin, {
        name: index % 2 ? base.toUpperCase() : base.toLowerCase(),
        manager: { givenName: 'Gara', familyName: 'Nome', email },
      }),
    ),
  );
  assert.equal(results.filter((result) => result.status === 201).length, 1);
  for (const result of results.filter((result) => result.status !== 201)) {
    assert.equal(result.status, 409, JSON.stringify(result.body));
    assert.equal(result.body.code, 'NAME_TAKEN');
  }
  assert.equal(
    await db
      .collection('organizer')
      .countDocuments({ name: base }, { collation: { locale: 'it', strength: 2 } }),
    1,
  );
  // Nessun account di gestore rimasto a metà (UC-ADM-01, eccezione 6a).
  assert.equal(await db.collection('user').countDocuments({ email: { $in: managers } }), 1);
});

test('UC-ADM-01: email del gestore già in uso, anche con 6 richieste insieme: un solo organizzatore', async () => {
  const admin = await adminToken();
  const email = uniqueEmail('gara-email');
  const names = Array.from(
    { length: 6 },
    (_, index) => `Gara email ${randomUUID().slice(0, 6)} ${index}`,
  );
  const results = await Promise.all(
    names.map((name) =>
      registerOrganizer(admin, {
        name,
        manager: { givenName: 'Gara', familyName: 'Email', email },
      }),
    ),
  );
  assert.equal(results.filter((result) => result.status === 201).length, 1);
  for (const result of results.filter((result) => result.status !== 201)) {
    assert.equal(result.status, 409, JSON.stringify(result.body));
    assert.equal(result.body.code, 'EMAIL_IN_USE');
  }
  assert.equal(await db.collection('organizer').countDocuments({ name: { $in: names } }), 1);
  const invalid = await registerOrganizer(admin, { name: 'x', contactEmail: 'non-una-email' });
  assert.equal(invalid.status, 422);
  assert.ok(invalid.body.fieldErrors.name && invalid.body.fieldErrors.contactEmail);
});

test('UC-ADM-01: ricerca per denominazione e modifica dei dati, con il messaggio per il catalogo', async () => {
  const admin = await adminToken();
  const tag = randomUUID().slice(0, 6);
  const first = (await registerOrganizer(admin, { name: `Cinema Aurora ${tag}` })).body.organizer;
  const second = (await registerOrganizer(admin, { name: `Teatro Sole ${tag}` })).body.organizer;
  const found = await identityApi(
    `/api/v1/admin/organizers?q=${encodeURIComponent(`aurora ${tag}`)}`,
    {
      token: admin,
    },
  );
  assert.deepEqual(
    found.body.organizers.map((organizer) => organizer.id),
    [first.id],
  );
  const clash = await identityApi(`/api/v1/admin/organizers/${second.id}`, {
    token: admin,
    method: 'PATCH',
    body: { name: `CINEMA AURORA ${tag}`, contactEmail: second.contactEmail },
  });
  assert.equal(clash.status, 409);
  assert.equal(clash.body.code, 'NAME_TAKEN');
  const updated = await identityApi(`/api/v1/admin/organizers/${second.id}`, {
    token: admin,
    method: 'PATCH',
    body: { name: `Teatro del Sole ${tag}`, contactEmail: 'nuovi-contatti@eventflow.test' },
  });
  assert.equal(updated.status, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.name, `Teatro del Sole ${tag}`);
  const [message] = await outbox('organizzatore.modificato', second.id);
  assert.equal(message.envelope.aggregateVersion, 2);
  assert.equal(message.envelope.data.contactEmail, 'nuovi-contatti@eventflow.test');
});

test('UC-STF-01: il gestore crea un addetto con codice e credenziali temporanee; gli altri organizzatori restano fuori', async () => {
  const admin = await adminToken();
  const first = await managerOfNewOrganizer(admin);
  const second = await managerOfNewOrganizer(admin);
  const email = uniqueEmail('addetto');
  const created = await identityApi('/api/v1/staff', {
    token: first.token,
    body: { givenName: ' Luca ', familyName: 'Neri', email },
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const { member, credentials } = created.body;
  assert.match(member.staffCode, /^ADD-[A-Z2-9]{6}$/);
  assert.equal(member.givenName, 'Luca');
  assert.equal(member.active, true);
  assert.equal(credentials.email, email);
  const [message] = await outbox('addetto.creato', first.organizer.id);
  assert.ok(message, 'manca il messaggio addetto.creato');
  // Un altro gestore non vede e non tocca gli addetti del primo (requisito speciale).
  const others = await identityApi('/api/v1/staff', { token: second.token });
  assert.ok(!others.body.staff.some((person) => person.userId === member.userId));
  for (const [path, method, body] of [
    [`/api/v1/staff/${member.userId}`, 'PATCH', { givenName: 'X', familyName: 'Y' }],
    [`/api/v1/staff/${member.userId}/deactivate`, 'POST', undefined],
    [`/api/v1/staff/${member.userId}/reactivate`, 'POST', undefined],
  ])
    assert.equal((await identityApi(path, { token: second.token, method, body })).status, 404);
  // L'amministratore non è il gestore di nessuno: niente gestione dello staff.
  assert.equal((await identityApi('/api/v1/staff', { token: admin })).status, 403);
  // Email già usata: messaggio che non dice di chi è l'account (eccezione 5a).
  const duplicate = await identityApi('/api/v1/staff', {
    token: second.token,
    body: { givenName: 'Altro', familyName: 'Addetto', email },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.code, 'EMAIL_IN_USE');
  assert.ok(!JSON.stringify(duplicate.body).includes(first.organizer.name));
});

test('UC-STF-01: 10 addetti creati insieme hanno 10 codici diversi', async () => {
  const admin = await adminToken();
  const manager = await managerOfNewOrganizer(admin);
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, index) =>
      identityApi('/api/v1/staff', {
        token: manager.token,
        body: { givenName: 'Addetto', familyName: `Numero ${index}`, email: uniqueEmail('codice') },
      }),
    ),
  );
  assert.ok(
    results.every((result) => result.status === 201),
    JSON.stringify(results.map((r) => r.body)),
  );
  const codes = results.map((result) => result.body.member.staffCode);
  assert.equal(new Set(codes).size, 10);
  const index = (await db.collection('user').indexes()).find(
    (item) => item.name === 'user_staff_code',
  );
  assert.equal(index?.unique, true);
});

test('UC-STF-01: disattivato non entra (messaggio generico) e perde le sessioni; riattivato entra con la stessa password e lo stesso codice', async () => {
  const admin = await adminToken();
  const manager = await managerOfNewOrganizer(admin);
  const created = await identityApi('/api/v1/staff', {
    token: manager.token,
    body: { givenName: 'Sara', familyName: 'Gialli', email: uniqueEmail('disattivato') },
  });
  const { member, credentials } = created.body;
  const cookie = await firstAccess(credentials.email, credentials.temporaryPassword);
  const staff = await verifier().user(`Bearer ${(await userTokenOf(cookie)).token}`);
  assert.deepEqual(staff.roles, ['staff']);
  assert.equal(staff.staffCode, member.staffCode);
  assert.equal(staff.organizerId, manager.organizer.id);

  const deactivated = await identityApi(`/api/v1/staff/${member.userId}/deactivate`, {
    token: manager.token,
    method: 'POST',
  });
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.active, false);
  // La sessione aperta è chiusa subito.
  assert.equal((await identityRequest('/get-session', { cookie })).body, null);
  const refused = await signIn(credentials.email, PASSWORD);
  assert.notEqual(refused.status, 200);
  assert.equal(refused.cookie, undefined);
  assert.equal(refused.body.code, 'BANNED_USER');
  // Disattivare due volte non cambia nulla e non manda un altro messaggio.
  await identityApi(`/api/v1/staff/${member.userId}/deactivate`, {
    token: manager.token,
    method: 'POST',
  });
  const messages = await db
    .collection('outbox')
    .find({ 'envelope.aggregateId': manager.organizer.id, 'envelope.data.userId': member.userId })
    .sort({ 'envelope.aggregateVersion': 1 })
    .toArray();
  assert.deepEqual(
    messages.map((item) => [item.envelope.eventType, item.envelope.aggregateVersion]),
    [
      ['addetto.creato', 1],
      ['addetto.disattivato', 2],
    ],
  );

  const reactivated = await identityApi(`/api/v1/staff/${member.userId}/reactivate`, {
    token: manager.token,
    method: 'POST',
  });
  assert.equal(reactivated.body.active, true);
  assert.equal(reactivated.body.staffCode, member.staffCode);
  assert.equal((await signIn(credentials.email, PASSWORD)).status, 200);
  const renamed = await identityApi(`/api/v1/staff/${member.userId}`, {
    token: manager.token,
    method: 'PATCH',
    body: { givenName: 'Sara Maria', familyName: 'Gialli' },
  });
  assert.equal(renamed.body.givenName, 'Sara Maria');
  assert.equal(renamed.body.email, credentials.email);
  // L'email non si cambia da qui (flusso 3a).
  const withEmail = await identityApi(`/api/v1/staff/${member.userId}`, {
    token: manager.token,
    method: 'PATCH',
    body: { givenName: 'Sara', familyName: 'Gialli', email: uniqueEmail('altra') },
  });
  assert.equal(withEmail.status, 422);
});

test('UC-ACC-02: dopo 30 minuti senza attività la sessione scade; il controllo periodico non conta', async () => {
  const created = await signUp({ email: uniqueEmail('inattivo') });
  const token = decodeURIComponent(created.cookie.split('=')[1]).split('.')[0];
  const sessions = db.collection('session');
  const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);
  // Il controllo periodico (senza l'header di attività) non aggiorna l'ultima attività.
  await sessions.updateOne({ token }, { $set: { lastSeenAt: minutesAgo(5) } });
  await identityRequest('/get-session', { cookie: created.cookie });
  assert.ok((await sessions.findOne({ token })).lastSeenAt < minutesAgo(4));
  // Un'azione dell'utente (il BFF manda l'header) la aggiorna.
  const active = await fetch(`${process.env.IDENTITY_URL}/api/v1/identity/get-session`, {
    headers: { cookie: created.cookie, 'x-saes-activity': '1' },
  });
  assert.equal(active.status, 200);
  assert.ok((await sessions.findOne({ token })).lastSeenAt > minutesAgo(1));
  // Più di 30 minuti senza attività: la sessione non vale più ed è cancellata.
  await sessions.updateOne({ token }, { $set: { lastSeenAt: minutesAgo(31) } });
  assert.equal((await identityRequest('/get-session', { cookie: created.cookie })).body, null);
  assert.equal(await sessions.countDocuments({ token }), 0);
});
