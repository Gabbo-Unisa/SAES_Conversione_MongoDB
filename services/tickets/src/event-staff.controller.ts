import { Controller, Delete, Get, Headers, Inject, Param, Put } from '@nestjs/common';
import { TokenVerifier } from '@eventflow/service-runtime';
import { accountParam, requireManager, uuidParam } from './access';
import { StaffAssignments } from './assignments';

/** UC-STF-02: lo staff di un evento, visto e gestito dal gestore dell'organizzatore. */
@Controller('api/v1/organizations/:organizerId/events/:eventId/staff')
export class EventStaffController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(StaffAssignments) private readonly assignments: StaffAssignments,
  ) {}

  private async manager(authorization: string | undefined, organizerId: string) {
    const identity = await this.verifier.user(authorization);
    const organizer = uuidParam(organizerId);
    requireManager(identity, organizer);
    return { organizer, subject: identity.subject };
  }

  @Get()
  async view(
    @Headers('authorization') authorization: string | undefined,
    @Param('organizerId') organizerId: string,
    @Param('eventId') eventId: string,
  ) {
    const { organizer } = await this.manager(authorization, organizerId);
    return this.assignments.view(organizer, uuidParam(eventId));
  }

  @Put(':userId')
  async assign(
    @Headers('authorization') authorization: string | undefined,
    @Param('organizerId') organizerId: string,
    @Param('eventId') eventId: string,
    @Param('userId') userId: string,
  ) {
    const { organizer, subject } = await this.manager(authorization, organizerId);
    return this.assignments.assign(organizer, uuidParam(eventId), accountParam(userId), subject);
  }

  @Delete(':userId')
  async unassign(
    @Headers('authorization') authorization: string | undefined,
    @Param('organizerId') organizerId: string,
    @Param('eventId') eventId: string,
    @Param('userId') userId: string,
  ) {
    const { organizer } = await this.manager(authorization, organizerId);
    return this.assignments.unassign(organizer, uuidParam(eventId), accountParam(userId));
  }
}
