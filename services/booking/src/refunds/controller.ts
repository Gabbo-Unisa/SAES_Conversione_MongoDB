import { Controller, Get, Headers, Inject, Param, Query } from '@nestjs/common';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { z } from 'zod';
import { OrganizerRefunds } from './organizer';
import { orderPageSchema } from '../orders/pagination';

@Controller('api/v1/organizations/:organizationId/events/:eventId/orders')
export class OrganizerOrdersController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(OrganizerRefunds) private readonly refunds: OrganizerRefunds,
  ) {}

  private async actor(authorization: string | undefined) {
    const actor = await this.verifier.user(authorization);
    return actor.subject;
  }
  @Get() async list(
    @Headers('authorization') auth: string | undefined,
    @Param('organizationId') org: string,
    @Param('eventId') event: string,
    @Query() input: unknown,
  ) {
    const actor = await this.actor(auth);
    const { page } = parseInput(z.strictObject({ page: orderPageSchema }), input);
    return this.refunds.list(
      actor,
      parseInput(z.uuid(), org).toLowerCase(),
      parseInput(z.uuid(), event).toLowerCase(),
      page,
    );
  }
  // Passo 4a: niente più richieste di rimborso (non sono nella traccia). Il resto del flusso dei
  // rimborsi esce con il passo 4c.
}

@Controller('internal/organizations/:organizationId/events/:eventId/order-updates-access')
export class OrderUpdatesAccessController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(OrganizerRefunds) private readonly refunds: OrganizerRefunds,
  ) {}
  @Get() async get(
    @Headers('authorization') auth: string | undefined,
    @Param('organizationId') org: string,
    @Param('eventId') event: string,
  ) {
    const actor = await this.verifier.user(auth);
    return this.refunds.canSubscribe(
      actor.subject,
      parseInput(z.uuid(), org).toLowerCase(),
      parseInput(z.uuid(), event).toLowerCase(),
    );
  }
}
