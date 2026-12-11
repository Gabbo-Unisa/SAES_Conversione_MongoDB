import { Controller, Get, Inject, Param, Req, UseGuards } from '@nestjs/common';
import { UserGuard, type UserRequest } from '../user.guard';
import { resourceId } from './organization.controller';
import { MembershipService } from './membership.service';

@Controller('api/v1')
@UseGuards(UserGuard)
export class MembershipController {
  constructor(@Inject(MembershipService) private readonly members: MembershipService) {}
  @Get('organizations/:id/members') list(@Req() req: UserRequest, @Param('id') id: string) {
    return this.members.list(req.actor, resourceId(id));
  }
}
