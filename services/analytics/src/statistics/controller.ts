import { Controller, Get, Header, Headers, Inject, Param, Query } from '@nestjs/common';
import { TokenVerifier } from '@eventflow/service-runtime';
import { uuidParam } from '../access';
import { StatisticsReport } from './report';

/** Cruscotto delle vendite dell'organizzatore (UC-REP-02). */
@Controller('api/v1/organizations/:id/statistics')
export class StatisticsController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(StatisticsReport) private readonly report: StatisticsReport,
  ) {}

  @Get()
  @Header('cache-control', 'no-store')
  async get(
    @Headers('authorization') auth: string | undefined,
    @Param('id') id: string,
    @Query() query: unknown,
  ) {
    const actor = await this.verifier.user(auth);
    return this.report.get(actor, uuidParam(id), query);
  }
}
