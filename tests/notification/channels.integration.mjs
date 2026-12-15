/**
 * Le due destinazioni delle email: la casella di prova le riceve tutte, il server vero (qui un
 * secondo Mailpit, con nome utente e password) solo quelle agli indirizzi veri.
 * Si lancia con: docker compose run --rm test-notification
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Mailpit, SmtpRelay } from '../../packages/service-runtime/dist/index.js';
import { isTestAddress, MailChannels } from '../../services/notification/dist/channels.js';
import { readNotificationConfig } from '../../services/notification/dist/config.js';
import { applyMongoSchema } from '../../services/notification/dist/mongo-schema.js';
import { collections, newJob } from '../../services/notification/dist/collections.js';
import { eventually } from '../helpers/eventually.mjs';
import { mongoDatabase } from '../helpers/mongo-database.mjs';

const TEST_BOX = 'http://mailpit:8025/mail/api/v1/';
const REAL_BOX = 'http://mailpit-esterno:8025/api/v1/';

async function count(api, address) {
  const url = new URL('search', api);
  url.searchParams.set('query', `to:"${address}"`);
  return (await (await fetch(url)).json()).messages?.length ?? 0;
}
const arrived = (api, address) =>
  eventually(
    () => count(api, address),
    (found) => found > 0,
  );

const testbox = () =>
  new Mailpit(Number(process.env.MAILPIT_SMTP_PORT), 'notification', process.env.MAILPIT_SMTP_HOST);
const relay = (port = 1025) =>
  new SmtpRelay({
    host: 'mailpit-esterno',
    port,
    user: 'mittente',
    password: 'qualsiasi',
    from: 'mittente@saes-ops.test',
    requireTls: false,
  });

async function using(run) {
  const fixture = await mongoDatabase('notification', applyMongoSchema);
  const { deliveries } = collections(fixture.db);
  async function job(email) {
    const id = randomUUID();
    await deliveries.insertOne(newJob(id, 'CONFERMA', null));
    return {
      id,
      send: (channels) => channels.send(id, email, 'Prova', 'Testo di prova'),
    };
  }
  try {
    await run({ deliveries, job });
  } finally {
    await fixture.close();
  }
}

/** Un indirizzo che il sistema considera vero: i due server della prova non spediscono fuori. */
const realAddress = () => `cliente-${randomUUID()}@posta-vera.it`;

test('gli indirizzi inventati delle prove si riconoscono', () => {
  for (const email of ['a@eventflow.test', 'a@saes-ops.test', 'a@example.com', 'a@x.invalid'])
    assert.equal(isTestAddress(email), true, email);
  for (const email of ['a@gmail.com', 'a@studenti.unisa.it', 'a@contest.it', 'a@test.io'])
    assert.equal(isTestAddress(email), false, email);
});

test('a un indirizzo vero arriva l’email vera, e resta la copia di prova', () =>
  using(async ({ deliveries, job }) => {
    const email = realAddress();
    const { send } = await job(email);
    assert.equal(await send(new MailChannels(testbox(), relay(), deliveries)), 'SENT');
    assert.equal(await arrived(REAL_BOX, email), 1);
    assert.equal(await arrived(TEST_BOX, email), 1);
  }));

test('a un indirizzo di prova non parte nessuna email vera', () =>
  using(async ({ deliveries, job }) => {
    const email = `cliente-${randomUUID()}@eventflow.test`;
    const { send } = await job(email);
    assert.equal(await send(new MailChannels(testbox(), relay(), deliveries)), 'SENT');
    assert.equal(await arrived(TEST_BOX, email), 1);
    assert.equal(await count(REAL_BOX, email), 0);
  }));

test('server vero irraggiungibile: l’invio si ripete, la copia di prova no', () =>
  using(async ({ deliveries, job }) => {
    const email = realAddress();
    const { send } = await job(email);
    const broken = new MailChannels(testbox(), relay(1), deliveries);
    await assert.rejects(send(broken));
    await assert.rejects(send(broken));
    assert.equal(await arrived(TEST_BOX, email), 1);
    // Il server torna: l'email vera parte, e nella casella di prova resta una sola copia.
    assert.equal(await send(new MailChannels(testbox(), relay(), deliveries)), 'SENT');
    assert.equal(await arrived(REAL_BOX, email), 1);
    assert.equal(await count(TEST_BOX, email), 1);
  }));

test('la casella di prova guasta non ferma l’email vera', () =>
  using(async ({ deliveries, job }) => {
    const email = realAddress();
    const { send } = await job(email);
    const down = {
      send: async () => {
        throw new Error('Casella di prova non raggiungibile');
      },
    };
    assert.equal(await send(new MailChannels(down, relay(), deliveries)), 'SENT');
    assert.equal(await arrived(REAL_BOX, email), 1);
    // Senza server vero la casella di prova è l'unica destinazione: il guasto si vede.
    await assert.rejects(send(new MailChannels(down, undefined, deliveries)));
  }));

test('configurazione: le variabili vuote non contano, quelle a metà sono un errore', () => {
  const base = {
    ...process.env,
    SMTP_HOST: '',
    SMTP_PORT: '',
    SMTP_USER: '',
    SMTP_PASSWORD: '',
    SMTP_FROM: '',
  };
  const config = readNotificationConfig(base);
  assert.deepEqual([config.SMTP_HOST, config.SMTP_PORT], [undefined, 587]);
  const full = { ...base, SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'gruppo@gmail.com' };
  assert.throws(() => readNotificationConfig(full), /SMTP_HOST, SMTP_USER e SMTP_PASSWORD/);
  assert.equal(readNotificationConfig({ ...full, SMTP_PASSWORD: 'x' }).SMTP_HOST, 'smtp.gmail.com');
});
