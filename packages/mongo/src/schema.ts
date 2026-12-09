import { MongoServerError, type CreateIndexesOptions, type Db, type Document } from 'mongodb';

const NAMESPACE_EXISTS = 48;
const INDEX_OPTIONS_CONFLICT = 85;
const INDEX_KEY_SPECS_CONFLICT = 86;

export type IndexDefinition = {
  name: string;
  key: Record<string, 1 | -1>;
  /** Per esempio unique (vincolo UNIQUE) o expireAfterSeconds (cancellazione automatica). */
  options?: Omit<CreateIndexesOptions, 'name'>;
};

/**
 * Una raccolta con le sue regole. Il validatore è l'equivalente dei vincoli CHECK di PostgreSQL:
 * MongoDB lo controlla a ogni scrittura, chiunque scriva, e rifiuta i documenti che non lo
 * rispettano. Gli indici con unique sono l'equivalente dei vincoli UNIQUE.
 */
export type CollectionDefinition = {
  validator: Document;
  indexes: readonly IndexDefinition[];
};

export type SchemaDefinition = Readonly<Record<string, CollectionDefinition>>;

const conflictCode = (error: unknown) =>
  error instanceof MongoServerError &&
  (error.code === INDEX_OPTIONS_CONFLICT || error.code === INDEX_KEY_SPECS_CONFLICT);

/**
 * Crea le raccolte mancanti, aggiorna le regole e crea gli indici mancanti. Si può lanciare a ogni
 * rilascio: quello che è già a posto resta com'è. Lo lancia lo script di installazione con
 * l'amministratore, perché i servizi hanno solo il permesso di leggere e scrivere i dati.
 *
 * Un indice che esiste con una definizione diversa non viene sostituito in silenzio: per cambiarlo
 * serve una migrazione scritta apposta, che tenga conto dei dati già salvati.
 */
export async function applySchema(db: Db, schema: SchemaDefinition) {
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name),
  );
  for (const [name, { validator, indexes }] of Object.entries(schema)) {
    const rules = { validator, validationLevel: 'strict', validationAction: 'error' } as const;
    let created = false;
    if (!existing.has(name)) {
      try {
        await db.createCollection(name, rules);
        created = true;
      } catch (error) {
        if (!(error instanceof MongoServerError && error.code === NAMESPACE_EXISTS)) throw error;
      }
    }
    if (!created) await db.command({ collMod: name, ...rules });
    for (const { name: indexName, key, options } of indexes) {
      try {
        await db.collection(name).createIndex(key, { ...options, name: indexName });
      } catch (error) {
        if (!conflictCode(error)) throw error;
        throw new Error(
          `L'indice ${name}.${indexName} esiste già con un'altra definizione: serve una migrazione.`,
          { cause: error },
        );
      }
    }
  }
}
