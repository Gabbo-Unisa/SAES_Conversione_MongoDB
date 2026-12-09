import { createHash } from 'node:crypto';
import { createClient } from 'redis';
import { ApiError } from '@eventflow/service-runtime';
import type { AuthConfig } from './config';

const RATE_LIMIT_WINDOW_SECONDS = 60;

/**
 * Redis del BFF: limiti di richieste e canali degli aggiornamenti in tempo reale.
 * Le sessioni non sono più qui: le tiene Identity (Better Auth) su MongoDB. Redis sparisce al
 * passo 3 della migrazione.
 */
export class SessionStore {
  readonly client;
  constructor(private readonly config: AuthConfig) {
    this.client = createClient({
      url: config.REDIS_URL,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 2000,
        reconnectStrategy: (retries) => Math.min(100 * (retries + 1), 2000),
      },
    });
    this.client.on('error', () => {
      /* Redis errors are converted into safe 503 responses at the boundary. */
    });
  }
  async onModuleInit() {
    await this.client.connect();
  }
  async onModuleDestroy() {
    if (this.client.isOpen) this.client.destroy();
  }
  key(kind: string, id: string) {
    return `${this.config.SESSION_PREFIX}${kind}:${createHash('sha256').update(id).digest('hex')}`;
  }
  async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (!this.client.isReady)
      throw new ApiError(503, 'SESSION_UNAVAILABLE', 'Sessione non disponibile al momento.');
    try {
      return await operation();
    } catch {
      throw new ApiError(503, 'SESSION_UNAVAILABLE', 'Sessione non disponibile al momento.');
    }
  }
  async rateLimit(identity: string, limit: number) {
    const count = await this.execute(() =>
      this.client.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        { keys: [this.key('rate', identity)], arguments: [String(RATE_LIMIT_WINDOW_SECONDS)] },
      ),
    );
    if (Number(count) > limit)
      throw new ApiError(429, 'RATE_LIMITED', 'Troppe richieste. Riprova tra un minuto.');
  }
}
