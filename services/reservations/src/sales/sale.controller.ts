import { Controller, Get, Inject, Param } from '@nestjs/common';
import { uuidParam } from '../access';
import { SaleReader } from './sale-reader';

/** Posti e prezzi di un evento in vendita: si consultano senza accedere. */
@Controller('api/v1/sales')
export class SaleController {
  constructor(@Inject(SaleReader) private readonly sales: SaleReader) {}
  @Get(':id') get(@Param('id') id: string) {
    return this.sales.read(uuidParam(id));
  }
}
