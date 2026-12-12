import { randomUUID } from 'node:crypto';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { z } from 'zod';
import { isDuplicateKey, runTransaction } from '@eventflow/mongo';
import { ApiError } from '@eventflow/service-runtime';
import { collections, inSession, type CategoryDocument } from '../collections';

export const categoryInput = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1, 'Scrivi il nome della categoria.')
    .max(60, 'Al massimo 60 caratteri.')
    .transform((name) => name.normalize('NFC').replace(/\s+/g, ' ')),
  description: z.string().trim().max(300, 'Al massimo 300 caratteri.').default(''),
});
type CategoryInput = z.infer<typeof categoryInput>;

/** Il nome per il confronto: «Teatro» e «TEATRO» sono la stessa categoria. */
export const categoryKey = (name: string) => name.toLocaleLowerCase('it-IT');

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Categoria non trovata.');
const nameTaken = () =>
  new ApiError(409, 'CATEGORY_NAME_TAKEN', 'Esiste già una categoria con questo nome.', {
    name: ['Nome già usato da un’altra categoria.'],
  });

/**
 * Segna che un evento sta per usare la categoria, nella transazione dell'evento. Se la categoria
 * non esiste o è disattivata la scelta non vale. La scrittura di touchedAt mette in conflitto
 * questa transazione con una disattivazione o eliminazione contemporanea: MongoDB ne fa passare
 * una, l'altra riparte e vede il risultato della prima.
 */
export async function claimActiveCategory(db: Db, session: ClientSession, id: string) {
  const category = await collections(db).categories.findOneAndUpdate(
    { _id: id, active: true },
    { $set: { touchedAt: new Date() } },
    { session, returnDocument: 'after' },
  );
  if (!category)
    throw new ApiError(
      422,
      'CATEGORY_NOT_ACTIVE',
      'La categoria scelta non è più disponibile: scegline una attiva oppure lascia il campo vuoto.',
      { categoryId: ['Scegli una categoria attiva.'] },
    );
  return category;
}

/** Le categorie richieste, per id. Le categorie eliminate mancano dalla mappa. */
export async function categoriesById(
  db: Db,
  ids: (string | null | undefined)[],
  session?: ClientSession,
) {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  const found = wanted.length
    ? await collections(db)
        .categories.find({ _id: { $in: wanted } }, inSession(session))
        .toArray()
    : [];
  return new Map(found.map((category) => [category._id, category]));
}

/** Le categorie di evento della piattaforma (UC-ADM-02). */
export class CategoryService {
  constructor(
    private readonly db: Db,
    private readonly client: MongoClient,
  ) {}

  /** Passo 2: tutte le categorie, con lo stato e quanti eventi già pubblicati le usano. */
  async list() {
    const { categories, events } = collections(this.db);
    const [all, counts] = await Promise.all([
      categories.find().sort({ nameKey: 1 }).toArray(),
      events
        .aggregate<{ _id: string; count: number }>([
          { $match: { 'publication.state': 'PUBLISHED' } },
          { $group: { _id: '$categoryId', count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const published = new Map(counts.map(({ _id, count }) => [_id, count]));
    return {
      categories: all.map((category) => this.view(category, published.get(category._id) ?? 0)),
    };
  }

  /** Le categorie che un organizzatore può scegliere per un evento: solo quelle attive. */
  async active() {
    const categories = await collections(this.db)
      .categories.find({ active: true })
      .sort({ nameKey: 1 })
      .toArray();
    return {
      categories: categories.map(({ _id, name, description }) => ({ id: _id, name, description })),
    };
  }

  /** Passi 3-5: la nuova categoria nasce attiva. */
  async create(input: CategoryInput) {
    const now = new Date();
    const category: CategoryDocument = {
      _id: randomUUID(),
      name: input.name,
      nameKey: categoryKey(input.name),
      description: input.description,
      active: true,
      createdAt: now,
      updatedAt: now,
      touchedAt: now,
    };
    await this.unique(() => collections(this.db).categories.insertOne(category));
    return this.view(category, 0);
  }

  /** Flusso 3a: l'id resta lo stesso, quindi il nuovo nome vale per tutti gli eventi. */
  update(id: string, input: CategoryInput) {
    return this.unique(() =>
      this.change(id, {
        name: input.name,
        nameKey: categoryKey(input.name),
        description: input.description,
      }),
    );
  }

  /** Flussi 3b e 3c: gli eventi già pubblicati la mantengono; le bozze ne vorranno una attiva. */
  setActive(id: string, active: boolean) {
    return this.change(id, { active });
  }

  /**
   * Flusso 3d: si elimina solo se nessun evento già pubblicato la usa. Contano anche gli eventi
   * con la pubblicazione in corso di conferma. Le bozze che la usavano dovranno sceglierne un'altra.
   */
  async remove(id: string) {
    const { categories, events } = collections(this.db);
    await runTransaction(this.client, async (session) => {
      const used = await events.countDocuments(
        { categoryId: id, 'publication.state': { $in: ['PROVISIONING', 'PUBLISHED'] } },
        { session },
      );
      if (used)
        throw new ApiError(
          409,
          'CATEGORY_IN_USE',
          `La categoria è usata da ${used === 1 ? 'un evento già pubblicato' : `${used} eventi già pubblicati`}: non si può eliminare, ma puoi disattivarla.`,
        );
      const { deletedCount } = await categories.deleteOne({ _id: id }, { session });
      if (!deletedCount) throw notFound();
    });
    return { deleted: true };
  }

  private async change(
    id: string,
    fields: Partial<Pick<CategoryDocument, 'name' | 'nameKey' | 'description' | 'active'>>,
  ) {
    const { categories, events } = collections(this.db);
    const category = await categories.findOneAndUpdate(
      { _id: id },
      { $set: { ...fields, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!category) throw notFound();
    return this.view(
      category,
      await events.countDocuments({ categoryId: id, 'publication.state': 'PUBLISHED' }),
    );
  }

  /** Il nome unico lo garantisce l'indice: anche due richieste contemporanee non lo aggirano. */
  private async unique<T>(write: () => Promise<T>) {
    try {
      return await write();
    } catch (error) {
      if (isDuplicateKey(error)) throw nameTaken();
      throw error;
    }
  }

  private view(category: CategoryDocument, publishedEvents: number) {
    const { _id, name, description, active } = category;
    return { id: _id, name, description, active, publishedEvents };
  }
}
