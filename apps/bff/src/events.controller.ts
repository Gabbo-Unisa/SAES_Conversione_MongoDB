import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError } from '@eventflow/service-runtime';
import { AuthService } from './auth/auth.service';
import { requireProxySession } from './auth/proxy-session';
import { isEventRoute, isEventStaffRoute, isOrganizerOrderRoute } from './events.routes';
import { upstreamUrl } from './upstream-url';

const EVENTS_API_RATE = { scope: 'api', limit: 120 };
const EVENTS_PROXY_TIMEOUT_MS = 5_000;

/**
 * Area di gestori e amministratore: eventi, categorie di evento e ricerca (Event), staff degli
 * eventi (Ticket), ordini dell'organizzatore (Booking). Passano solo le rotte di events.routes.ts.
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
    const service = organizerOrder
      ? this.auth.config.BOOKING_URL
      : eventStaff
        ? this.auth.config.TICKETS_URL
        : this.auth.config.EVENTS_URL;
    const session = await requireProxySession(this.auth, request, EVENTS_API_RATE);
    let upstream: globalThis.Response;
    const idempotencyKey = request.header('idempotency-key');
    try {
      upstream = await fetch(upstreamUrl(service, request.path, request.originalUrl), {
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
      throw new ApiError(
        503,
        'EVENTS_UNAVAILABLE',
        'Gli eventi non sono disponibili al momento. Riprova più tardi.',
      );
    }
    if (upstream.status >= 500)
      throw new ApiError(
        503,
        'EVENTS_UNAVAILABLE',
        'Gli eventi non sono disponibili al momento. Riprova più tardi.',
      );
    response.setHeader('cache-control', 'no-store');
    response.status(upstream.status).json(await upstream.json());
  }
}
