import { Controller, Get, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError } from '@eventflow/service-runtime';
import { AuthService } from './auth/auth.service';
import { requireProxySession } from './auth/proxy-session';
import { guardedFetch } from './guarded-fetch';

const CHECK_IN_RATE = { scope: 'check-in', limit: 120 };
const CHECK_IN_TIMEOUT_MS = 12_000;
const uuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * L'area dello staff, servita da Ticket: eventi assegnati (UC-ACS-01), verifica di un biglietto
 * (UC-ACS-02) e registrazione di un ingresso (UC-ACS-03).
 */
@Controller('api/v1/check-in')
export class CheckInProxy {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Get('events')
  events(@Req() request: Request, @Res() response: Response) {
    return this.forward(request, response, '/api/v1/check-in/events');
  }

  @Get('events/:eventId')
  event(@Req() request: Request, @Res() response: Response, @Param('eventId') eventId: string) {
    if (!uuid.test(eventId)) throw new ApiError(404, 'NOT_FOUND', 'Evento non trovato.');
    return this.forward(request, response, `/api/v1/check-in/events/${eventId}`);
  }

  @Post('verify')
  verify(@Req() request: Request, @Res() response: Response) {
    return this.forward(request, response, '/api/v1/check-in/verify');
  }

  @Post()
  register(@Req() request: Request, @Res() response: Response) {
    return this.forward(request, response, '/api/v1/check-in');
  }

  private async forward(request: Request, response: Response, path: string) {
    const session = await requireProxySession(this.auth, request, CHECK_IN_RATE);
    let status: number;
    let body: unknown;
    try {
      const result = await guardedFetch(new URL(path, this.auth.config.TICKETS_URL), {
        method: request.method,
        redirect: 'error',
        signal: AbortSignal.timeout(CHECK_IN_TIMEOUT_MS),
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          'content-type': 'application/json',
          'x-request-id': response.locals.requestId,
          traceparent: response.locals.traceparent,
        },
        ...(request.method === 'GET' ? {} : { body: JSON.stringify(request.body ?? {}) }),
      });
      status = result.status;
      body = await result.json();
      if (status >= 500) throw new Error('Ticket non disponibile');
    } catch {
      // Una registrazione senza risposta si ripete con lo stesso requestId: Ticket non la
      // registra due volte e restituisce l'esito originale («recuperato»).
      throw new ApiError(
        503,
        'CHECK_IN_UNAVAILABLE',
        'Nessuna risposta dal servizio degli ingressi. Ripeti la richiesta.',
      );
    }
    response.setHeader('cache-control', 'no-store');
    response.status(status).json(body);
  }
}
