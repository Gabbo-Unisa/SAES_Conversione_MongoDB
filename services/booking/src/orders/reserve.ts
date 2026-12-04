import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { MAX_SEATS_PER_ORDER } from '@eventflow/event-contracts';
import { parseInput, type SecretBox } from '@eventflow/service-runtime';
import type { Prisma, Sale } from '../generated/client';
import { Database } from '../database';
import { salesState } from '../sale-reader';
import {
  decisionTime,
  lockOrder,
  lockSeats,
  lockSlot,
  transaction,
  type Transaction,
} from './transaction';
import { orderView } from './view';
import { release } from './release';
import { recordOrderStatistics } from './statistics';

export const ORDER_HOLD_DURATION_MS = 10 * 60 * 1_000;

export const reserveInput = z.strictObject({
  saleId: z.uuid().transform((value) => value.toLowerCase()),
  seatIds: z
    .array(z.string().regex(/^(?:[A-Z][A-Z0-9]{0,3}-)?r\d{1,2}-s\d{1,2}$/))
    .min(1)
    .max(MAX_SEATS_PER_ORDER)
    .refine((ids) => new Set(ids).size === ids.length, 'Scegli posti diversi.'),
});
type Input = z.infer<typeof reserveInput>;
type Result = { status: number; body: Prisma.InputJsonObject };
const failure = (status: number, code: string, message: string): Result => ({
  status,
  body: { code, message },
});

/** Chi compra: email, nome e cognome presi dal suo account. */
export type Contact = { email: string; firstName: string | null; lastName: string | null };

/**
 * I dati del cliente sono salvati cifrati, ognuno con il suo contesto: un valore cifrato non si
 * può spostare su un altro ordine o in un'altra colonna.
 */
export const contactContext = {
  email: (orderId: string) => orderId,
  firstName: (orderId: string) => `${orderId}:first-name`,
  lastName: (orderId: string) => `${orderId}:last-name`,
};

export class Reserve {
  constructor(
    private readonly db: Database,
    private readonly contactBox?: SecretBox,
  ) {}
  async run(buyer: string, keyInput: unknown, input: unknown, contact?: Contact): Promise<Result> {
    return this.execute(buyer, keyInput, parseInput(reserveInput, input), contact);
  }
  private async execute(
    buyer: string,
    keyInput: unknown,
    data: Input,
    contact?: Contact,
  ): Promise<Result> {
    const key = parseInput(z.uuid(), keyInput).toLowerCase();
    const hash = createHash('sha256')
      .update(JSON.stringify({ saleId: data.saleId, seatIds: [...data.seatIds].sort() }))
      .digest('hex');
    return transaction(this.db, async (tx) => {
      // A key is scoped to the buyer, including retries that accidentally name another sale.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`reserve:${buyer}:${key}`}, 0))`;
      const previous = await tx.reservationRequest.findUnique({
        where: { buyerSubject_key: { buyerSubject: buyer, key } },
      });
      if (previous) {
        if (previous.payloadHash !== hash)
          return failure(
            409,
            'IDEMPOTENCY_CONFLICT',
            'La chiave è già stata usata per un’altra richiesta.',
          );
        return {
          status: previous.status,
          body: z.record(z.string(), z.json()).parse(previous.response),
        };
      }
      const result = await this.create(tx, buyer, data, contact);
      await tx.reservationRequest.create({
        data: {
          buyerSubject: buyer,
          key,
          payloadHash: hash,
          status: result.status,
          response: result.body,
        },
      });
      return result;
    });
  }

  private sealContact(contact: Contact | undefined, id: string) {
    const box = this.contactBox;
    const seal = (value: string | null | undefined, context: string) =>
      value && box ? box.seal(value, context) : null;
    return {
      contactEmail: seal(contact?.email, contactContext.email(id)),
      contactFirstName: seal(contact?.firstName, contactContext.firstName(id)),
      contactLastName: seal(contact?.lastName, contactContext.lastName(id)),
    };
  }
  private async create(
    tx: Transaction,
    buyer: string,
    data: Input,
    contact?: Contact,
  ): Promise<Result> {
    // SHARE permits concurrent buyers but conflicts with the pause UPDATE.
    const [sale] = await tx.$queryRaw<
      Sale[]
    >`SELECT * FROM "Sale" WHERE id = ${data.saleId}::uuid FOR SHARE`;
    if (!sale) return failure(404, 'NOT_FOUND', 'Vendita non trovata.');
    const slot = await lockSlot(tx, buyer, sale.id);
    const old = slot.currentOrderId ? await lockOrder(tx, slot.currentOrderId) : undefined;
    const oldItems = old ? await tx.orderItem.findMany({ where: { orderId: old.id } }) : [];
    const seats = await lockSeats(tx, sale.id, [
      ...data.seatIds,
      ...oldItems.map((item) => item.seatId),
    ]);
    const now = await decisionTime(tx);
    if (old?.state === 'HELD' && old.expiresAt <= now) await release(tx, old, 'EXPIRED');
    else if (old?.state === 'HELD')
      return failure(409, 'ACTIVE_ORDER', 'Hai già una prenotazione attiva per questo evento.');
    if (salesState(sale, now) !== 'OPEN')
      return failure(409, 'SALES_NOT_OPEN', 'Al momento non si possono fare nuove prenotazioni.');
    const selected = seats.filter((seat) => data.seatIds.includes(seat.seatId));
    if (selected.length !== data.seatIds.length)
      return failure(422, 'INVALID_SEATS', 'I posti non appartengono a questo evento.');
    if (
      selected.some(
        (seat) =>
          seat.state === 'SOLD' ||
          (seat.state === 'HELD' && seat.expiresAt && seat.expiresAt > now),
      )
    )
      return failure(409, 'SEATS_UNAVAILABLE', 'Uno dei posti è già occupato. Aggiorna la scelta.');
    const expiresAt = new Date(Math.min(+now + ORDER_HOLD_DURATION_MS, +sale.salesEndsAt));
    const id = randomUUID();
    const order = await tx.order.create({
      data: {
        id,
        ...this.sealContact(contact, id),
        saleId: sale.id,
        buyerSubject: buyer,
        organizationId: sale.organizationId,
        title: sale.title,
        currency: sale.currency,
        totalMinor: selected.reduce((sum, seat) => sum + seat.priceMinor, 0),
        createdAt: now,
        expiresAt,
        items: {
          create: selected.map(({ seatId, row, number, sectorName, categoryName, priceMinor }) => ({
            seatId,
            row,
            number,
            sectorName,
            categoryName,
            priceMinor,
          })),
        },
      },
      include: { items: { orderBy: [{ sectorName: 'asc' }, { row: 'asc' }, { number: 'asc' }] } },
    });
    await tx.seatInventory.updateMany({
      where: { saleId: sale.id, seatId: { in: data.seatIds } },
      data: {
        state: 'HELD',
        currentOrderId: order.id,
        expiresAt,
        version: { increment: 1 },
      },
    });
    await tx.buyerSaleSlot.update({
      where: { buyerSubject_saleId: { buyerSubject: buyer, saleId: sale.id } },
      data: { currentOrderId: order.id },
    });
    await recordOrderStatistics(tx, order.id);
    return { status: 201, body: orderView(order, now) };
  }
}
