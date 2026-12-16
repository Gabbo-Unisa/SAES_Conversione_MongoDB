import { Controller, Get, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import { AuthService } from './auth/auth.service';
import { requireProxySession } from './auth/proxy-session';
import { upstreamUrl } from './upstream-url';
import { guardedFetch } from './guarded-fetch';

const REVIEWS_API_RATE = { scope: 'reviews', limit: 60 };
const REVIEWS_PROXY_TIMEOUT_MS = 5_000;

/**
 * Recensioni di un evento (UC-CAT-02, servizio Review). La lettura di media e recensioni è
 * pubblica, come il catalogo (UC-CAT-01, passo 6c); il modulo e lo stato del cliente richiedono la
 * sessione.
 */
@Controller('api/v1/events/:id/reviews')
export class ReviewsController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Get()
  async list(@Param('id') id: string, @Req() request: Request, @Res() response: Response) {
    parseInput(z.uuid(), id);
    return this.forward(request, response);
  }

  @Get('mine')
  async mine(@Param('id') id: string, @Req() request: Request, @Res() response: Response) {
    parseInput(z.uuid(), id);
    return this.forward(
      request,
      response,
      await requireProxySession(this.auth, request, REVIEWS_API_RATE),
    );
  }

  @Post()
  async create(@Param('id') id: string, @Req() request: Request, @Res() response: Response) {
    parseInput(z.uuid(), id);
    return this.forward(
      request,
      response,
      await requireProxySession(this.auth, request, REVIEWS_API_RATE),
    );
  }

  private async forward(request: Request, response: Response, session?: { accessToken: string }) {
    let upstream: globalThis.Response;
    try {
      upstream = await guardedFetch(
        upstreamUrl(this.auth.config.REVIEWS_URL, request.path, request.originalUrl),
        {
          method: request.method,
          headers: {
            ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
            'content-type': 'application/json',
            'x-request-id': response.locals.requestId,
            traceparent: response.locals.traceparent,
          },
          ...(request.method === 'GET' || request.body === undefined
            ? {}
            : { body: JSON.stringify(request.body) }),
          signal: AbortSignal.timeout(REVIEWS_PROXY_TIMEOUT_MS),
          redirect: 'error',
        },
      );
    } catch {
      throw this.unavailable();
    }
    if (upstream.status >= 500) {
      await upstream.body?.cancel();
      throw this.unavailable();
    }
    response.setHeader('cache-control', 'no-store');
    response.status(upstream.status).json(await upstream.json());
  }

  private unavailable() {
    return new ApiError(
      503,
      'REVIEWS_UNAVAILABLE',
      'Le recensioni non sono disponibili al momento. Riprova più tardi.',
    );
  }
}
