/**
 * Aiuti per i test del tempo reale (tests/realtime). Girano dentro identity-sandbox.mjs: le
 * sessioni sono account veri dell'Identity di prova, e il database del BFF è quello temporaneo.
 * Ogni prova avvia una o più copie del BFF con un finto servizio dietro (eventi, posti e ordini) e
 * un namespace RabbitMQ tutto suo.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { connect } from 'amqplib';
import {
  createApplication,
  routeIdentityRequests,
} from '../../packages/service-runtime/dist/index.js';
import { AppModule } from '../../apps/bff/dist/app.module.js';
import { readAuthConfig } from '../../apps/bff/dist/auth/config.js';
import { GatewayStore } from '../../apps/bff/dist/gateway-store.js';
import { RealtimeBus } from '../../apps/bff/dist/realtime/bus.js';
import { RealtimeHub } from '../../apps/bff/dist/realtime/hub.js';
import { eventually } from './eventually.mjs';
import { cleanBroker } from './broker.mjs';
import { signUp, uniqueEmail, userTokenOf } from './identity-live.mjs';

const REALTIME_STARTUP_TIMEOUT_MS = 15_000;

/** Il soggetto (sub) scritto nel token: il finto servizio non controlla la firma. */
const subjectOf = (authorization) => {
  try {
    const payload = authorization?.replace(/^Bearer /, '').split('.')[1];
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).sub;
  } catch {
    return undefined;
  }
};

export async function realtimeFixture(overrides = {}, { snapshotSeats = 0, ...options } = {}) {
  routeIdentityRequests(process.env);
  const namespace = `eventflow-test-${randomUUID()}`;
  const saleId = randomUUID(),
    orderId = randomUUID(),
    organizationId = randomUUID();
  const subjects = {};
  let managerAllowed = true;
  let revision = 0;
  let upstreamRequests = 0;
  const seats = Array.from({ length: snapshotSeats }, (_, i) => ({
    seatId: `r${Math.floor(i / 50) + 1}-s${(i % 50) + 1}`,
    row: Math.floor(i / 50) + 1,
    number: (i % 50) + 1,
    categoryId: 'standard',
    categoryName: 'Standard',
    priceMinor: 2500,
    state: 'LIBERO',
  }));
  // Finti Event, Reservation e Order: l'ordine è del solo «owner», gli ordini dell'evento li vede il
  // «manager» finché non gli si tolgono i permessi.
  const upstream = createServer((req, res) => {
    upstreamRequests++;
    req.resume();
    const subject = subjectOf(req.headers.authorization);
    const allowed =
      req.url === `/api/v1/sales/${saleId}` ||
      req.url === `/api/v1/events/${saleId}` ||
      (req.url === `/api/v1/orders/${orderId}` && subject && subject === subjects.owner) ||
      (req.url ===
        `/internal/organizations/${organizationId}/events/${saleId}/order-updates-access` &&
        subject &&
        subject === subjects.manager &&
        managerAllowed);
    res.statusCode = allowed ? 200 : 404;
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify({
        revision,
        ...(snapshotSeats && req.url === `/api/v1/sales/${saleId}` ? { seats } : {}),
      }),
    );
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const config = readAuthConfig({
    ...process.env,
    MESSAGE_NAMESPACE: namespace,
    EVENTS_URL: `http://127.0.0.1:${upstream.address().port}`,
    RESERVATIONS_URL: `http://127.0.0.1:${upstream.address().port}`,
    ORDERS_URL: `http://127.0.0.1:${upstream.address().port}`,
    REALTIME_HEARTBEAT_MS: '1000',
    REALTIME_USER_CONNECTIONS: '2',
    ...overrides,
  });
  const publisher = await connect(process.env.AMQP_URL);
  const channel = await publisher.createConfirmChannel();
  await channel.assertExchange(`${namespace}.events`, 'topic', { durable: true });
  const replicas = [];
  async function start() {
    const app = await createApplication(AppModule.configure(config), { name: 'bff', ...options });
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const replica = {
      app,
      origin: await app.getUrl(),
      bus: app.get(RealtimeBus),
      hub: app.get(RealtimeHub),
      store: app.get(GatewayStore),
    };
    replicas.push(replica);
    await eventually(() => replica.bus.ready, Boolean, REALTIME_STARTUP_TIMEOUT_MS);
    return replica;
  }
  async function close() {
    for (const replica of replicas) await replica.app.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    await publisher.close().catch(() => {});
    await cleanBroker(namespace);
  }
  return {
    namespace,
    config,
    saleId,
    orderId,
    organizationId,
    start,
    close,
    replicas,
    revokeManager: () => {
      managerAllowed = false;
    },
    bump: () => ++revision,
    requests: () => upstreamRequests,
    /** Pubblica un evento sull'exchange del namespace, come farebbe un servizio. */
    async publish(event) {
      channel.publish(`${namespace}.events`, event.eventType, Buffer.from(JSON.stringify(event)), {
        messageId: event.eventId,
        contentType: 'application/json',
      });
      await channel.waitForConfirms();
    },
    /** Un account vero dell'Identity di prova, con il suo cookie di sessione. */
    async session(role = 'owner') {
      const created = await signUp({ email: uniqueEmail(role) });
      if (created.status !== 200 || !created.cookie) throw new Error('Registrazione non riuscita');
      const { token } = await userTokenOf(created.cookie);
      subjects[role] = subjectOf(`Bearer ${token}`);
      return { cookie: created.cookie, subject: subjects[role] };
    },
  };
}

export async function updatesStream(url, headers = {}) {
  const controller = new AbortController();
  const response = await fetch(url, { headers, signal: controller.signal });
  const frames = [];
  let closed = false,
    buffer = '';
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  const running = (async () => {
    try {
      for (;;) {
        const result = await reader.read();
        if (result.done) break;
        buffer += decoder.decode(result.value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const event = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          const data = event.split('\n').find((line) => line.startsWith('data: '));
          if (data) frames.push(JSON.parse(data.slice(6)));
          if (frames.length > 200) frames.shift();
        }
      }
    } catch {
      /* Disconnects are observable through closed and the next snapshot. */
    } finally {
      closed = true;
    }
  })();
  return {
    response,
    frames,
    get closed() {
      return closed;
    },
    wait: (kind, count = 1) =>
      eventually(
        () => frames.filter((frame) => frame.kind === kind).length,
        (n) => n >= count,
      ),
    async close() {
      controller.abort();
      await running;
    },
  };
}
