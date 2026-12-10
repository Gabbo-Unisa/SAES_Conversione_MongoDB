import { Controller, Get, Inject, Param, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import { UserGuard, type UserRequest } from '../user.guard';
import { OrganizationService } from './organization.service';

export const resourceId = (value: string) => parseInput(z.uuid(), value);

@Controller('api/v1/organizations')
@UseGuards(UserGuard)
export class OrganizationController {
  constructor(@Inject(OrganizationService) private readonly organizations: OrganizationService) {}
  @Get() list(@Req() request: UserRequest) {
    return this.organizations.list(request.actor);
  }
  @Get(':id') get(@Req() request: UserRequest, @Param('id') id: string) {
    return this.organizations.get(request.actor, resourceId(id));
  }
  @Get(':id/audit') audit(@Req() request: UserRequest, @Param('id') id: string) {
    return this.organizations.audit(request.actor, resourceId(id));
  }
}

/** Dati del catalogo per la console dell'amministratore della piattaforma. */
@Controller('api/v1/admin')
@UseGuards(UserGuard)
export class AdminCatalogController {
  constructor(@Inject(OrganizationService) private readonly organizations: OrganizationService) {}
  @Get('published-events') publishedEvents(@Req() request: UserRequest) {
    if (!request.actor.roles.includes('admin'))
      throw new ApiError(403, 'FORBIDDEN', 'Serve un account amministratore.');
    return this.organizations.publishedEvents();
  }
}
