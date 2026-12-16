import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError } from '@eventflow/service-runtime';
import { AuthService } from './auth/auth.service';
import { requireProxySession } from './auth/proxy-session';
import { isIdentityRoute } from './identity.routes';
import { upstreamUrl } from './upstream-url';
import { guardedFetch } from './guarded-fetch';

const IDENTITY_API_RATE = { scope: 'identity', limit: 60 };
// La creazione di un account cifra la password: qualche secondo di margine.
const IDENTITY_PROXY_TIMEOUT_MS = 8_000;

const unavailable = () =>
  new ApiError(
    503,
    'IDENTITY_UNAVAILABLE',
    'Gli account non sono disponibili al momento. Riprova.',
  );

/**
 * Organizzatori (amministratore) e staff (gestore): il BFF controlla sessione, CSRF e limiti, poi
 * gira la richiesta a Identity con il token dell'utente. I permessi li controlla Identity.
 */
@Controller('api/v1')
export class IdentityController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @All(['admin/organizers', 'admin/organizers/{*path}', 'staff', 'staff/{*path}'])
  async forward(@Req() request: Request, @Res() response: Response) {
    if (!isIdentityRoute(request.method, request.path))
      throw new ApiError(404, 'NOT_FOUND', 'Percorso non trovato.');
    const session = await requireProxySession(this.auth, request, IDENTITY_API_RATE);
    let upstream: globalThis.Response;
    try {
      upstream = await guardedFetch(
        upstreamUrl(this.auth.config.IDENTITY_URL, request.path, request.originalUrl),
        {
          method: request.method,
          headers: {
            authorization: `Bearer ${session.accessToken}`,
            'content-type': 'application/json',
            'x-request-id': response.locals.requestId,
            traceparent: response.locals.traceparent,
          },
          ...(request.method === 'GET' || request.body === undefined
            ? {}
            : { body: JSON.stringify(request.body) }),
          signal: AbortSignal.timeout(IDENTITY_PROXY_TIMEOUT_MS),
          redirect: 'error',
        },
      );
    } catch {
      throw unavailable();
    }
    if (upstream.status >= 500) throw unavailable();
    response.setHeader('cache-control', 'no-store');
    response.status(upstream.status).json(await upstream.json());
  }
}
