/** Pagina pubblica e modello dei biglietti dell'organizzatore (UC-EVT-06): regole, immagini, tenant. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import {
  DeleteBucketCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { eventsService } from '../helpers/events-service.mjs';

// sharp è una dipendenza del solo servizio Event.
const sharp = createRequire(new URL('../../services/events/package.json', import.meta.url))(
  'sharp',
);
const bucket = `eventflow-org-test-${randomUUID()}`;
let events, owner, other, client, png;
before(async () => {
  events = await eventsService({ S3_COVERS_BUCKET: bucket });
  owner = await events.organizer('Teatro Verdi');
  other = await events.organizer('Altro Teatro');
  client = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY,
      secretAccessKey: process.env.S3_SECRET_KEY,
    },
  });
  png = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#336644' } })
    .png()
    .toBuffer();
});
after(async () => {
  await events?.close();
  if (client) {
    const objects = await client.send(new ListObjectsV2Command({ Bucket: bucket }));
    for (const item of objects.Contents ?? [])
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: item.Key }));
    await client.send(new DeleteBucketCommand({ Bucket: bucket }));
    client.destroy();
  }
});
const base = (who) => `/api/v1/organizations/${who.id}`;
async function upload(who, kind, bytes = png, type = 'image/png', auth = who.auth) {
  const body = new FormData();
  body.set('file', new Blob([bytes], { type }), 'logo');
  const response = await fetch(`${events.origin}${base(who)}/images/${kind}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${auth}` },
    body,
  });
  return { status: response.status, body: await response.json() };
}
const pageBody = (changes = {}) => ({
  displayName: 'Teatro Verdi Salerno',
  description: 'La stagione teatrale.',
  primaryColor: '#112233',
  accentColor: '#FFAA00',
  contactEmail: 'info@verdi.test',
  contactPhone: '+39 089 123456',
  website: 'https://verdi.test',
  logoId: null,
  headerId: null,
  ...changes,
});

test('senza impostazioni valgono i colori del sito e il nome registrato', async () => {
  const own = await events.ok(`${base(owner)}/page`, owner.auth);
  assert.equal(own.organizerName, 'Teatro Verdi');
  assert.equal(own.displayName, null);
  assert.equal(own.updatedAt, null);
  assert.match(own.primaryColor, /^#[0-9a-f]{6}$/);
  const pub = await events.ok(`/api/v1/organizers/${owner.id}/page`);
  assert.equal(pub.name, 'Teatro Verdi');
  assert.equal(pub.organizerId, owner.id);
  const template = await events.ok(`/api/v1/organizers/${owner.id}/ticket-template`);
  assert.equal(template.logoId, null);
  assert.match(template.color, /^#[0-9a-f]{6}$/);
  assert.equal((await events.request(`/api/v1/organizers/${randomUUID()}/page`)).status, 404);
});

test('il gestore salva la pagina e il pubblico la vede subito', async () => {
  const saved = await events.ok(`${base(owner)}/page`, owner.auth, 'PUT', pageBody());
  assert.equal(saved.accentColor, '#ffaa00');
  assert.ok(saved.updatedAt);
  const pub = await events.ok(`/api/v1/organizers/${owner.id}/page`);
  assert.equal(pub.name, 'Teatro Verdi Salerno');
  assert.equal(pub.website, 'https://verdi.test');
  assert.equal(pub.contactEmail, 'info@verdi.test');
  // I campi vuoti diventano «nessun valore» e il nome torna quello registrato.
  const cleared = await events.ok(
    `${base(owner)}/page`,
    owner.auth,
    'PUT',
    pageBody({ displayName: '  ', description: '', website: '' }),
  );
  assert.equal(cleared.displayName, null);
  assert.equal(cleared.website, null);
  assert.equal((await events.ok(`/api/v1/organizers/${owner.id}/page`)).name, 'Teatro Verdi');
});

test('dati sbagliati non cambiano la pagina salvata', async () => {
  await events.ok(`${base(owner)}/page`, owner.auth, 'PUT', pageBody());
  for (const change of [
    { primaryColor: 'rosso' },
    { website: 'http://verdi.test' },
    { contactEmail: 'non-una-email' },
    { extra: true },
  ]) {
    const result = await events.request(`${base(owner)}/page`, owner.auth, 'PUT', pageBody(change));
    assert.equal(result.status, 422, JSON.stringify(change));
  }
  assert.equal((await events.ok(`${base(owner)}/page`, owner.auth)).primaryColor, '#112233');
});

test('immagini: solo JPEG, PNG e WebP veri, ricodificati e pubblici', async () => {
  const logo = await upload(owner, 'logo');
  assert.equal(logo.status, 201);
  assert.equal(logo.body.kind, 'LOGO');
  const image = await fetch(`${events.origin}/api/v1/organizer-images/${logo.body.imageId}`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get('cache-control'), /immutable/);
  const metadata = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
  assert.equal(metadata.format, 'webp');
  assert.equal((await upload(owner, 'logo', png, 'image/jpeg')).status, 415);
  assert.equal(
    (
      await upload(
        owner,
        'logo',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
        'image/svg+xml',
      )
    ).status,
    415,
  );
  assert.equal(
    (await upload(owner, 'logo', Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png')).status,
    413,
  );
  assert.equal((await upload(owner, 'sfondo')).status, 404);
  assert.equal(
    (await fetch(`${events.origin}/api/v1/organizer-images/${randomUUID()}`)).status,
    404,
  );
});

test('la pagina usa solo le proprie immagini e per lo scopo giusto, e dice quale correggere', async () => {
  const logo = await upload(owner, 'logo');
  const header = await upload(owner, 'header');
  const foreign = await upload(other, 'logo');
  const wrongKind = await events.request(
    `${base(owner)}/page`,
    owner.auth,
    'PUT',
    pageBody({ logoId: header.body.imageId }),
  );
  assert.equal(wrongKind.status, 422);
  assert.ok(wrongKind.body.fieldErrors?.logoId);
  const stolen = await events.request(
    `${base(owner)}/page`,
    owner.auth,
    'PUT',
    pageBody({ logoId: foreign.body.imageId }),
  );
  assert.equal(stolen.status, 422);
  assert.ok(stolen.body.fieldErrors?.logoId);
  const saved = await events.ok(
    `${base(owner)}/page`,
    owner.auth,
    'PUT',
    pageBody({ logoId: logo.body.imageId, headerId: header.body.imageId }),
  );
  assert.equal(saved.logoId, logo.body.imageId);
  assert.equal(saved.headerId, header.body.imageId);
});

test('il modello dei biglietti salva logo, colore e testo, e vale per tutti i clienti', async () => {
  const logo = await upload(owner, 'ticket-logo');
  const pageLogo = await upload(owner, 'logo');
  const wrong = await events.request(`${base(owner)}/ticket-template`, owner.auth, 'PUT', {
    logoId: pageLogo.body.imageId,
    color: '#336644',
    text: null,
  });
  assert.equal(wrong.status, 422);
  const saved = await events.ok(`${base(owner)}/ticket-template`, owner.auth, 'PUT', {
    logoId: logo.body.imageId,
    color: '#336644',
    text: 'Presenta il QR all’ingresso B',
  });
  assert.equal(saved.color, '#336644');
  const pub = await events.ok(`/api/v1/organizers/${owner.id}/ticket-template`);
  assert.equal(pub.logoId, logo.body.imageId);
  assert.equal(pub.text, 'Presenta il QR all’ingresso B');
  for (const color of ['verde', '#12345']) {
    assert.equal(
      (
        await events.request(`${base(owner)}/ticket-template`, owner.auth, 'PUT', {
          logoId: null,
          color,
          text: null,
        })
      ).status,
      422,
    );
  }
  assert.equal(
    (await events.ok(`/api/v1/organizers/${owner.id}/ticket-template`)).color,
    '#336644',
  );
});

test('isolamento dei tenant e ruoli: solo il gestore del proprio organizzatore', async () => {
  const staff = await events.manager(owner.id, { roles: ['staff'], staff_code: 'ADD-ABC234' });
  for (const path of [`${base(owner)}/page`, `${base(owner)}/ticket-template`]) {
    assert.equal((await events.request(path, other.auth)).status, 404, path);
    assert.equal((await events.request(path, staff)).status, 403, path);
    assert.equal((await events.request(path)).status, 401, path);
  }
  assert.equal(
    (await events.request(`${base(owner)}/page`, other.auth, 'PUT', pageBody())).status,
    404,
  );
  assert.equal((await upload(owner, 'logo', png, 'image/png', other.auth)).status, 404);
  assert.equal((await upload(owner, 'logo', png, 'image/png', staff)).status, 403);
});

test('le immagini caricate e mai usate si tolgono dopo un po’, e non sono illimitate', async () => {
  const who = await events.organizer('Organizzatore con tante immagini');
  const old = await upload(who, 'logo');
  const fresh = await upload(who, 'header');
  await events.data.organizerImages.updateOne(
    { _id: old.body.imageId },
    { $set: { createdAt: new Date(Date.now() - 2 * 3_600_000) } },
  );
  await events.ok(`${base(who)}/page`, who.auth, 'PUT', pageBody());
  assert.equal(await events.data.organizerImages.countDocuments({ _id: old.body.imageId }), 0);
  assert.equal(
    (await fetch(`${events.origin}/api/v1/organizer-images/${old.body.imageId}`)).status,
    404,
  );
  // Quella appena caricata, anche se non ancora usata, resta: l'organizzatore sta compilando.
  assert.equal(await events.data.organizerImages.countDocuments({ _id: fresh.body.imageId }), 1);
  const filler = Array.from({ length: 19 }, () => ({
    _id: randomUUID(),
    organizerId: who.id,
    kind: 'LOGO',
    objectKey: `prova/${randomUUID()}.webp`,
    width: 10,
    height: 10,
    bytes: 100,
    createdAt: new Date(),
  }));
  await events.data.organizerImages.insertMany(filler);
  const result = await upload(who, 'logo');
  assert.equal(result.status, 409);
  assert.equal(result.body.code, 'TOO_MANY_IMAGES');
});
