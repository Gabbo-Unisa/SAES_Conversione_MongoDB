/**
 * Il client (packages/api-client/src/idle.ts) dice da quanti millisecondi l'utente non tocca la
 * pagina. Una richiesta fatta molto tempo dopo l'ultimo gesto è un aggiornamento automatico di una
 * pagina lasciata aperta: non conta come attività e non tiene viva la sessione (UC-ACC-02).
 */
export const IDLE_HEADER = 'x-saes-idle-ms';
/** Entro questo tempo dall'ultimo gesto una richiesta conta come attività. */
export const ACTIVE_WINDOW_MS = 120_000;

/**
 * Un aggiornamento automatico è una lettura. Le scritture (prenotare, pagare, registrare un ingresso
 * al varco) le fa sempre una persona, anche senza toccare lo schermo: contano sempre. Senza
 * l'intestazione (client che non sono il sito) la richiesta conta come attività.
 */
export function isBackgroundRequest(value: string | undefined, method = 'GET') {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) return false;
  if (value === undefined || !/^\d{1,12}$/.test(value)) return false;
  return Number(value) > ACTIVE_WINDOW_MS;
}
