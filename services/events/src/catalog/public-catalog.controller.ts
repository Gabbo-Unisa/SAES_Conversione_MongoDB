import { Controller, Get, Inject, Param, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { uuidParam } from '../access';
import { PublicCatalog } from './public-catalog';

const CACHE = 'public, max-age=15, s-maxage=30';

/** Il catalogo è pubblico: si consulta senza accedere (UC-CAT-01). */
@Controller('api/v1/events')
export class PublicCatalogController {
  constructor(@Inject(PublicCatalog) private readonly catalog: PublicCatalog) {}
  @Get() async list(@Query() query: unknown, @Res({ passthrough: true }) response: Response) {
    const result = await this.catalog.search(query);
    response.setHeader('cache-control', CACHE);
    return result;
  }
  @Get(':id') async get(@Param('id') id: string, @Res({ passthrough: true }) response: Response) {
    const result = await this.catalog.get(uuidParam(id));
    response.setHeader('cache-control', CACHE);
    return result;
  }
}
