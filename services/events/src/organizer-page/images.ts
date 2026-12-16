import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import {
  APPROVED_COVER_MIME_TYPE,
  ORGANIZER_IMAGE_KINDS,
  type OrganizerImageKind,
} from '@eventflow/event-contracts';
import { ApiError, type UserIdentity } from '@eventflow/service-runtime';
import { requireManager } from '../access';
import { collections } from '../collections';
import { approveImage } from '../covers/image';
import type { CoverStorage } from '../covers/storage';

/** Quante immagini al massimo tiene un organizzatore: il resto è da sostituire o togliere. */
export const MAX_ORGANIZER_IMAGES = 20;
/**
 * Un'immagine caricata e mai usata si toglie, al prossimo caricamento o salvataggio, solo se è più
 * vecchia di così: il tempo di compilare il modulo.
 */
const UNUSED_IMAGE_GRACE_MS = 60 * 60 * 1000;

export type ImageUpload = { buffer: Buffer; mimetype: string; size: number };

export const isImageKind = (value: string): value is OrganizerImageKind =>
  (ORGANIZER_IMAGE_KINDS as readonly string[]).includes(value);

/**
 * Logo, testata e logo dei biglietti degli organizzatori (UC-EVT-06). Passano dagli stessi
 * controlli delle locandine: formato reale, dimensione, decodifica, nuova codifica in WebP.
 */
export class OrganizerImages {
  constructor(
    private readonly db: Db,
    private readonly storage: CoverStorage,
  ) {}

  async upload(
    actor: UserIdentity,
    organizerId: string,
    kind: OrganizerImageKind,
    file: ImageUpload | undefined,
  ) {
    requireManager(actor, organizerId);
    if (!file) throw new ApiError(422, 'FILE_REQUIRED', 'Scegli il file dell’immagine.');
    await this.removeUnused(organizerId);
    const { organizerImages } = collections(this.db);
    if ((await organizerImages.countDocuments({ organizerId })) >= MAX_ORGANIZER_IMAGES)
      throw new ApiError(
        409,
        'TOO_MANY_IMAGES',
        'Hai già caricato troppe immagini: usa quelle che ci sono oppure riprova tra un’ora, quando si tolgono quelle non usate.',
      );
    const approved = await approveImage(file.buffer, file.mimetype);
    const id = randomUUID(),
      objectKey = `organizer/${id}.webp`;
    await this.storage.put(objectKey, approved.body, APPROVED_COVER_MIME_TYPE);
    try {
      await organizerImages.insertOne({
        _id: id,
        organizerId,
        kind,
        objectKey,
        width: approved.width,
        height: approved.height,
        bytes: approved.body.length,
        createdAt: new Date(),
      });
    } catch (error) {
      await this.storage.remove(objectKey).catch(() => undefined);
      throw error;
    }
    return { imageId: id, kind };
  }

  /** L'immagine è pubblica: serve a chiunque apra la pagina o stampi un biglietto. */
  async read(id: string) {
    const image = await collections(this.db).organizerImages.findOne({ _id: id });
    if (!image) throw new ApiError(404, 'NOT_FOUND', 'Immagine non trovata.');
    return { body: await this.storage.get(image.objectKey), id: image._id };
  }

  /**
   * Si può usare solo un'immagine caricata dallo stesso organizzatore e per quello scopo: se non
   * va bene, si dice quale campo correggere (UC-EVT-06, 5a).
   */
  async assertUsable(
    organizerId: string,
    field: string,
    id: string | null,
    kind: OrganizerImageKind,
  ) {
    if (id === null) return;
    const image = await collections(this.db).organizerImages.findOne({
      _id: id,
      organizerId,
      kind,
    });
    if (!image)
      throw new ApiError(422, 'VALIDATION_FAILED', 'Controlla i campi compilati.', {
        [field]: ['Immagine non trovata: caricala di nuovo.'],
      });
  }

  /** Toglie le immagini caricate da tempo e non usate né dalla pagina né dal modello. */
  async removeUnused(organizerId: string) {
    const { organizerImages, organizerPages, ticketTemplates } = collections(this.db);
    const [page, template, images] = await Promise.all([
      organizerPages.findOne({ _id: organizerId }),
      ticketTemplates.findOne({ _id: organizerId }),
      organizerImages.find({ organizerId }).toArray(),
    ]);
    const used = new Set([page?.logoId, page?.headerId, template?.logoId]);
    const limit = Date.now() - UNUSED_IMAGE_GRACE_MS;
    const stale = images.filter(
      (image) => !used.has(image._id) && image.createdAt.getTime() < limit,
    );
    for (const image of stale) {
      // Prima il documento: se l'archivio non risponde resta solo un file orfano, mai un
      // documento che punta a un file mancante.
      await organizerImages.deleteOne({ _id: image._id });
      await this.storage.remove(image.objectKey).catch(() => undefined);
    }
  }
}
