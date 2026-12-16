import { CircuitBreaker } from '@eventflow/service-runtime';

const circuits = new Map<string, CircuitBreaker>();

/** Il Circuit Breaker del servizio a cui punta l'indirizzo: uno per servizio, in questa copia. */
export function circuitFor(url: URL) {
  let circuit = circuits.get(url.host);
  if (!circuit) {
    circuit = new CircuitBreaker(url.host);
    circuits.set(url.host, circuit);
  }
  return circuit;
}

/**
 * `fetch` verso un servizio interno, attraverso il suo Circuit Breaker. Se il servizio non
 * risponde più, dopo qualche tentativo il circuito si apre e le richieste falliscono subito:
 * i controller le trasformano nel solito 503, senza aspettare il timeout a ogni richiesta.
 */
export function guardedFetch(input: string | URL, init?: RequestInit) {
  const url = new URL(input);
  return circuitFor(url).fetch(url, init);
}
