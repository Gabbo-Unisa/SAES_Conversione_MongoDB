/**
 * Passo 4c, una volta sola: copia in MongoDB le vendite, i posti e le prenotazioni del vecchio
 * servizio Booking (PostgreSQL). Gira nel container «setup». Il vecchio database viene solo letto;
 * sparirà con il passo 5.
 *
 * In Booking prenotazione e ordine erano la stessa cosa: qui la prenotazione di un ordine
 * trasferito ha lo stesso id dell'ordine.
 */
import { createHash } from 'node:crypto';
import { MongoBulkWriteError, type AnyBulkWriteOperation, type Collection, type Db } from 'mongodb';
import { Client } from 'pg';
import { z } from 'zod';
import type { ReservedSeat, VenueMap } from '@eventflow/event-contracts';
import { createMongoClient, databaseName } from '@eventflow/mongo';
import {
  collections,
  seatKey,
  type ReservationDocument,
  type SaleDocument,
  type SeatDocument,
} from './collections';

const IMPORT = 'passo-4c-vecchio-booking';
const CHUNK = 1000;

type SaleRow = Omit<SaleDocument, '_id' | 'organizerId' | 'categories'> & {
  id: string;
  organizationId: string;
  seatMap: VenueMap | null;
};
type SeatRow = Omit<ReservedSeat, 'sectorName'> & {
  saleId: string;
  sectorName: string;
  state: 'AVAILABLE' | 'HELD' | 'SOLD';
  currentOrderId: string | null;
};
type OrderRow = {
  id: string;
  saleId: string;
  organizationId: string;
  buyerSubject: string;
  title: string;
  currency: 'EUR';
  totalMinor: number;
  state: 'HELD' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED';
  createdAt: Date;
  expiresAt: Date;
  confirmedAt: Date | null;
};
type ItemRow = ReservedSeat & { orderId: string };

function byOrder(items: ItemRow[]) {
  const groups = new Map<string, ItemRow[]>();
  for (const item of items) groups.set(item.orderId, [...(groups.get(item.orderId) ?? []), item]);
  return groups;
}

/** Salva a blocchi; se il trasferimento si interrompe, si può ripetere da capo. */
async function save<T extends { _id: string }>(collection: Collection<T>, documents: T[]) {
  for (let i = 0; i < documents.length; i += CHUNK)
    await (collection as unknown as Collection<{ _id: string }>).bulkWrite(
      documents.slice(i, i + CHUNK).map((document): AnyBulkWriteOperation<{ _id: string }> => ({
        replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true },
      })),
    );
}

export function convertSale(row: SaleRow, seats: SeatRow[]): SaleDocument {
  const categories = new Map(
    seats.map(({ categoryId: id, categoryName: name, priceMinor }) => [
      id,
      { id, name, priceMinor },
    ]),
  );
  return {
    _id: row.id,
    organizerId: row.organizationId,
    title: row.title,
    currency: row.currency,
    timeZone: row.timeZone,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    salesStartsAt: row.salesStartsAt,
    salesEndsAt: row.salesEndsAt,
    categories: [...categories.values()],
    paused: row.paused,
    commandVersion: row.commandVersion,
    version: row.version,
    snapshotHash: row.snapshotHash,
    createdAt: row.createdAt,
  };
}

/** I posti venduti restano venduti; quelli di una prenotazione mai pagata tornano liberi. */
export function convertSeat(row: SeatRow): SeatDocument {
  const sold = row.state === 'SOLD';
  return {
    _id: seatKey(row.saleId, row.seatId),
    eventId: row.saleId,
    seatId: row.seatId,
    sectorName: row.sectorName,
    row: row.row,
    number: row.number,
    categoryId: row.categoryId,
    state: sold ? 'VENDUTO' : 'LIBERO',
    reservationId: sold ? row.currentOrderId : null,
  };
}

const states = {
  CONFIRMED: 'CONVERTITA',
  CANCELLED: 'ANNULLATA',
  REFUNDED: 'ANNULLATA',
  EXPIRED: 'SCADUTA',
  HELD: 'SCADUTA',
} as const;

export function convertReservation(row: OrderRow, items: ItemRow[]): ReservationDocument {
  const paidAt = row.state === 'CONFIRMED' ? (row.confirmedAt ?? row.createdAt) : null;
  return {
    _id: row.id,
    eventId: row.saleId,
    organizerId: row.organizationId,
    title: row.title,
    buyerSubject: row.buyerSubject,
    requestKey: row.id,
    requestHash: createHash('sha256').update(row.id).digest('hex'),
    state: states[row.state],
    items: items.map(
      ({ seatId, sectorName, row: line, number, categoryId, categoryName, priceMinor }) => ({
        seatId,
        sectorName,
        row: line,
        number,
        categoryId,
        categoryName,
        priceMinor,
      }),
    ),
    currency: row.currency,
    totalMinor: row.totalMinor,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    payment: paidAt && { orderId: row.id, startedAt: paidAt, deadline: row.expiresAt },
    closedAt: paidAt ?? row.expiresAt,
    version: 1,
  };
}

export async function importBooking(db: Db, url: string) {
  const { backfills, sales, seatMaps, seats, reservations } = collections(db);
  if (await backfills.findOne({ _id: IMPORT })) return;
  const source = new Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await source.connect();
  try {
    const rows = async <T extends object>(sql: string, ...values: unknown[]) =>
      (await source.query<T>(sql, values)).rows;
    const [table] = await rows<{ found: string | null }>(
      `SELECT to_regclass('"Sale"')::text AS found`,
    );
    let count = 0;
    if (table?.found) {
      const saleRows = await rows<SaleRow>('SELECT * FROM "Sale"');
      for (const sale of saleRows) {
        const seatRows = await rows<SeatRow>(
          'SELECT * FROM "SeatInventory" WHERE "saleId" = $1',
          sale.id,
        );
        await save(seats, seatRows.map(convertSeat));
        if (sale.seatMap) await save(seatMaps, [{ _id: sale.id, map: sale.seatMap }]);
        await save(sales, [convertSale(sale, seatRows)]);
      }
      const orders = await rows<OrderRow>('SELECT * FROM "Order"');
      const items = await rows<ItemRow>(`
        SELECT i."orderId", i."seatId", i."sectorName", i.row, i.number, s."categoryId",
          i."categoryName", i."priceMinor"
        FROM "OrderItem" i JOIN "SeatInventory" s USING ("saleId", "seatId")
        ORDER BY i."sectorName", i.row, i.number`);
      const itemsOf = byOrder(items);
      await save(
        reservations,
        orders.map((order) => convertReservation(order, itemsOf.get(order.id) ?? [])),
      );
      count = orders.length;
      console.log(
        `Vecchio Booking: ${saleRows.length} vendite e ${count} prenotazioni trasferite.`,
      );
    }
    await backfills.insertOne({ _id: IMPORT, doneAt: new Date(), count });
  } finally {
    await source.end();
  }
}

async function main() {
  const config = z
    .object({
      RESERVATIONS_MONGODB_URL: z.string().startsWith('mongodb'),
      BOOKING_DATABASE_URL: z.url().startsWith('postgres').optional(),
    })
    .parse(process.env);
  if (!config.BOOKING_DATABASE_URL) return;
  const url = config.RESERVATIONS_MONGODB_URL;
  const client = await createMongoClient(url, 'reservations-import').connect();
  try {
    await importBooking(client.db(databaseName(url)), config.BOOKING_DATABASE_URL);
  } finally {
    await client.close();
  }
}

if (require.main === module)
  main().catch((error: unknown) => {
    console.error('Trasferimento delle prenotazioni non riuscito.', error);
    if (error instanceof MongoBulkWriteError) console.error(JSON.stringify(error.writeErrors));
    process.exitCode = 1;
  });
