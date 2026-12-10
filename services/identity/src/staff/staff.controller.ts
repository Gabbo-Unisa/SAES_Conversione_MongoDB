import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from '@eventflow/service-runtime';
import { ManagerGuard, type ActorRequest } from '../access';
import { accountIdParam, emailAddress, personName } from '../inputs';
import { StaffService } from './staff.service';

const staffInput = z.strictObject({
  givenName: personName,
  familyName: personName,
  email: emailAddress,
});
const staffUpdate = staffInput.pick({ givenName: true, familyName: true });
const userId = (value: string) => parseInput(accountIdParam, value);
/** ManagerGuard ha già controllato che il gestore abbia un organizzatore. */
const organizerOf = (request: ActorRequest) => request.actor.organizerId ?? '';

/** UC-STF-01: gli addetti dell'organizzatore del gestore che chiama. */
@Controller('api/v1/staff')
@UseGuards(ManagerGuard)
export class StaffController {
  constructor(@Inject(StaffService) private readonly staff: StaffService) {}
  @Get() list(@Req() request: ActorRequest) {
    return this.staff.list(organizerOf(request));
  }
  @Post() create(@Req() request: ActorRequest, @Body() body: unknown) {
    return this.staff.create(organizerOf(request), parseInput(staffInput, body));
  }
  @Patch(':userId') rename(
    @Req() request: ActorRequest,
    @Param('userId') id: string,
    @Body() body: unknown,
  ) {
    return this.staff.rename(organizerOf(request), userId(id), parseInput(staffUpdate, body));
  }
  @Post(':userId/deactivate') @HttpCode(200) deactivate(
    @Req() request: ActorRequest,
    @Param('userId') id: string,
  ) {
    return this.staff.deactivate(organizerOf(request), userId(id));
  }
  @Post(':userId/reactivate') @HttpCode(200) reactivate(
    @Req() request: ActorRequest,
    @Param('userId') id: string,
  ) {
    return this.staff.reactivate(organizerOf(request), userId(id));
  }
}
