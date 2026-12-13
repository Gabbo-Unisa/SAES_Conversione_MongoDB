/**
 * Passo 4c, una volta sola: copia in MongoDB i tentativi di pagamento salvati su PostgreSQL. Gira
 * nel container «setup». Il vecchio database viene solo letto; sparirà con il passo 5.
 */
import type { Db } from 'mongodb';
import { Client } from 'pg';
import { z } from 'zod';
import { createMongoClient, databaseName } from '@eventflow/mongo';
import { collections, type AttemptDocument } from './collections';

const IMPORT = 'passo-4c-vecchi-pagamenti';

type AttemptRow = Pick<
  AttemptDocument,
  'orderId' | 'buyerSubject' | 'amountMinor' | 'currency' | 'provider' | 'reviewCode'
> & {
  id: string;
  state: string;
  expiresAt: Date;
  providerPaymentId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Un pagamento riuscito resta riuscito. Uno rimasto aperto apparteneva a una prenotazione ormai
 * scaduta: si chiude.
 */
export function convertAttempt(row: AttemptRow): AttemptDocument {
  const review = row.state === 'REQUIRES_REVIEW';
  return {
    _id: row.id,
    orderId: row.orderId,
    buyerSubject: row.buyerSubject,
    amountMinor: row.amountMinor,
    currency: row.currency,
    deadline: row.expiresAt,
    provider: row.provider,
    providerPaymentId: row.providerPaymentId,
    state: row.state === 'SUCCEEDED' ? 'ACCETTATO' : review ? 'DA_VERIFICARE' : 'CHIUSO',
    reviewCode: review ? (row.reviewCode ?? 'NON_INDICATO') : null,
    closeRequested: false,
    nextRunAt: row.updatedAt,
    lease: null,
    failures: 0,
    traceparent: null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function importPayments(db: Db, url: string) {
  const { backfills, attempts } = collections(db);
  if (await backfills.findOne({ _id: IMPORT })) return;
  const source = new Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await source.connect();
  try {
    const { rows: tables } = await source.query<{ found: string | null }>(
      `SELECT to_regclass('"PaymentAttempt"')::text AS found`,
    );
    let count = 0;
    if (tables[0]?.found) {
      const { rows } = await source.query<AttemptRow>('SELECT * FROM "PaymentAttempt"');
      for (const attempt of rows.map(convertAttempt)) {
        const { _id, ...fields } = attempt;
        await attempts.replaceOne({ _id }, fields, { upsert: true });
      }
      count = rows.length;
      console.log(`Vecchi pagamenti: ${count} tentativi trasferiti.`);
    }
    await backfills.insertOne({ _id: IMPORT, doneAt: new Date(), count });
  } finally {
    await source.end();
  }
}

async function main() {
  const config = z
    .object({
      PAYMENTS_MONGODB_URL: z.string().startsWith('mongodb'),
      PAYMENTS_DATABASE_URL: z.url().startsWith('postgres').optional(),
    })
    .parse(process.env);
  if (!config.PAYMENTS_DATABASE_URL) return;
  const url = config.PAYMENTS_MONGODB_URL;
  const client = await createMongoClient(url, 'payments-import').connect();
  try {
    await importPayments(client.db(databaseName(url)), config.PAYMENTS_DATABASE_URL);
  } finally {
    await client.close();
  }
}

if (require.main === module)
  main().catch((error: unknown) => {
    console.error('Trasferimento dei pagamenti non riuscito.', error);
    process.exitCode = 1;
  });
