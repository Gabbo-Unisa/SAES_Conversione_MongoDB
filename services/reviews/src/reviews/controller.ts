import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { TokenVerifier } from '@eventflow/service-runtime';
import { uuidParam } from './access';
import { ReviewsService } from './service';

/** Recensioni di un evento (UC-CAT-02). La lettura è pubblica: media e recensioni sono nel catalogo. */
@Controller('api/v1/events/:id/reviews')
export class ReviewsController {
  constructor(
    @Inject(TokenVerifier) private readonly verifier: TokenVerifier,
    @Inject(ReviewsService) private readonly reviews: ReviewsService,
  ) {}

  @Get()
  @Header('cache-control', 'no-store')
  list(@Param('id') id: string) {
    return this.reviews.list(uuidParam(id));
  }

  @Get('mine')
  @Header('cache-control', 'no-store')
  async mine(@Headers('authorization') auth: string | undefined, @Param('id') id: string) {
    return this.reviews.mine(await this.verifier.user(auth), uuidParam(id));
  }

  @Post()
  @HttpCode(201)
  @Header('cache-control', 'no-store')
  async create(
    @Headers('authorization') auth: string | undefined,
    @Param('id') id: string,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.reviews.create(await this.verifier.user(auth), uuidParam(id), body);
    // Già recensito, anche per una richiesta arrivata nello stesso istante: si mostra quella
    // pubblicata e non se ne salva un'altra (UC-CAT-02, eccezioni 2b e 5b).
    if (!result.created) response.status(200);
    return result;
  }
}
