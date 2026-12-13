import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { TokenVerifier } from '@eventflow/service-runtime';
import { requireAdmin } from '../access';
import { CommissionRates } from './rates';

/** Commissione della piattaforma, per l'amministratore (UC-ADM-03). */
@Controller('api/v1/admin/commission')
export class CommissionController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(CommissionRates) private readonly rates: CommissionRates,
  ) {}

  @Get()
  @Header('cache-control', 'no-store')
  async view(@Headers('authorization') auth: string | undefined) {
    requireAdmin(await this.verifier.user(auth));
    return this.rates.view();
  }

  @Post()
  @HttpCode(200)
  async change(@Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    const admin = await this.verifier.user(auth);
    requireAdmin(admin);
    return this.rates.change(admin, body);
  }
}
