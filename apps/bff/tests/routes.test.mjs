import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { managementService } from '../dist/events.routes.js';
import { orderRoute } from '../dist/orders.routes.js';
import { isIdentityRoute } from '../dist/identity.routes.js';

test('public Event contract is covered by the allowlist', () => {
  const contract = JSON.parse(
    readFileSync(new URL('../../../services/events/openapi.json', import.meta.url), 'utf8'),
  );
  for (const [path, operations] of Object.entries(contract.paths)) {
    if (!path.startsWith('/api/v1/')) continue;
    const example = path
      .replaceAll('{user}', 'subject')
      .replace(/\{[^}]+\}/g, 'b8efbbd7-a6bf-42e1-93cb-e252d05e98b1');
    for (const method of Object.keys(operations))
      assert.equal(managementService(method.toUpperCase(), example), 'EVENTS', `${method} ${path}`);
  }
});
test('Identity contract (organizzatori e staff) is covered by its allowlist, and only that', () => {
  const contract = JSON.parse(
    readFileSync(new URL('../../../services/identity/openapi.json', import.meta.url), 'utf8'),
  );
  for (const [path, operations] of Object.entries(contract.paths)) {
    const example = path
      .replace('{userId}', '65f0a1b2c3d4e5f60718293a')
      .replace(/\{[^}]+\}/g, 'b8efbbd7-a6bf-42e1-93cb-e252d05e98b1');
    // Gli indirizzi interni (solo Notification) sono nel contratto ma il gateway non li inoltra mai.
    const internal = path.startsWith('/internal/');
    for (const method of Object.keys(operations))
      assert.equal(isIdentityRoute(method.toUpperCase(), example), !internal, `${method} ${path}`);
  }
  for (const [method, path] of [
    ['DELETE', '/api/v1/staff/65f0a1b2c3d4e5f60718293a'],
    ['DELETE', '/api/v1/admin/organizers/b8efbbd7-a6bf-42e1-93cb-e252d05e98b1'],
    ['POST', '/api/v1/staff/65f0a1b2c3d4e5f60718293a/delete'],
    ['GET', '/api/v1/staff/../admin/organizers'],
    ['POST', '/api/v1/identity/admin/ban-user'],
  ])
    assert.equal(isIdentityRoute(method, path), false, `${method} ${path}`);
});

test('internal policy, arbitrary proxies and unsupported verbs are never forwarded', () => {
  for (const path of [
    '/internal/policy/check',
    '/api/v1/internal/policy/check',
    '/api/v1/organizations/../../internal/policy/check',
    '/api/v1/organizations/http://evil.test',
    '/api/v1/auth/session',
  ]) {
    assert.equal(managementService('POST', path), undefined);
  }
  assert.equal(managementService('DELETE', '/api/v1/organizations'), undefined);
});

test('area del gestore: ogni servizio riceve solo le rotte del suo contratto', () => {
  const id = 'b8efbbd7-a6bf-42e1-93cb-e252d05e98b1';
  for (const [folder, service] of [
    ['orders', 'ORDERS'],
    ['tickets', 'TICKETS'],
    ['reservations', 'RESERVATIONS'],
    ['analytics', 'ANALYTICS'],
  ]) {
    const contract = JSON.parse(
      readFileSync(new URL(`../../../services/${folder}/openapi.json`, import.meta.url), 'utf8'),
    );
    const managed = Object.entries(contract.paths).filter(([path]) =>
      /^\/api\/v1\/(?:organizations|admin)\//.test(path),
    );
    assert.ok(managed.length, folder);
    for (const [route, operations] of managed) {
      const example = route
        .replace('{userId}', '65f0a1b2c3d4e5f60718293a')
        .replace(/\{[^}]+\}/g, id);
      for (const method of ['get', 'post', 'put', 'patch', 'delete'])
        assert.equal(
          managementService(method.toUpperCase(), example),
          operations[method] ? service : undefined,
          `${method} ${route}`,
        );
    }
  }
  const event = `/api/v1/organizations/${id}/events/${id}`;
  for (const [method, path] of [
    ['GET', `${event}/orders/${id}/refund`],
    ['GET', `${event}/tickets/${id}/qr`],
    ['PATCH', `${event}/staff/65f0a1b2c3d4e5f60718293a`],
    ['PUT', `${event}/staff/../../orders`],
    ['DELETE', '/api/v1/admin/commission/1'],
  ])
    assert.equal(managementService(method, path), undefined, `${method} ${path}`);
});

test('percorso d’acquisto: passano solo queste rotte, ognuna verso il suo servizio', () => {
  const id = 'b8efbbd7-a6bf-42e1-93cb-e252d05e98b1';
  const reservations = '/api/v1/reservations';
  const orders = '/api/v1/orders';
  const order = `${orders}/${id}`;
  const routes = [
    ['GET', reservations, { service: 'RESERVATIONS' }],
    ['POST', reservations, { service: 'RESERVATIONS', reserve: true }],
    ['GET', `${reservations}/${id}`, { service: 'RESERVATIONS' }],
    ['POST', `${reservations}/${id}/cancel`, { service: 'RESERVATIONS' }],
    ['GET', orders, { service: 'ORDERS' }],
    ['POST', orders, { service: 'ORDERS' }],
    ['GET', order, { service: 'ORDERS' }],
    ['GET', '/api/v1/payment-methods', { service: 'PAYMENTS' }],
    ['GET', `${order}/payment-status`, { service: 'PAYMENTS' }],
    ['POST', `${order}/payment-attempt/fake-confirm`, { service: 'PAYMENTS' }],
    ['GET', '/api/v1/tickets', { service: 'TICKETS' }],
    ['GET', `${order}/tickets`, { service: 'TICKETS' }],
    ['GET', `${order}/tickets/${id}/code`, { service: 'TICKETS' }],
    ['GET', `${order}/tickets/${id}/qr`, { service: 'TICKETS', png: true }],
  ];
  const both = [reservations, orders];
  for (const [method, path, expected] of routes) {
    assert.deepEqual(orderRoute(method, path), expected);
    assert.equal(orderRoute(method, `https://attacker.test${path}`), undefined);
    assert.equal(orderRoute(method, `${path}/`), undefined);
    assert.equal(orderRoute('HEAD', path), undefined);
    assert.equal(orderRoute('PUT', path), undefined);
    if (!both.includes(path))
      assert.equal(orderRoute(method === 'GET' ? 'POST' : 'GET', path), undefined);
  }
  for (const [method, path] of [
    ['GET', `${orders}/${id.toUpperCase()}`],
    ['GET', `${order}/updates`],
    ['GET', `/api/v1/tickets/${id}`],
    ['GET', `${order}/tickets/%2e%2e`],
    // L'avvio del pagamento e il suo esito sono chiamate interne tra i servizi.
    ['POST', `${order}/payment-attempt`],
    ['POST', `${order}/cancel`],
    ['POST', `${reservations}/${id}/payment`],
    ['POST', '/internal/payment-attempts'],
    ['POST', `/internal/reservations/${id}/payment`],
    ['GET', `/internal/orders/${id}/delivery-context`],
  ])
    assert.equal(orderRoute(method, path), undefined, `${method} ${path}`);
});
