import { randomUUID } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import { APPROVED_COVER_MIME_TYPE } from '@eventflow/event-contracts';
import { runTransaction } from '@eventflow/mongo';
import { ApiError, type UserIdentity } from '@eventflow/service-runtime';
import { requireManager } from '../access';
import { collections } from '../collections';
import { assertNotEnded, ownEvent } from '../events/draft.service';
import { stateOf } from '../events/view';
import { approveImage } from './image';
import { CoverStorage } from './storage';

export type ImageUpload = { buffer: Buffer; mimetype: string; size: number };
/** Locandine degli eventi: l'immagine sta nell'archivio (MinIO), qui se ne salvano i dati. */
export class CoverService {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
    private readonly storage: CoverStorage,
  ) {}
  async upload(
    actor: UserIdentity,
    organizerId: string,
    eventId: string,
    file: ImageUpload | undefined,
  ) {
    if (!file) throw new ApiError(422, 'FILE_REQUIRED', 'Scegli il file della locandina.');
    requireManager(actor, organizerId);
    // UC-EVT-02: la locandina si può cambiare fino alla fine dell'evento.
    assertNotEnded(await ownEvent(this.db, organizerId, eventId), new Date());
    const id = randomUUID(),
      privateKey = `private/${id}`,
      approvedKey = `approved/${id}.webp`;
    let storedApproved = false,
      committed = false;
    try {
      await this.storage.put(privateKey, file.buffer, 'application/octet-stream');
      const approved = await approveImage(file.buffer, file.mimetype);
      await this.storage.put(approvedKey, approved.body, APPROVED_COVER_MIME_TYPE);
      storedApproved = true;
      const now = new Date();
      const revision = await runTransaction(this.client, async (session) => {
        const { covers, events } = collections(this.db);
        const event = await ownEvent(this.db, organizerId, eventId, session);
        assertNotEnded(event, now);
        await covers.insertOne(
          {
            _id: id,
            eventId,
            objectKey: approvedKey,
            width: approved.width,
            height: approved.height,
            bytes: approved.body.length,
            isPublic: stateOf(event, now) !== 'BOZZA',
            createdAt: now,
          },
          { session },
        );
        // La revisione cresce: chi sta confermando la pubblicazione rivede il riepilogo.
        await events.updateOne(
          { _id: eventId },
          { $set: { coverId: id, updatedAt: now }, $inc: { revision: 1 } },
          { session },
        );
        return event.revision + 1;
      });
      committed = true;
      return { coverId: id, revision };
    } finally {
      const cleanup = [this.storage.remove(privateKey)];
      if (storedApproved && !committed) cleanup.push(this.storage.remove(approvedKey));
      const results = await Promise.allSettled(cleanup);
      if (results.some((result) => result.status === 'rejected'))
        console.warn(JSON.stringify({ kind: 'cover_cleanup_failed', assetId: id }));
    }
  }
  /** L'anteprima per il gestore, anche prima della pubblicazione. */
  async preview(actor: UserIdentity, organizerId: string, eventId: string) {
    requireManager(actor, organizerId);
    const event = await ownEvent(this.db, organizerId, eventId);
    if (!event.coverId) throw new ApiError(404, 'NOT_FOUND', 'Locandina non caricata.');
    return this.read(event.coverId, false);
  }

  async read(id: string, publicOnly = true) {
    const cover = await collections(this.db).covers.findOne({
      _id: id,
      ...(publicOnly ? { isPublic: true } : {}),
    });
    if (!cover) throw new ApiError(404, 'NOT_FOUND', 'Locandina non trovata.');
    return { body: await this.storage.get(cover.objectKey), id: cover._id };
  }
}
