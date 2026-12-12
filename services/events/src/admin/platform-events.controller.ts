import { Controller, Get, Inject, Param, Query, Req, UseGuards } from '@nestjs/common';
import { requireAdmin, uuidParam } from '../access';
import { UserGuard, type UserRequest } from '../user.guard';
import { PlatformEvents } from './platform-events';

@Controller('api/v1/admin')
@UseGuards(UserGuard)
export class PlatformEventsController {
  constructor(@Inject(PlatformEvents) private readonly events: PlatformEvents) {}
  @Get('published-events') counts(@Req() request: UserRequest) {
    requireAdmin(request.actor);
    return this.events.counts();
  }
  @Get('events') search(@Req() request: UserRequest, @Query() query: unknown) {
    requireAdmin(request.actor);
    return this.events.search(query);
  }
  @Get('events/:eventId') get(@Req() request: UserRequest, @Param('eventId') id: string) {
    requireAdmin(request.actor);
    return this.events.get(uuidParam(id));
  }
}
