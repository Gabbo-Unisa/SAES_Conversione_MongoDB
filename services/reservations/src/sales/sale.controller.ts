import { Controller, Get, Header, Headers, Inject, Param } from '@nestjs/common';
import { TokenVerifier } from '@eventflow/service-runtime';
import { requireManager, uuidParam } from '../access';
import { SaleReader } from './sale-reader';

/** Posti e prezzi di un evento in vendita: si consultano senza accedere. */
@Controller('api/v1/sales')
export class SaleController {
  constructor(@Inject(SaleReader) private readonly sales: SaleReader) {}
  @Get(':id') get(@Param('id') id: string) {
    return this.sales.read(uuidParam(id));
  }
}

/** I biglietti venduti e riservati di ogni categoria, per il gestore dell'evento (UC-EVT-03). */
@Controller('api/v1/organizations/:organizerId/events/:eventId/ticket-categories')
export class SaleCountsController {
  constructor(
    @Inject(TokenVerifier) private readonly tokens: TokenVerifier,
    @Inject(SaleReader) private readonly sales: SaleReader,
  ) {}
  @Get()
  @Header('cache-control', 'no-store')
  async get(
    @Headers('authorization') authorization: string | undefined,
    @Param('organizerId') organizer: string,
    @Param('eventId') event: string,
  ) {
    const user = await this.tokens.user(authorization);
    const organizerId = uuidParam(organizer);
    requireManager(user, organizerId);
    return this.sales.counts(organizerId, uuidParam(event));
  }
}
