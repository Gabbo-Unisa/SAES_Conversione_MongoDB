import createClient from 'openapi-fetch';
import { z } from 'zod';
import { IDLE_HEADER, idleMilliseconds } from './idle.js';
import type { paths, components } from './schema';

export type Schemas = components['schemas'];
export type { paths } from './schema';
export { LIVE_QUERY_RECHECK_INTERVAL_MS, liveQueryPollInterval, watchUpdates } from './updates.js';
export { createIdleTracker, IDLE_HEADER } from './idle.js';
export { newId } from './ids.js';

export const AUTH_SESSION_POLL_INTERVAL_MS = 60_000;

export const sessionSchema = z.union([
  z.strictObject({ user: z.null() }),
  z.strictObject({
    user: z.strictObject({
      sub: z.string(),
      email: z.email(),
      emailVerified: z.boolean(),
      name: z.string(),
      profileComplete: z.boolean().exactOptional(),
      roles: z.array(z.string()).exactOptional(),
      passwordChangeRequired: z.boolean().exactOptional(),
      staffCode: z.string().exactOptional(),
    }),
    csrfToken: z.string().min(1),
  }),
]) satisfies z.ZodType<Schemas['Session']>;

export function createApiClient(baseUrl = '') {
  let csrfToken = '';
  const client = createClient<paths>({ baseUrl, credentials: 'same-origin' });
  client.use({
    onRequest({ request }) {
      if (!['GET', 'HEAD'].includes(request.method)) request.headers.set('x-csrf-token', csrfToken);
      // Il server conta come attività solo le richieste fatte subito dopo un gesto dell'utente.
      const idle = idleMilliseconds();
      if (idle !== null) request.headers.set(IDLE_HEADER, String(idle));
      return request;
    },
  });
  return {
    client,
    async getSession() {
      return sessionSchema.parse(unwrap(await client.GET('/api/v1/auth/session')));
    },
    setCsrfToken(value: string) {
      csrfToken = value;
    },
  };
}

export class ApiRequestError extends Error {
  constructor(readonly problem: Schemas['ApiError']) {
    super(problem.message);
  }
}
export function unwrap<T>(result: { data?: T; error?: Schemas['ApiError'] }): T {
  if (result.error) throw new ApiRequestError(result.error);
  if (result.data === undefined) throw new Error('Il server ha restituito una risposta vuota.');
  return result.data;
}
