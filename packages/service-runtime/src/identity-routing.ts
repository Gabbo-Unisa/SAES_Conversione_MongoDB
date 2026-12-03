/**
 * Instradamento delle chiamate verso Keycloak dentro i container.
 *
 * Il browser raggiunge Keycloak all'indirizzo pubblico del sito, per esempio
 * http://localhost:8080/auth. Quell'indirizzo è anche l'emittente dei token (OIDC_ISSUER), quindi
 * i servizi lo devono usare per controllare i token. Dentro un container però "localhost" indica il
 * container stesso, e il nome pubblico del server può non essere raggiungibile.
 *
 * Se OIDC_INTERNAL_URL è impostato (per esempio http://keycloak:8080/auth), le richieste del
 * servizio che iniziano con l'indirizzo pubblico di Keycloak vengono mandate all'indirizzo interno.
 * Le altre richieste non cambiano. Senza OIDC_INTERNAL_URL la funzione non fa niente: in sviluppo
 * locale tutto gira su 127.0.0.1 e non serve.
 */
let installed = false;

export function routeIdentityRequests(env: NodeJS.ProcessEnv = process.env) {
  const issuer = env['OIDC_ISSUER'];
  const internal = env['OIDC_INTERNAL_URL'];
  if (installed || !issuer || !internal) return;
  installed = true;
  // L'emittente è <base>/realms/<nome>: la base è l'indirizzo pubblico di Keycloak.
  const publicBase = issuer.replace(/\/realms\/[^/]+\/?$/, '');
  const internalBase = internal.replace(/\/$/, '');
  const send = globalThis.fetch;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.startsWith(`${publicBase}/`)) return send(input, init);
    const target = internalBase + url.slice(publicBase.length);
    return send(input instanceof Request ? new Request(target, input) : target, init);
  }) as typeof fetch;
}
