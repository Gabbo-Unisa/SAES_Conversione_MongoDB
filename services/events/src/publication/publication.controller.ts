import { Body, Controller, Get, Inject, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from '@eventflow/service-runtime';
import { uuidParam } from '../access';
import { UserGuard, type UserRequest } from '../user.guard';
import { PublicationService } from './publication.service';

@Controller('api/v1/organizations/:id/events/:eventId')
@UseGuards(UserGuard)
export class PublicationController {
  constructor(@Inject(PublicationService) private readonly publications: PublicationService) {}
  @Put('availability') change(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(
      z.strictObject({ paused: z.boolean(), expectedVersion: z.number().int().nonnegative() }),
      body,
    );
    return this.publications.setPaused(
      req.actor,
      uuidParam(id),
      uuidParam(eventId),
      input.paused,
      input.expectedVersion,
    );
  }
  @Get('publication') preview(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
  ) {
    return this.publications.preview(req.actor, uuidParam(id), uuidParam(eventId));
  }
  @Post('publication') publish(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(z.strictObject({ revision: z.number().int().nonnegative() }), body);
    return this.publications.publish(req.actor, uuidParam(id), uuidParam(eventId), input.revision);
  }
  @Post('publication/retry') retry(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(
      z.strictObject({ expectedAttempt: z.number().int().positive() }),
      body,
    );
    const key = parseInput(z.uuid(), req.header('idempotency-key'));
    return this.publications.retry(
      req.actor,
      uuidParam(id),
      uuidParam(eventId),
      input.expectedAttempt,
      key,
    );
  }
}
