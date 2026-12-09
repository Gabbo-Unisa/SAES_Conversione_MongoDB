/**
 * Instradamento delle chiamate verso Identity dentro i container.
 *
 * Il browser raggiunge Identity all'indirizzo pubblico del sito, per esempio
 * http://localhost:8080/api/v1/identity. Quell'indirizzo è anche l'emittente dei token
 * (IDENTITY_ISSUER), quindi i servizi lo devono usare per controllare i token. Dentro un container
 * però "localhost" indica il container stesso, e il nome pubblico del server può non essere
 * raggiungibile.
 *
 * Se IDENTITY_INTERNAL_URL è impostato (per esempio http://identity:4005/api/v1/identity), le
 * richieste del servizio che iniziano con l'emittente vengono mandate all'indirizzo interno. Le altre
 * richieste non cambiano. Senza IDENTITY_INTERNAL_URL la funzione non fa niente: in sviluppo locale
 * tutto gira su 127.0.0.1 e non serve.
 */
let installed = false;

export function routeIdentityRequests(env: NodeJS.ProcessEnv = process.env) {
  const issuer = env['IDENTITY_ISSUER'];
  const internal = env['IDENTITY_INTERNAL_URL'];
  if (installed || !issuer || !internal) return;
  installed = true;
  const publicBase = issuer.replace(/\/$/, '');
  const internalBase = internal.replace(/\/$/, '');
  const send = globalThis.fetch;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(`${publicBase}/`)) return send(input, init);
    const target = internalBase + url.slice(publicBase.length);
    return send(input instanceof Request ? new Request(target, input) : target, init);
  }) as typeof fetch;
}
