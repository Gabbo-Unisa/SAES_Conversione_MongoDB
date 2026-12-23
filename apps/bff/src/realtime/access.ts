import { ApiError } from '@eventflow/service-runtime';
import type { Request } from 'express';
import type { RealtimeHint } from '@eventflow/event-contracts';
import { AuthService } from '../auth/auth.service';
import { guardedFetch } from '../guarded-fetch';

export class UpdatesAccess {
  constructor(private readonly auth: AuthService) {}
  async open(request: Request, target: RealtimeHint) {
    if (
      (request.header('origin') &&
        !this.auth.config.PUBLIC_ORIGINS.includes(request.header('origin')!)) ||
      (request.header('sec-fetch-site') &&
        !['same-origin', 'none'].includes(request.header('sec-fetch-site')!))
    )
      throw new ApiError(403, 'FORBIDDEN', 'Connessione non disponibile.');
    if (target.scope === 'sale') {
      const { EVENTS_URL, RESERVATIONS_URL } = this.auth.config;
      await this.probe(EVENTS_URL, `/api/v1/events/${target.id}`);
      await this.probe(RESERVATIONS_URL, `/api/v1/sales/${target.id}`);
      return {
        // L'indirizzo vero del visitatore lo scrive il gateway: quello del collegamento è sempre il
        // gateway stesso, e il limite varrebbe per tutti i visitatori insieme.
        principal: `ip:${request.header('x-real-ip') ?? request.socket.remoteAddress ?? 'unknown'}`,
        check: async () => {},
      };
    }
    const first = await this.auth.requireSession(request);
    const path =
      target.scope === 'order'
        ? `/api/v1/orders/${target.id}`
        : `/internal/organizations/${target.organizationId}/events/${target.id}/order-updates-access`;
    const { ORDERS_URL } = this.auth.config;
    await this.probe(ORDERS_URL, path, first.session.accessToken);
    return {
      principal: `user:${first.session.user.sub}`,
      check: async () => {
        // Il controllo periodico della connessione aperta non è un'azione dell'utente.
        const current = await this.auth.requireSession(request, { activity: false });
        if (current.id !== first.id || current.session.user.sub !== first.session.user.sub)
          throw new ApiError(401, 'UNAUTHENTICATED', 'Accedi al tuo account.');
        if (target.scope === 'organizer-orders')
          await this.probe(ORDERS_URL, path, current.session.accessToken);
      },
    };
  }
  private async probe(base: string, path: string, token?: string) {
    let response: globalThis.Response;
    try {
      response = await guardedFetch(new URL(path, base), {
        headers: token ? { authorization: `Bearer ${token}` } : {},
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      throw new ApiError(
        503,
        'UPDATES_UNAVAILABLE',
        'L’aggiornamento automatico non è disponibile al momento.',
      );
    }
    await response.body?.cancel();
    if (response.status === 200) return;
    const status = [401, 403, 404].includes(response.status) ? response.status : 503;
    throw new ApiError(
      status,
      status === 503 ? 'UPDATES_UNAVAILABLE' : 'NOT_FOUND',
      'Connessione non disponibile.',
    );
  }
}
