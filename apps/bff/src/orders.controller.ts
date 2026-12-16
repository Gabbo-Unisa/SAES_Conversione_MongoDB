import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError, parseInput } from '@eventflow/service-runtime';
import { z } from 'zod';
import { AuthService } from './auth/auth.service';
import { requireProxySession } from './auth/proxy-session';
import { orderRoute, type OrderUpstream } from './orders.routes';
import { upstreamUrl } from './upstream-url';
import { guardedFetch } from './guarded-fetch';

const ORDERS_API_RATE = { scope: 'orders', limit: 120 };
const ORDER_PROXY_TIMEOUT_MS = 12_000;
const ORDER_PUBLICATION_CHECK_TIMEOUT_MS = 5_000;

/** Il percorso d'acquisto del cliente. Passano solo le rotte di orders.routes.ts. */
@Controller('api/v1')
export class OrdersController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @All([
    'reservations',
    'reservations/{*path}',
    'orders',
    'orders/{*path}',
    'payment-methods',
    'tickets',
  ])
  async forward(@Req() request: Request, @Res() response: Response) {
    const path = request.path;
    const route = orderRoute(request.method, path);
    if (!route) throw new ApiError(404, 'NOT_FOUND', 'Percorso non trovato.');
    const session = await requireProxySession(this.auth, request, ORDERS_API_RATE);
    if (route.reserve) {
      const { eventId } = parseInput(z.object({ eventId: z.uuid() }), request.body);
      await this.requirePublished(eventId, response);
    }
    let upstream: globalThis.Response;
    let body: unknown;
    const { service } = route;
    try {
      const url = upstreamUrl(this.auth.config[`${service}_URL`], path, request.originalUrl);
      const key = request.header('idempotency-key');
      upstream = await guardedFetch(url, {
        method: request.method,
        redirect: 'error',
        signal: AbortSignal.timeout(ORDER_PROXY_TIMEOUT_MS),
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          'content-type': 'application/json',
          'x-request-id': response.locals.requestId,
          traceparent: response.locals.traceparent,
          ...(key ? { 'idempotency-key': key } : {}),
        },
        ...(request.method === 'GET' || request.body === undefined
          ? {}
          : { body: JSON.stringify(request.body) }),
      });
      if (upstream.status >= 500) {
        await upstream.body?.cancel();
        throw new Error('Order upstream unavailable');
      }
      if (route.png && upstream.ok) {
        await this.forwardQr(upstream, response);
        return;
      }
      body = await upstream.json();
    } catch {
      throw this.unavailable(service);
    }
    response.setHeader('cache-control', 'no-store');
    response.status(upstream.status).json(body);
  }
  private async forwardQr(upstream: globalThis.Response, response: Response) {
    if (upstream.status !== 200 || upstream.headers.get('content-type') !== 'image/png') {
      await upstream.body?.cancel();
      throw new Error('Unexpected ticket QR response');
    }
    const png = Buffer.from(await upstream.arrayBuffer());
    response.setHeader('cache-control', 'no-store');
    response.setHeader('content-type', 'image/png');
    response.setHeader('cross-origin-resource-policy', 'same-origin');
    response.status(200).end(png);
  }
  private unavailable(service: OrderUpstream) {
    const messages = {
      RESERVATIONS: 'Le prenotazioni non sono disponibili al momento. Ripeti la stessa richiesta.',
      ORDERS: 'Gli ordini non sono disponibili al momento. Ripeti la stessa richiesta.',
      PAYMENTS: 'Verifico lo stato del pagamento. Non pagare di nuovo.',
      TICKETS: 'I biglietti non sono disponibili al momento. Riprova.',
    };
    return new ApiError(503, `${service}_UNAVAILABLE`, messages[service]);
  }
  private async requirePublished(id: string, response: Response) {
    let status: number;
    try {
      const result = await guardedFetch(
        new URL(`/api/v1/events/${id}`, this.auth.config.EVENTS_URL),
        {
          redirect: 'error',
          signal: AbortSignal.timeout(ORDER_PUBLICATION_CHECK_TIMEOUT_MS),
          headers: {
            'x-request-id': response.locals.requestId,
            traceparent: response.locals.traceparent,
          },
        },
      );
      status = result.status;
      await result.body?.cancel();
    } catch {
      throw new ApiError(
        503,
        'EVENTS_UNAVAILABLE',
        'Impossibile verificare la pubblicazione. Ripeti la stessa richiesta.',
      );
    }
    if (status === 404) throw new ApiError(404, 'NOT_FOUND', 'L’evento non è ancora pubblicato.');
    if (status !== 200)
      throw new ApiError(
        503,
        'EVENTS_UNAVAILABLE',
        'Impossibile verificare la pubblicazione. Ripeti la stessa richiesta.',
      );
  }
}
