import { Controller, Get, Header, Headers, Inject, Param, Query } from '@nestjs/common';
import { TokenVerifier } from '@eventflow/service-runtime';
import { requireAdmin, uuidParam } from '../access';
import { PlatformReports } from './reports';

/** Cruscotti dell'amministratore (UC-REP-03, UC-REP-04, UC-ADM-04 flusso 6a). */
@Controller('api/v1/admin/reports')
export class PlatformReportsController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(PlatformReports) private readonly reports: PlatformReports,
  ) {}

  private async admin(auth: string | undefined) {
    requireAdmin(await this.verifier.user(auth));
  }

  @Get('platform')
  @Header('cache-control', 'no-store')
  async platform(@Headers('authorization') auth: string | undefined, @Query() query: unknown) {
    await this.admin(auth);
    return this.reports.platform(query);
  }

  @Get('sales')
  @Header('cache-control', 'no-store')
  async sales(@Headers('authorization') auth: string | undefined, @Query() query: unknown) {
    await this.admin(auth);
    return this.reports.sales(query);
  }

  @Get('events/:id')
  @Header('cache-control', 'no-store')
  async event(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    await this.admin(auth);
    return this.reports.event(uuidParam(id));
  }
}
