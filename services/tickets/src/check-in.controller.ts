import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { checkInInput, ticketVerificationInput } from '@eventflow/event-contracts';
import { parseInput, TokenVerifier } from '@eventflow/service-runtime';
import { staffActor, uuidParam } from './access';
import { AssignedEvents } from './assigned-events';
import { CheckIn } from './check-in';

/** L'area dello staff: eventi assegnati (UC-ACS-01), verifica (UC-ACS-02) e ingressi (UC-ACS-03). */
@Controller('api/v1/check-in')
export class CheckInController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(AssignedEvents) private readonly events: AssignedEvents,
    @Inject(CheckIn) private readonly checkIn: CheckIn,
  ) {}

  private async staff(authorization: string | undefined) {
    return staffActor(await this.verifier.user(authorization));
  }

  @Get('events')
  async list(@Headers('authorization') authorization: string | undefined) {
    return this.events.list(await this.staff(authorization));
  }

  @Get('events/:eventId')
  async detail(
    @Headers('authorization') authorization: string | undefined,
    @Param('eventId') eventId: string,
  ) {
    return this.events.detail(await this.staff(authorization), uuidParam(eventId));
  }

  @Post('verify')
  @HttpCode(200)
  async verify(@Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const staff = await this.staff(authorization);
    return this.checkIn.verify(staff, parseInput(ticketVerificationInput, body));
  }

  @Post()
  @HttpCode(200)
  async register(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    const staff = await this.staff(authorization);
    return this.checkIn.register(staff, parseInput(checkInInput, body));
  }
}
