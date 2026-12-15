/**
 * Un identificativo casuale (UUID versione 4) per le chiavi di idempotenza e gli identificativi
 * creati dalle pagine. `crypto.randomUUID()` il browser lo dà solo con HTTPS o su localhost: aprendo
 * il sito in HTTP da un altro dispositivo la prenotazione, il pagamento e l'ingresso al varco si
 * fermavano. `crypto.getRandomValues()` invece funziona sempre.
 */
export function newId(
  source: Pick<Crypto, 'getRandomValues'> & Partial<Crypto> = globalThis.crypto,
) {
  if (typeof source.randomUUID === 'function') return source.randomUUID();
  const bytes = source.getRandomValues(new Uint8Array(16));
  // Versione 4 e variante RFC 4122.
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}
