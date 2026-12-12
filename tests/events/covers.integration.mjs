/** Locandine degli eventi: controllo del file, archivio S3 e visibilità. */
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
import { daysFromNow, eventsService } from '../helpers/events-service.mjs';

// sharp è una dipendenza del solo servizio Event.
const sharp = createRequire(new URL('../../services/events/package.json', import.meta.url))(
  'sharp',
);
const bucket = `eventflow-cover-test-${randomUUID()}`;
let events, owner, client, jpeg, png;
before(async () => {
  events = await eventsService({ S3_COVERS_BUCKET: bucket });
  owner = await events.organizer();
  client = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY,
      secretAccessKey: process.env.S3_SECRET_KEY,
    },
  });
  jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#336644' } })
    .jpeg()
    .withMetadata({ exif: { IFD0: { ImageDescription: 'private camera metadata' } } })
    .toBuffer();
  png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#336644' } })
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
const coverUrl = (id) => `${events.origin}${owner.path}/${id}/cover`;
const event = async () =>
  (await events.ok(owner.path, owner.auth, 'POST', { title: 'Evento con locandina' })).id;
async function upload(id, bytes, type, actor = owner.auth) {
  const body = new FormData();
  body.set('file', new Blob([bytes], { type }), 'poster');
  return fetch(coverUrl(id), {
    method: 'POST',
    headers: { authorization: `Bearer ${actor}` },
    body,
  });
}
const preview = (id, actor = owner.auth) =>
  fetch(coverUrl(id), { headers: { authorization: `Bearer ${actor}` } });
test('la locandina è ricodificata, senza metadati, e resta privata fino alla pubblicazione', async () => {
  const id = await event();
  const response = await upload(id, jpeg, 'image/jpeg');
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.ok(result.coverId);
  assert.equal(result.revision, 1);
  const asset = await events.data.covers.findOne({ _id: result.coverId });
  assert.equal(asset.isPublic, false);
  const image = await preview(id);
  assert.equal(image.status, 200);
  assert.match(image.headers.get('cache-control'), /private, no-store/);
  const metadata = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.width, 640);
  assert.equal(metadata.exif, undefined);
  assert.equal((await fetch(`${events.origin}/api/v1/covers/${asset._id}`)).status, 404);
  assert.equal(
    (await fetch(`${process.env.S3_ENDPOINT}/${bucket}/${asset.objectKey}`)).status,
    403,
  );
  const objects = await client.send(new ListObjectsV2Command({ Bucket: bucket }));
  assert.ok(objects.Contents.every((item) => !item.Key.startsWith('private/')));
});
test('file sbagliati, troncati, troppo grandi o pericolosi non sostituiscono la locandina', async () => {
  const id = await event();
  const valid = await upload(id, png, 'image/png');
  const original = await valid.json();
  const hugeResolution = await sharp({
    create: { width: 4100, height: 4100, channels: 3, background: '#000000' },
  })
    .png()
    .toBuffer();
  const cases = [
    [png, 'image/jpeg', 415],
    [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml', 415],
    [Buffer.from('<script>alert(1)</script>'), 'image/png', 415],
    [png.subarray(0, 20), 'image/png', 422],
    [hugeResolution, 'image/png', 422],
    [Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png', 413],
  ];
  for (const [bytes, type, status] of cases) {
    const response = await upload(id, bytes, type);
    assert.equal(response.status, status);
    const body = await response.json();
    assert.ok(body.requestId);
    assert.ok(!('stack' in body));
  }
  const unchanged = await events.ok(`${owner.path}/${id}`, owner.auth);
  assert.equal(unchanged.coverId, original.coverId);
  assert.equal(unchanged.revision, 1);
  assert.equal(await events.data.covers.countDocuments({ eventId: id }), 1);
});
test('carica e vede la locandina solo il gestore dell’evento', async () => {
  const id = await event();
  const other = await events.organizer();
  const staff = await events.manager(owner.id, { roles: ['staff'], staff_code: 'ADD-ABC234' });
  assert.equal((await upload(id, png, 'image/png', other.auth)).status, 404);
  assert.equal((await upload(id, png, 'image/png', staff)).status, 403);
  assert.equal((await upload(id, png, 'image/png')).status, 201);
  assert.equal((await preview(id, other.auth)).status, 404);
});
test('dopo la pubblicazione la nuova locandina è subito pubblica; a evento concluso non si cambia', async () => {
  const live = await events.published(owner);
  const response = await upload(live.id, png, 'image/png');
  assert.equal(response.status, 201);
  const { coverId } = await response.json();
  assert.equal((await events.ok(`/api/v1/events/${live.id}`)).coverId, coverId);
  const image = await fetch(`${events.origin}/api/v1/covers/${coverId}`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get('cache-control'), /immutable/);
  await events.reschedule(live.id, daysFromNow(-2), daysFromNow(-1));
  assert.equal((await upload(live.id, png, 'image/png')).status, 409);
});
