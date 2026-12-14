import { Controller, Get, Headers, Inject, Param, Query } from '@nestjs/common';
import type { Db } from 'mongodb';
import { z } from 'zod';
import { MONGO_DATABASE } from '@eventflow/mongo';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { uuidParam } from '../access';
import { eventHolders } from './holders';

/** Chiamata interna di Notification; l'API Gateway non la inoltra. */
@Controller('internal/events')
export class EventHoldersController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(MONGO_DATABASE) private readonly db: Db,
  ) {}

  @Get(':eventId/holders')
  async list(
    @Headers('authorization') auth: string | undefined,
    @Param('eventId') eventId: string,
    @Query('before') before: unknown,
  ) {
    await this.verifier.service(auth, 'eventflow-notification', 'event-holders');
    return eventHolders(
      this.db,
      uuidParam(eventId),
      new Date(parseInput(z.iso.datetime(), before)),
    );
  }
}
