import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError } from '@eventflow/service-runtime';
import { AuthService } from './auth/auth.service';
import { requireProxySession } from './auth/proxy-session';
import { isEventRoute, isEventStaffRoute, isOrganizerOrderRoute } from './events.routes';
import { upstreamUrl } from './upstream-url';

const EVENTS_API_RATE = { scope: 'api', limit: 120 };
const EVENTS_PROXY_TIMEOUT_MS = 5_000;
const UNAVAILABLE = {
  EVENTS: 'Gli eventi non sono disponibili al momento. Riprova più tardi.',
  ORDERS: 'Gli ordini non sono disponibili al momento. Riprova più tardi.',
  TICKETS: 'Lo staff degli eventi non è disponibile al momento. Riprova più tardi.',
};

/**
 * Area di gestori e amministratore: eventi, categorie di evento e ricerca (Event), staff degli
 * eventi (Ticket), ordini dell'organizzatore (Order). Passano solo le rotte di events.routes.ts.
 */
@Controller('api/v1')
export class EventsController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @All([
    'organizations',
    'organizations/{*path}',
    'event-categories',
    'admin/categories',
    'admin/categories/{*path}',
    'admin/events',
    'admin/events/{*path}',
    'admin/published-events',
  ])
  async forward(@Req() request: Request, @Res() response: Response) {
    const organizerOrder = isOrganizerOrderRoute(request.method, request.path);
    const eventStaff = isEventStaffRoute(request.method, request.path);
    if (!organizerOrder && !eventStaff && !isEventRoute(request.method, request.path))
      throw new ApiError(404, 'NOT_FOUND', 'Percorso non trovato.');
    const service = organizerOrder ? 'ORDERS' : eventStaff ? 'TICKETS' : 'EVENTS';
    const unavailable = () => new ApiError(503, `${service}_UNAVAILABLE`, UNAVAILABLE[service]);
    const session = await requireProxySession(this.auth, request, EVENTS_API_RATE);
    let upstream: globalThis.Response;
    const idempotencyKey = request.header('idempotency-key');
    try {
      const base = this.auth.config[`${service}_URL`];
      upstream = await fetch(upstreamUrl(base, request.path, request.originalUrl), {
        method: request.method,
        headers: {
          authorization: `Bearer ${session.accessToken}`,
          'content-type': 'application/json',
          ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
          'x-request-id': response.locals.requestId,
          traceparent: response.locals.traceparent,
        },
        ...(request.method === 'GET' || request.body === undefined
          ? {}
          : { body: JSON.stringify(request.body) }),
        signal: AbortSignal.timeout(EVENTS_PROXY_TIMEOUT_MS),
        redirect: 'error',
      });
    } catch {
      throw unavailable();
    }
    if (upstream.status >= 500) throw unavailable();
    response.setHeader('cache-control', 'no-store');
    response.status(upstream.status).json(await upstream.json());
  }
}
