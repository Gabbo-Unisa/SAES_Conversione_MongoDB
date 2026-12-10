import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { parseInput } from '@eventflow/service-runtime';
import { AdminGuard } from '../access';
import { emailAddress, organizerName, personName } from '../inputs';
import { OrganizersService } from './organizers.service';

const organizerInput = z.strictObject({
  name: organizerName,
  contactEmail: emailAddress,
  manager: z.strictObject({ givenName: personName, familyName: personName, email: emailAddress }),
});
const organizerUpdate = organizerInput.pick({ name: true, contactEmail: true });
const organizerId = (value: string) => parseInput(z.uuid('Organizzatore non valido.'), value);

/** UC-ADM-01: registrazione e consultazione degli organizzatori, solo per l'amministratore. */
@Controller('api/v1/admin/organizers')
@UseGuards(AdminGuard)
export class OrganizersController {
  constructor(@Inject(OrganizersService) private readonly organizers: OrganizersService) {}
  @Get() list(@Query('q') query: unknown) {
    const text = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    return this.organizers.list(text || undefined);
  }
  @Post() register(@Body() body: unknown) {
    return this.organizers.register(parseInput(organizerInput, body));
  }
  @Get(':organizerId') get(@Param('organizerId') id: string) {
    return this.organizers.get(organizerId(id));
  }
  @Patch(':organizerId') update(@Param('organizerId') id: string, @Body() body: unknown) {
    return this.organizers.update(organizerId(id), parseInput(organizerUpdate, body));
  }
}
