import { randomUUID } from 'node:crypto';
import { Agent, createServer } from 'node:http';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { createAdmission } from './gateway-limits.mjs';
const updatesPath =
  /^\/api\/v1\/(?:(?:sales|orders)\/[a-f0-9-]{36}\/updates|organizations\/[a-f0-9-]{36}\/events\/[a-f0-9-]{36}\/orders\/updates)$/i;

const uuidSegment = '[a-f0-9-]{36}';
const eventScope = `organizations/${uuidSegment}/events/${uuidSegment}`;
const extendedApiRoutes = [
  // Prenotare: il BFF controlla prima che l'evento sia pubblicato, poi chiama Reservation.
  { methods: ['POST'], path: /^\/api\/v1\/reservations$/ },
  {
    methods: ['GET', 'POST'],
    path: new RegExp(`^/api/v1/(?:covers/${uuidSegment}|${eventScope}/cover)/?$`, 'i'),
  },
];

/** Indirizzo di Identity (Better Auth), uguale dietro al gateway e dentro la rete interna. */
const identityPath = '/api/v1/identity';

function isUnder(path, prefix) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function needsExtendedApiTimeout(method, path) {
  return extendedApiRoutes.some((route) => route.methods.includes(method) && route.path.test(path));
}

/**
 * Collegamenti tenuti aperti verso i servizi, per non riaprirli a ogni richiesta.
 * Un servizio chiude da solo quelli fermi da qualche secondo: se il gateway ne riusa uno proprio in
 * quel momento, la richiesta cade e l'utente vede un 503. Con una scadenza (`timeout`) Node legge il
 * tempo annunciato dal servizio e li chiude un secondo prima.
 */
const IDLE_CONNECTION_MS = 30_000;

export function createGateway({
  // Di base i nomi dei servizi nella rete dei container (docker compose o Kubernetes). Lo sviluppo
  // locale (scripts/dev.mjs) passa gli indirizzi su 127.0.0.1.
  bff = 'http://bff:4000',
  organizer = 'http://organizer:3001',
  storefront = 'http://storefront:3000',
  // Identity (Better Auth) sotto /api/v1/identity e, solo nel deploy con docker compose, la posta
  // di prova sotto /mail.
  identity = 'http://identity:4005',
  mail,
  // Solo nel deploy: l'indirizzo ufficiale del sito (SITE_URL). Le pagine aperte da un altro
  // indirizzo (per esempio localhost) vengono rimandate qui, altrimenti i cookie del login
  // restano su un indirizzo e il ritorno da Google arriva sull'altro.
  canonicalOrigin,
  // Gli altri nomi ufficiali (PUBLIC_ORIGINS, per esempio uno per macchina): chi apre il sito da uno
  // di questi ci resta, con la sua sessione.
  otherOrigins = [],
  observe,
  limits,
  proxyTimeouts = {},
} = {}) {
  const admit = createAdmission(limits);
  const agent = new Agent({ keepAlive: true, maxFreeSockets: 64, timeout: IDLE_CONNECTION_MS });
  const canonical = canonicalOrigin && new URL(canonicalOrigin);
  const officialHosts = new Set(
    [canonicalOrigin, ...otherOrigins].filter(Boolean).map((origin) => new URL(origin).host),
  );
  // The outer socket must stay open past the BFF's own deadline and response handling.
  const { standardMs = 15_000, extendedApiMs = 25_000 } = proxyTimeouts;
  if (
    ![standardMs, extendedApiMs].every((value) => Number.isSafeInteger(value) && value > 0) ||
    extendedApiMs <= standardMs
  )
    throw new Error('Invalid gateway proxy timeouts');
  function proxy(
    target,
    { timeoutMs = standardMs, stream = false, frames = false, clientAddress = false } = {},
  ) {
    return createProxyMiddleware({
      target,
      agent,
      changeOrigin: false,
      proxyTimeout: stream ? 0 : timeoutMs,
      on: {
        proxyReq: (upstream, request, response) => {
          if (stream) response.once('close', () => upstream.destroy());
          // L'indirizzo vero di chi chiama, scritto dal gateway (quello mandato dal browser si
          // ignora): serve ai limiti per indirizzo, sugli accessi e sulle pagine aperte in tempo reale.
          if (clientAddress) upstream.setHeader('x-real-ip', request.socket.remoteAddress ?? '');
        },
        error: (error, request, response) => {
          // Senza questa riga un servizio irraggiungibile non lascerebbe tracce nei log.
          console.error(
            JSON.stringify({
              kind: 'gateway_error',
              target: new URL(target).host,
              method: request.method,
              path: new URL(request.url, 'http://gateway').pathname,
              code: error.code ?? error.message,
            }),
          );
          if ('writeHead' in response && !response.headersSent) {
            const requestId = randomUUID();
            response.writeHead(503, {
              'content-type': 'application/json',
              'cache-control': 'no-store',
              'retry-after': '1',
              'x-request-id': requestId,
            });
            response.end(
              JSON.stringify({
                code: 'UNAVAILABLE',
                message: 'Il servizio non è disponibile al momento. Riprova tra poco.',
                requestId,
                retryable: true,
              }),
            );
          } else response.destroy();
        },
        proxyRes: (response) => {
          response.headers['referrer-policy'] = 'no-referrer';
          response.headers['x-content-type-options'] = 'nosniff';
          // Mailpit mostra il testo delle email in un iframe della stessa origine.
          if (!frames) response.headers['x-frame-options'] = 'DENY';
        },
      },
    });
  }
  const api = proxy(bff),
    extendedApi = proxy(bff, { timeoutMs: extendedApiMs }),
    updates = proxy(bff, { stream: true, clientAddress: true }),
    workspace = proxy(organizer),
    publicSite = proxy(storefront),
    identityApi = proxy(identity, { clientAddress: true }),
    mailbox = mail && proxy(mail, { frames: true });
  function passthrough(path) {
    return mailbox && isUnder(path, '/mail');
  }
  function route(path, method) {
    if (isUnder(path, identityPath)) return identityApi;
    if (mailbox && isUnder(path, '/mail')) return mailbox;
    if (updatesPath.test(path)) return updates;
    if (path.startsWith('/api/v1/'))
      return needsExtendedApiTimeout(method, path) ? extendedApi : api;
    return path === '/organizer' || path.startsWith('/organizer/') ? workspace : publicSite;
  }
  const server = createServer((request, response) => {
    const path = new URL(request.url, 'http://gateway').pathname;
    if (
      ['GET', 'HEAD'].includes(request.method) &&
      ['/health/live', '/health/ready'].includes(path)
    ) {
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end(JSON.stringify({ service: 'gateway', status: 'ready' }));
      return;
    }
    if (
      canonical &&
      ['GET', 'HEAD'].includes(request.method) &&
      !officialHosts.has(request.headers.host?.toLowerCase())
    ) {
      // 302 e non 308: il browser non lo ricorda, quindi si può cambiare SITE_URL in seguito.
      response.writeHead(302, {
        location: canonical.origin + request.url,
        'cache-control': 'no-store',
      });
      response.end();
      return;
    }
    if (observe && request.url.startsWith('/api/v1/')) {
      const started = performance.now();
      response.once('finish', () => observe(response.statusCode, performance.now() - started));
    }
    if (request.url === '/organizer') {
      response.writeHead(308, { location: '/organizer/' });
      response.end();
      return;
    }
    // I token dei servizi si chiedono solo dalla rete interna dei container. Gli endpoint di
    // amministrazione di Better Auth (/admin/*) restano chiusi: organizzatori e addetti si gestiscono
    // con le API di Identity, che salvano anche i messaggi per gli altri servizi (passo 2b).
    if (
      request.url.startsWith('/internal/') ||
      isUnder(path, `${identityPath}/service-token`) ||
      isUnder(path, `${identityPath}/admin`)
    ) {
      response.writeHead(404);
      response.end();
      return;
    }
    const group = updatesPath.test(path)
      ? 'stream'
      : path === '/api/v1/webhooks/stripe'
        ? 'webhook'
        : path.startsWith('/api/v1/')
          ? 'api'
          : path.startsWith('/organizer/') || path.startsWith('/_next/static/') || passthrough(path)
            ? null
            : 'ssr';
    if (!admit(request, response, group)) return;
    void route(path, request.method)(request, response);
  });
  server.once('close', () => agent.destroy());
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, 'http://gateway');
    if (url.pathname.startsWith('/internal/') || url.pathname.startsWith('/api/')) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    route(url.pathname, request.method).upgrade(request, socket, head);
  });
  return server;
}
