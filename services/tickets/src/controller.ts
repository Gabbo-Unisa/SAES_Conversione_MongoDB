import { Controller, Get, Headers, Inject, Param, Res } from '@nestjs/common';
import { ApiError, TokenVerifier } from '@eventflow/service-runtime';
import { MONGO_DATABASE } from '@eventflow/mongo';
import type { Response } from 'express';
import type { Db } from 'mongodb';
import { toBuffer } from 'qrcode';
import { uuidParam } from './access';
import { collections, type Collections, type TicketDocument } from './collections';
import { QrCredentials } from './qr-credentials';

const missingTicket = () => new ApiError(404, 'NOT_FOUND', 'Biglietto non trovato.');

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
    return {
      tickets: tickets.map((ticket) => ({
        id: ticket._id,
        sectorName: ticket.sectorName,
        row: ticket.row,
        number: ticket.number,
        categoryName: ticket.categoryName,
        status: ticket.entry ? ('UTILIZZATO' as const) : ('EMESSO' as const),
        usedAt: ticket.entry?.at.toISOString() ?? null,
      })),
    };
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
