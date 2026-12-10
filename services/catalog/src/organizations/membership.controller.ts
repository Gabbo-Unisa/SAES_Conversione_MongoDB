import { Body, Controller, Get, Inject, Param, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from '@eventflow/service-runtime';
import { UserGuard, type UserRequest } from '../user.guard';
import { resourceId } from './organization.controller';
import { MembershipService } from './membership.service';

const subject = (value: string) =>
  parseInput(
    z
      .string()
      .min(1)
      .max(128)
      .regex(/^[\w:-]+$/),
    value,
  );

@Controller('api/v1')
@UseGuards(UserGuard)
export class MembershipController {
  constructor(@Inject(MembershipService) private readonly members: MembershipService) {}
  @Get('organizations/:id/members') list(@Req() req: UserRequest, @Param('id') id: string) {
    return this.members.list(req.actor, resourceId(id));
  }
  @Put('organizations/:id/members/:user/events/:eventId') assign(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('user') user: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return this.members.assignEvent(
      req.actor,
      resourceId(id),
      subject(user),
      resourceId(eventId),
      parseInput(z.strictObject({ assigned: z.boolean() }), body).assigned,
    );
  }
}
