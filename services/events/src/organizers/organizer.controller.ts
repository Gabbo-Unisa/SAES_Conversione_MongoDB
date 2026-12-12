import { Controller, Get, Inject, Param, Req, UseGuards } from '@nestjs/common';
import { uuidParam } from '../access';
import { UserGuard, type UserRequest } from '../user.guard';
import { Organizers } from './organizers';

@Controller('api/v1/organizations')
@UseGuards(UserGuard)
export class OrganizerController {
  constructor(@Inject(Organizers) private readonly organizers: Organizers) {}
  @Get() list(@Req() request: UserRequest) {
    return this.organizers.list(request.actor);
  }
  @Get(':id') get(@Req() request: UserRequest, @Param('id') id: string) {
    return this.organizers.get(request.actor, uuidParam(id));
  }
}
