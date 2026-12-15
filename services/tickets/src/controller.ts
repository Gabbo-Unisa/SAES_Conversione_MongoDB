import { Controller, Get, Header, Headers, Inject, Param, Query, Res } from '@nestjs/common';
import { ApiError, parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { MONGO_DATABASE } from '@eventflow/mongo';
import type { Response } from 'express';
import type { Db } from 'mongodb';
import { toBuffer } from 'qrcode';
import { z } from 'zod';
import { uuidParam } from './access';
import { collections, type Collections, type TicketDocument } from './collections';
import { QrCredentials } from './qr-credentials';

const missingTicket = () => new ApiError(404, 'NOT_FOUND', 'Biglietto non trovato.');

const PAGE_SIZE = 20;
const pageQuery = z.strictObject({ page: z.coerce.number().int().min(1).max(10_000).default(1) });

/** Il biglietto come lo vede chi l'ha comprato: né il codice né il QR. */
const view = (ticket: TicketDocument) => ({
  id: ticket._id,
  sectorName: ticket.sectorName,
  row: ticket.row,
  number: ticket.number,
  ...(ticket.unnumbered ? { unnumbered: true as const } : {}),
  categoryName: ticket.categoryName,
  status: ticket.entry ? ('UTILIZZATO' as const) : ('EMESSO' as const),
  usedAt: ticket.entry?.at.toISOString() ?? null,
});

/**
 * UC-ACQ-05, «I miei biglietti»: tutti i biglietti del cliente, dagli acquisti più recenti. Il
 * cliente si ricava solo dal token, mai da un parametro.
 */
@Controller('api/v1/tickets')
export class BuyerTicketsController {
  private readonly c: Collections;

  constructor(
    @Inject(MONGO_DATABASE) db: Db,
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
  ) {
    this.c = collections(db);
  }

  @Get()
  @Header('cache-control', 'no-store')
  async list(@Headers('authorization') authorization: string | undefined, @Query() input: unknown) {
    const user = await this.verifier.user(authorization);
    const { page } = parseInput(pageQuery, input);
    const mine = { buyerSubject: user.subject };
    const [tickets, total] = await Promise.all([
      this.c.tickets
        .find(mine)
        .sort({ issuedAt: -1, orderId: 1, sectorName: 1, row: 1, number: 1, _id: 1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .toArray(),
      this.c.tickets.countDocuments(mine),
    ]);
    return {
      tickets: tickets.map((ticket) => ({
        ...view(ticket),
        orderId: ticket.orderId,
        eventId: ticket.eventId,
      })),
      total,
      page,
      pageSize: PAGE_SIZE,
    };
  }
}

/** UC-ACQ-05: i biglietti di un ordine, visibili solo al cliente che l'ha comprato. */
@Controller('api/v1/orders/:id/tickets')
export class TicketController {
  private readonly c: Collections;

  constructor(
    @Inject(MONGO_DATABASE) db: Db,
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(QrCredentials) private readonly credentials: QrCredentials,
  ) {
    this.c = collections(db);
  }

  @Get()
  async list(@Headers('authorization') authorization: string | undefined, @Param('id') id: string) {
    const tickets = await this.c.tickets
      .find(await this.ownedOrder(authorization, id))
      .sort({ sectorName: 1, row: 1, number: 1 })
      .toArray();
    // Nessun biglietto: l'ordine non è del cliente, oppure i biglietti non sono ancora emessi.
    if (!tickets.length) throw missingTicket();
    return { tickets: tickets.map(view) };
  }

  @Get(':ticketId/qr')
  async qr(
    @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string,
    @Param('ticketId') ticketId: string,
    @Res() response: Response,
  ) {
    const ticket = await this.ownedTicket(authorization, id, ticketId);
    const png = await toBuffer(this.reveal(ticket), { scale: 8 });
    response.set('content-type', 'image/png');
    response.set('cross-origin-resource-policy', 'same-origin');
    response.end(png);
  }

  @Get(':ticketId/code')
  async code(
    @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string,
    @Param('ticketId') ticketId: string,
  ) {
    return { code: this.reveal(await this.ownedTicket(authorization, id, ticketId)) };
  }

  private reveal(ticket: TicketDocument) {
    return this.credentials.reveal({
      id: ticket._id,
      qrKeyId: ticket.qrKeyId,
      qrEncrypted: ticket.qrEncrypted.value(),
    });
  }

  private async ownedTicket(authorization: string | undefined, id: string, ticketId: string) {
    const ticket = await this.c.tickets.findOne({
      ...(await this.ownedOrder(authorization, id)),
      _id: uuidParam(ticketId),
    });
    if (!ticket) throw missingTicket();
    return ticket;
  }

  private async ownedOrder(authorization: string | undefined, id: string) {
    const user = await this.verifier.user(authorization);
    return { orderId: uuidParam(id), buyerSubject: user.subject };
  }
}
