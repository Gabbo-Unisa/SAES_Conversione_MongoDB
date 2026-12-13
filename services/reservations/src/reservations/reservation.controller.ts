import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { requireCustomer, uuidInput, uuidParam } from '../access';
import { ReservationLifecycle } from './lifecycle';
import { Reserve } from './reserve';

/** Le prenotazioni del cliente: ognuno vede e modifica solo le proprie. */
@Controller('api/v1/reservations')
export class ReservationController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(Reserve) private readonly reserve: Reserve,
    @Inject(ReservationLifecycle) private readonly lifecycle: ReservationLifecycle,
  ) {}

  @Post()
  async create(
    @Headers('authorization') auth: string | undefined,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: unknown,
  ) {
    const user = await this.verifier.user(auth);
    requireCustomer(user);
    return this.reserve.run(user.subject, key, body);
  }

  @Get()
  async list(@Headers('authorization') auth: string | undefined, @Query() query: unknown) {
    const { subject } = await this.verifier.user(auth);
    const { eventId } = parseInput(z.strictObject({ eventId: uuidInput.optional() }), query);
    return this.lifecycle.live(subject, eventId);
  }

  @Get(':id')
  async read(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    const { subject } = await this.verifier.user(auth);
    return this.lifecycle.read(subject, uuidParam(id));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    const { subject } = await this.verifier.user(auth);
    return this.lifecycle.cancel(subject, uuidParam(id));
  }
}
