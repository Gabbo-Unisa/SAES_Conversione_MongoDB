import { randomUUID } from 'node:crypto';
import type { Collection, Db, Document } from 'mongodb';
import { Client } from 'pg';
import { categoryKey } from './categories/category.service';
import { collections, type EventDocument, type PublicationFields } from './collections';
import {
  configurationSchema,
  listingFields,
  materializeSeats,
  splitConfiguration,
} from './events/configuration';

const IMPORT = 'passo-4b-vecchio-catalogo';
const DEFAULT_CATEGORY = 'Altro';

type OrganizationRow = { id: string; name: string; version: number; createdAt: Date };
type EventRow = {
  id: string;
  organizationId: string;
  title: string;
  description: string;
  configuration: Record<string, unknown> | null;
  coverId: string | null;
  revision: number;
  announcedVersion: number;
  createdAt: Date;
  state: PublicationFields['state'] | null;
  publicationVersion: number;
  attempt: number;
  requestId: string | null;
  failureCode: string | null;
  snapshotHash: string;
  requestedAt: Date;
  publishedAt: Date | null;
  desiredPaused: boolean;
  acknowledgedPaused: boolean;
  commandVersion: number;
  acknowledgedVersion: number;
};

/** Il vecchio catalogo non aveva il nome del luogo: si prende la prima parte dell'indirizzo. */
const venueNameOf = (address: string) => {
  const name = address.split(',')[0]?.trim() ?? '';
  return (name.length >= 2 ? name : address.trim()).slice(0, 100);
};

/** Adatta la vecchia configurazione: nome del luogo in più, apertura dei varchi in meno. */
function convertConfiguration(id: string, input: Record<string, unknown> | null) {
  if (!input) return null;
  const configuration = { ...input };
  delete configuration['admissionStartsAt'];
  delete configuration['admissionEndsAt'];
  const parsed = configurationSchema.safeParse({
    ...configuration,
    venueName: venueNameOf(String(configuration['address'] ?? '')),
  });
  if (parsed.success) return parsed.data;
  console.warn(`Evento ${id}: luogo, date e posti non sono validi e vanno reinseriti.`);
  return null;
}

/** Salva i documenti uno per uno; se il trasferimento si interrompe, si può ripetere da capo. */
async function save<T extends Document & { _id: string }>(
  collection: Collection<T>,
  documents: T[],
) {
  for (const document of documents)
    await (collection as unknown as Collection<{ _id: string }>).replaceOne(
      { _id: document._id },
      document,
      { upsert: true },
    );
}

export function convertEvent(row: EventRow, defaultCategoryId: string) {
  const configuration = convertConfiguration(row.id, row.configuration);
  const split = configuration && splitConfiguration(configuration);
  if (row.state && !split)
    throw new Error(`L'evento pubblicato ${row.id} ha una configurazione non valida`);
  // Una messa in vendita a metà non avrebbe più risposta: il gestore la può ripetere.
  const state = row.state === 'PROVISIONING' ? 'FAILED' : row.state;
  const event: EventDocument = {
    _id: row.id,
    organizerId: row.organizationId,
    title: row.title,
    description: row.description,
    // Gli eventi in vendita devono avere una categoria; nelle bozze la sceglierà il gestore.
    categoryId: state === 'PUBLISHED' ? defaultCategoryId : null,
    coverId: row.coverId,
    configuration: split?.stored ?? null,
    revision: row.revision,
    announcedVersion: row.announcedVersion,
    publication: state && {
      state,
      version: row.publicationVersion,
      attempt: row.attempt,
      requestId: row.requestId ?? randomUUID(),
      failureCode: state === row.state ? row.failureCode : 'INTERRUPTED',
      snapshotHash: row.snapshotHash,
      requestedAt: row.requestedAt,
      publishedAt: row.publishedAt,
      desiredPaused: row.desiredPaused,
      acknowledgedPaused: row.acknowledgedPaused,
      commandVersion: row.commandVersion,
      acknowledgedVersion: row.acknowledgedVersion,
    },
    listing:
      state && configuration && split
        ? listingFields(split.stored, materializeSeats(configuration))
        : null,
    createdAt: row.createdAt,
    updatedAt: row.createdAt,
  };
  return { event, layout: split && { _id: row.id, layout: split.layout } };
}

/**
 * Passo 4b: copia una volta sola i dati del vecchio catalogo (PostgreSQL) in MongoDB. Gli id
 * restano gli stessi, quindi Booking, Payments e Ticket continuano a riconoscere gli eventi.
 * Il vecchio database viene solo letto; sparirà con il passo 5.
 */
export async function importCatalog(db: Db, url: string) {
  const { backfills, categories, ...target } = collections(db);
  if (await backfills.findOne({ _id: IMPORT })) return;
  const source = new Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await source.connect();
  try {
    const rows = async <T extends object>(sql: string) => (await source.query<T>(sql)).rows;
    const [table] = await rows<{ found: string | null }>(
      `SELECT to_regclass('"EventDraft"')::text AS found`,
    );
    let count = 0;
    if (table?.found) {
      const defaultCategory = await categories.findOne({ nameKey: categoryKey(DEFAULT_CATEGORY) });
      if (!defaultCategory) throw new Error(`Manca la categoria «${DEFAULT_CATEGORY}»`);
      const organizers = await rows<OrganizationRow>('SELECT * FROM "Organization"');
      await save(
        target.organizers,
        organizers.map(({ id, name, version, createdAt }) => ({
          _id: id,
          name,
          version: Math.max(1, version),
          updatedAt: createdAt,
        })),
      );
      const events = await rows<EventRow>(`
        SELECT e.*, p.state, p.version AS "publicationVersion", p.attempt, p."requestId",
          p."failureCode", p."snapshotHash", p."requestedAt", p."publishedAt", p."desiredPaused",
          p."acknowledgedPaused", p."commandVersion", p."acknowledgedVersion"
        FROM "EventDraft" e LEFT JOIN "Publication" p ON p."eventId" = e.id`);
      for (const row of events) {
        const { event, layout } = convertEvent(row, defaultCategory._id);
        if (layout) await save(target.layouts, [layout]);
        await save(target.events, [event]);
      }
      const covers = await rows<{ id: string; [field: string]: unknown }>(
        'SELECT id, "eventId", "objectKey", width, height, bytes, "isPublic", "createdAt" FROM "CoverAsset"',
      );
      await save(target.covers, covers.map(({ id, ...cover }) => ({ _id: id, ...cover })) as never);
      const orders = await rows<{ orderId: string; organizationId: string }>(
        'SELECT * FROM "SalesOrder"',
      );
      await save(
        target.salesOrders,
        orders.map(({ orderId, organizationId, ...order }) => ({
          _id: orderId,
          organizerId: organizationId,
          ...order,
        })) as never,
      );
      const payments = await rows<{ attemptId: string }>('SELECT * FROM "SalesPayment"');
      await save(
        target.salesPayments,
        payments.map(({ attemptId, ...payment }) => ({ _id: attemptId, ...payment })) as never,
      );
      const refunds = await rows<{ operationId: string }>('SELECT * FROM "SalesRefund"');
      await save(
        target.salesRefunds,
        refunds.map(({ operationId, ...refund }) => ({ _id: operationId, ...refund })) as never,
      );
      count = events.length;
      console.log(
        `Vecchio catalogo trasferito: ${organizers.length} organizzatori, ${events.length} eventi,`,
        `${covers.length} locandine, ${orders.length} ordini nelle statistiche.`,
      );
    }
    await backfills.insertOne({ _id: IMPORT, doneAt: new Date(), count });
  } finally {
    await source.end();
  }
}
