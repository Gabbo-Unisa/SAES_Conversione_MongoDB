import { Controller, Get, Header, Headers, Inject, Param, Query } from '@nestjs/common';
import type { Db, Filter } from 'mongodb';
import { z } from 'zod';
import { MONGO_DATABASE } from '@eventflow/mongo';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { requireManager, uuidParam } from './access';
import { collections, type Collections, type TicketDocument } from './collections';
import { QrCredentials } from './qr-credentials';

const PAGE_SIZE = 50;
/** Quanti caratteri finali del codice si mostrano: bastano a riconoscerlo, non a usarlo. */
const VISIBLE_CODE_LENGTH = 4;

const query = z.strictObject({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  orderId: z
    .uuid()
    .transform((value) => value.toLowerCase())
    .optional(),
  status: z.enum(['EMESSO', 'UTILIZZATO']).optional(),
  categoryName: z.string().min(1).max(60).optional(),
});

/**
 * I biglietti emessi di un evento, per il gestore del suo organizzatore (UC-REP-01, flusso 1a e
 * dettaglio di un ordine). Il codice completo e il QR non escono mai: li vede solo il cliente.
 */
@Controller('api/v1/organizations/:organizerId/events/:eventId/tickets')
export class EventTicketsController {
  private readonly c: Collections;
  constructor(
    @Inject(MONGO_DATABASE) db: Db,
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(QrCredentials) private readonly credentials: QrCredentials,
  ) {
    this.c = collections(db);
  }

  @Get()
  @Header('cache-control', 'no-store')
  async list(
    @Headers('authorization') authorization: string | undefined,
    @Param('organizerId') organizer: string,
    @Param('eventId') event: string,
    @Query() input: unknown,
  ) {
    const organizerId = uuidParam(organizer);
    requireManager(await this.verifier.user(authorization), organizerId);
    const { page, orderId, status, categoryName } = parseInput(query, input);
    const mine = { organizerId, eventId: uuidParam(event) };
    const filter: Filter<TicketDocument> = {
      ...mine,
      ...(orderId ? { orderId } : {}),
      ...(categoryName ? { categoryName } : {}),
      ...(status ? { entry: status === 'EMESSO' ? null : { $ne: null } } : {}),
    };
    const [tickets, total, categories] = await Promise.all([
      this.c.tickets
        .find(filter)
        .sort({ sectorName: 1, row: 1, number: 1, _id: 1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .toArray(),
      this.c.tickets.countDocuments(filter),
      this.c.tickets.distinct('categoryName', mine),
    ]);
    return {
      tickets: tickets.map((ticket) => ({
        id: ticket._id,
        orderId: ticket.orderId,
        codeEnding: this.credentials
          .reveal({
            id: ticket._id,
            qrKeyId: ticket.qrKeyId,
            qrEncrypted: ticket.qrEncrypted.value(),
          })
          .slice(-VISIBLE_CODE_LENGTH),
        categoryName: ticket.categoryName,
        sectorName: ticket.sectorName,
        row: ticket.row,
        number: ticket.number,
        ...(ticket.unnumbered ? { unnumbered: true as const } : {}),
        status: ticket.entry ? ('UTILIZZATO' as const) : ('EMESSO' as const),
        issuedAt: ticket.issuedAt.toISOString(),
        usedAt: ticket.entry?.at.toISOString() ?? null,
      })),
      categories: categories.sort((a, b) => a.localeCompare(b, 'it')),
      total,
      page,
      pageSize: PAGE_SIZE,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    };
  }
}
