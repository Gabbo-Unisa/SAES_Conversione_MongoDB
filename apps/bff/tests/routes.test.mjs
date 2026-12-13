import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isEventRoute, isEventStaffRoute, isOrganizerOrderRoute } from '../dist/events.routes.js';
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
      assert.ok(isEventRoute(method.toUpperCase(), example), `${method} ${path}`);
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
    for (const method of Object.keys(operations))
      assert.ok(isIdentityRoute(method.toUpperCase(), example), `${method} ${path}`);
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
    assert.equal(isEventRoute('POST', path), false);
  }
  assert.equal(isEventRoute('DELETE', '/api/v1/organizations'), false);
});

test('organizer orders expose only the list: refunds are gone (passo 4a)', () => {
  const id = 'b8efbbd7-a6bf-42e1-93cb-e252d05e98b1';
  const path = `/api/v1/organizations/${id}/events/${id}/orders`;
  assert.ok(isOrganizerOrderRoute('GET', path));
  for (const [method, suffix] of [
    ['POST', ''],
    ['POST', `/${id}/refund`],
    ['DELETE', `/${id}/refund`],
    ['GET', `/${id}/refund`],
  ])
    assert.equal(isOrganizerOrderRoute(method, path + suffix), false);
});

test('UC-STF-02: lo staff di un evento va a Ticket, solo con i suoi metodi', () => {
  const id = 'b8efbbd7-a6bf-42e1-93cb-e252d05e98b1';
  const path = `/api/v1/organizations/${id}/events/${id}/staff`;
  const contract = JSON.parse(
    readFileSync(new URL('../../../services/tickets/openapi.json', import.meta.url), 'utf8'),
  );
  for (const [route, operations] of Object.entries(contract.paths)) {
    if (!route.startsWith('/api/v1/organizations/')) continue;
    const example = route.replace('{userId}', '65f0a1b2c3d4e5f60718293a').replace(/\{[^}]+\}/g, id);
    for (const method of Object.keys(operations))
      assert.ok(isEventStaffRoute(method.toUpperCase(), example), `${method} ${route}`);
  }
  for (const [method, suffix] of [
    ['POST', ''],
    ['DELETE', ''],
    ['PUT', ''],
    ['PATCH', '/65f0a1b2c3d4e5f60718293a'],
    ['PUT', '/../../orders'],
  ])
    assert.equal(isEventStaffRoute(method, path + suffix), false, `${method} ${suffix}`);
  assert.equal(isEventRoute('GET', path), false);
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
    ['GET', `${order}/payment-status`, { service: 'PAYMENTS' }],
    ['POST', `${order}/payment-attempt/fake-confirm`, { service: 'PAYMENTS' }],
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
