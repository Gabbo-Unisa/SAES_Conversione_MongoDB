/**
 * Passo 4c, una volta sola: copia in MongoDB gli ordini pagati del vecchio servizio Booking
 * (PostgreSQL). Gira nel container «setup», dopo il trasferimento delle prenotazioni. Il vecchio
 * database viene solo letto; sparirà con il passo 5.
 *
 * In Booking la commissione non c'era: agli ordini trasferiti si applica l'aliquota iniziale.
 */
import { Binary, type Db, type MongoClient } from 'mongodb';
import { Client } from 'pg';
import { z } from 'zod';
import {
  commissionOf,
  message,
  ORDER_EVENTS,
  orderCompletedSchema,
  type ReservedSeat,
} from '@eventflow/event-contracts';
import { createMongoClient, databaseName, enqueue, runTransaction } from '@eventflow/mongo';
import { collections, type OrderDocument } from './collections';
import { commissionPercent } from './config';

const IMPORT = 'passo-4c-vecchio-booking';

type OrderRow = {
  id: string;
  saleId: string;
  organizationId: string;
  buyerSubject: string;
  title: string;
  currency: 'EUR';
  totalMinor: number;
  createdAt: Date;
  confirmedAt: Date;
  confirmedPaymentId: string;
  attemptId: string;
  contactEmail: Buffer | null;
  contactFirstName: Buffer | null;
  contactLastName: Buffer | null;
};
type ItemRow = ReservedSeat & { orderId: string };

function byOrder(items: ItemRow[]) {
  const groups = new Map<string, ItemRow[]>();
  for (const item of items) groups.set(item.orderId, [...(groups.get(item.orderId) ?? []), item]);
  return groups;
}

export function convertOrder(
  row: OrderRow,
  items: ItemRow[],
  commissionBasisPoints: number,
): OrderDocument {
  // I dati del cliente restano cifrati com'erano: la chiave e il contesto sono gli stessi.
  const sealed = (value: Buffer | null) => value && new Binary(value);
  return {
    _id: row.id,
    reservationId: row.id,
    eventId: row.saleId,
    organizerId: row.organizationId,
    title: row.title,
    buyerSubject: row.buyerSubject,
    contact: {
      email: sealed(row.contactEmail),
      firstName: sealed(row.contactFirstName),
      lastName: sealed(row.contactLastName),
    },
    requestKey: row.id,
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
    state: 'COMPLETATO',
    createdAt: row.createdAt,
    paymentDeadline: row.confirmedAt,
    paymentStarted: true,
    payment: {
      attemptId: row.attemptId,
      provider: row.confirmedPaymentId.startsWith('pi_') ? 'stripe' : 'fake',
      providerPaymentId: row.confirmedPaymentId,
      verifiedAt: row.confirmedAt,
    },
    commission: commissionOf(row.totalMinor, commissionBasisPoints),
    paidAt: row.confirmedAt,
    completedAt: row.confirmedAt,
    cancelledAt: null,
    cancelReason: null,
    version: 1,
  };
}

export async function importBooking(
  db: Db,
  client: MongoClient,
  url: string,
  commissionBasisPoints: number,
) {
  const { backfills, orders } = collections(db);
  if (await backfills.findOne({ _id: IMPORT })) return;
  const source = new Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await source.connect();
  try {
    const rows = async <T extends object>(sql: string) => (await source.query<T>(sql)).rows;
    const [table] = await rows<{ found: string | null }>(
      `SELECT to_regclass('"Order"')::text AS found`,
    );
    let count = 0;
    if (table?.found) {
      const orderRows = await rows<OrderRow>(`
        SELECT o.*, p."attemptId" FROM "Order" o
        JOIN "PaymentAuthorization" p ON p."orderId" = o.id WHERE o.state = 'CONFIRMED'`);
      const items = await rows<ItemRow>(`
        SELECT i."orderId", i."seatId", i."sectorName", i.row, i.number, s."categoryId",
          i."categoryName", i."priceMinor"
        FROM "OrderItem" i JOIN "SeatInventory" s USING ("saleId", "seatId")
        ORDER BY i."sectorName", i.row, i.number`);
      const itemsOf = byOrder(items);
      for (const row of orderRows) {
        const order = convertOrder(row, itemsOf.get(row.id) ?? [], commissionBasisPoints);
        await runTransaction(client, async (session) => {
          if (await orders.findOne({ _id: order._id }, { session })) return;
          await orders.insertOne(order, { session });
          // Così anche i cruscotti dell'organizzatore conoscono gli ordini trasferiti.
          await enqueue(db, session, completedMessage(order));
        });
      }
      count = orderRows.length;
      console.log(`Vecchio Booking: ${count} ordini trasferiti.`);
    }
    await backfills.insertOne({ _id: IMPORT, doneAt: new Date(), count });
  } finally {
    await source.end();
  }
}

function completedMessage(order: OrderDocument) {
  return message(
    'orders',
    ORDER_EVENTS.completed,
    order._id,
    order.version,
    orderCompletedSchema.parse({
      orderId: order._id,
      eventId: order.eventId,
      organizerId: order.organizerId,
      ticketCount: order.items.length,
      currency: order.currency,
      totalMinor: order.totalMinor,
      commissionBasisPoints: order.commission?.basisPoints,
      commissionMinor: order.commission?.commissionMinor,
      netMinor: order.commission?.netMinor,
      paidAt: order.paidAt?.toISOString(),
      completedAt: order.completedAt?.toISOString(),
    }),
  );
}

async function main() {
  const config = z
    .object({
      ORDERS_MONGODB_URL: z.string().startsWith('mongodb'),
      BOOKING_DATABASE_URL: z.url().startsWith('postgres').optional(),
      COMMISSION_PERCENT: commissionPercent,
    })
    .parse(process.env);
  if (!config.BOOKING_DATABASE_URL) return;
  const url = config.ORDERS_MONGODB_URL;
  const client = await createMongoClient(url, 'orders-import').connect();
  try {
    await importBooking(
      client.db(databaseName(url)),
      client,
      config.BOOKING_DATABASE_URL,
      config.COMMISSION_PERCENT,
    );
  } finally {
    await client.close();
  }
}

if (require.main === module)
  main().catch((error: unknown) => {
    console.error('Trasferimento degli ordini non riuscito.', error);
    process.exitCode = 1;
  });
