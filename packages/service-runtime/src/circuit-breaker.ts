import { Logger } from '@nestjs/common';
import { ApiError } from './http';

/** Closed: le chiamate passano. Open: si rifiutano subito. Half-Open: ne passa una di prova. */
export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

/** Il circuito è aperto: la chiamata non è stata nemmeno tentata. */
export class CircuitOpenError extends Error {
  constructor(readonly circuit: string) {
    super(`Il servizio «${circuit}» non risponde: chiamata rifiutata senza attendere.`);
    this.name = 'CircuitOpenError';
  }
}

export type CircuitBreakerOptions = {
  /** Quanti fallimenti di fila aprono il circuito. */
  failureThreshold?: number;
  /** Quanto resta aperto prima di lasciar passare una chiamata di prova. */
  resetTimeoutMs?: number;
  /** Chiamata a ogni cambio di stato (log, metriche). */
  onChange?: (state: CircuitState, circuit: string) => void;
  /** Per i test. */
  now?: () => number;
};

type Outcome<T> = {
  /** Un errore è un guasto del servizio? Di norma sì, tranne i rifiuti 4xx (risposte valide). */
  isFailure?: (error: unknown) => boolean;
  /** Una risposta arrivata è un guasto del servizio? (es. un 5xx) */
  isFailedResult?: (value: T) => boolean;
};

const logger = new Logger('CircuitBreaker');
/** Di norma i cambi di stato finiscono nel log del servizio. */
const logCircuitChange = (state: CircuitState, circuit: string) =>
  logger.warn(`Circuito «${circuit}»: ${state}`);

/** Un rifiuto 4xx è il servizio che risponde bene: non conta come guasto. */
const serviceFailure = (error: unknown) => !(error instanceof ApiError && error.getStatus() < 500);

/**
 * Circuit Breaker delle chiamate sincrone tra servizi (appunti di Availability).
 *
 * - Closed: le chiamate passano; i fallimenti di fila si contano.
 * - Open: raggiunta la soglia, le chiamate falliscono subito con `CircuitOpenError`, senza
 *   aspettare il timeout. Chi chiama risponde con un 503 chiaro invece di accumulare richieste.
 * - Half-Open: passato il tempo di attesa passa UNA sola chiamata di prova. Se riesce il circuito
 *   si chiude; se fallisce si riapre per un altro periodo.
 *
 * Lo stato è di ogni copia del servizio: non serve un archivio condiviso e un guasto di un
 * servizio si rileva comunque da ogni copia in pochi tentativi.
 */
export class CircuitBreaker {
  private current: CircuitState = 'CLOSED';
  private failures = 0;
  private openedAt = 0;
  private probing = false;
  private readonly threshold: number;
  private readonly resetTimeoutMs: number;
  private readonly now: () => number;
  private readonly onChange: (state: CircuitState, circuit: string) => void;

  constructor(
    readonly name: string,
    private readonly options: CircuitBreakerOptions = {},
  ) {
    this.threshold = options.failureThreshold ?? 5;
    this.onChange = options.onChange ?? logCircuitChange;
    this.resetTimeoutMs = options.resetTimeoutMs ?? 10_000;
    this.now = options.now ?? Date.now;
  }

  get state(): CircuitState {
    return this.current;
  }

  async run<T>(action: () => Promise<T>, outcome: Outcome<T> = {}): Promise<T> {
    this.admit();
    let value: T;
    try {
      value = await action();
    } catch (error) {
      if ((outcome.isFailure ?? serviceFailure)(error)) this.fail();
      else this.succeed();
      throw error;
    }
    if (outcome.isFailedResult?.(value)) this.fail();
    else this.succeed();
    return value;
  }

  /**
   * `fetch` attraverso il circuito. Una risposta 5xx conta come guasto del servizio, tranne il 503:
   * un servizio che risponde 503 è vivo e dice che è un’altra cosa a non funzionare (per esempio
   * Order quando Reservation è fermo), oppure che si sta proteggendo dal troppo carico.
   */
  fetch(input: string | URL, init?: RequestInit) {
    return this.run(() => fetch(input, init), {
      isFailedResult: (response) => response.status >= 500 && response.status !== 503,
    });
  }

  private admit() {
    if (this.current === 'CLOSED') return;
    if (this.current === 'OPEN' && this.now() - this.openedAt >= this.resetTimeoutMs) {
      this.move('HALF_OPEN');
      this.probing = true;
      return;
    }
    if (this.current === 'HALF_OPEN' && !this.probing) {
      this.probing = true;
      return;
    }
    throw new CircuitOpenError(this.name);
  }

  private fail() {
    this.probing = false;
    this.failures++;
    if (this.current === 'HALF_OPEN' || this.failures >= this.threshold) {
      this.openedAt = this.now();
      this.move('OPEN');
    }
  }

  private succeed() {
    this.probing = false;
    this.failures = 0;
    if (this.current !== 'CLOSED') this.move('CLOSED');
  }

  private move(state: CircuitState) {
    if (this.current === state) return;
    this.current = state;
    this.onChange(state, this.name);
  }
}
