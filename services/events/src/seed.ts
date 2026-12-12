/**
 * Installazione di Event (container "setup"). Si può rieseguire: quello che è già fatto si salta.
 *
 * 1. Insieme iniziale delle categorie di evento (requisito: «all'avvio esiste un insieme iniziale
 *    di categorie di evento»). Una volta sola: quelle che l'amministratore elimina non tornano.
 * 2. Una volta sola: trasferisce gli eventi dal vecchio catalogo su PostgreSQL (passo 4b della
 *    migrazione). Se non c'è mai stato un vecchio catalogo non fa nulla.
 */
import { randomUUID } from 'node:crypto';
import type { Db, MongoClient } from 'mongodb';
import { z } from 'zod';
import { createMongoClient, databaseName, runTransaction } from '@eventflow/mongo';
import { categoryKey } from './categories/category.service';
import { collections } from './collections';
import { importCatalog } from './import-catalog';

const CATEGORIES_SEED = 'categorie-iniziali';
const INITIAL_CATEGORIES = [
  { name: 'Concerti', description: 'Musica dal vivo di ogni genere.' },
  { name: 'Teatro', description: 'Prosa, opera, danza e cabaret.' },
  { name: 'Sport', description: 'Partite, gare e tornei.' },
  { name: 'Festival', description: 'Rassegne con più artisti o più appuntamenti.' },
  { name: 'Cinema', description: 'Proiezioni, anteprime e rassegne di film.' },
  { name: 'Conferenze', description: 'Convegni, incontri e presentazioni.' },
  { name: 'Mostre', description: 'Esposizioni ed eventi nei musei.' },
  { name: 'Altro', description: 'Eventi che non rientrano nelle altre categorie.' },
];

export async function seedCategories(db: Db, client: MongoClient) {
  const { categories, backfills } = collections(db);
  await runTransaction(client, async (session) => {
    if (await backfills.findOne({ _id: CATEGORIES_SEED }, { session })) return;
    const now = new Date();
    await categories.insertMany(
      INITIAL_CATEGORIES.map(({ name, description }) => ({
        _id: randomUUID(),
        name,
        nameKey: categoryKey(name),
        description,
        active: true,
        createdAt: now,
        updatedAt: now,
        touchedAt: now,
      })),
      { session },
    );
    await backfills.insertOne(
      { _id: CATEGORIES_SEED, doneAt: now, count: INITIAL_CATEGORIES.length },
      { session },
    );
  });
}

export async function seedEvents(env: NodeJS.ProcessEnv) {
  const config = z
    .object({
      EVENTS_MONGODB_URL: z.string().startsWith('mongodb'),
      CATALOG_DATABASE_URL: z.url().startsWith('postgres').optional(),
    })
    .parse(env);
  const client = await createMongoClient(config.EVENTS_MONGODB_URL, 'events-seed').connect();
  try {
    const db = client.db(databaseName(config.EVENTS_MONGODB_URL));
    await seedCategories(db, client);
    if (config.CATALOG_DATABASE_URL) await importCatalog(db, config.CATALOG_DATABASE_URL);
  } finally {
    await client.close();
  }
  console.log('Categorie ed eventi pronti.');
}

if (require.main === module)
  seedEvents(process.env).catch((error: unknown) => {
    console.error('Installazione di Event non riuscita.', error);
    process.exitCode = 1;
  });
