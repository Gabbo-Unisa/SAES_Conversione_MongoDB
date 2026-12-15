export type OrderUpstream = 'RESERVATIONS' | 'ORDERS' | 'PAYMENTS' | 'TICKETS';

type OrderRoute = { service: OrderUpstream; reserve?: true; png?: true };

const id = '[a-f0-9-]{36}';
const reservations = '/api/v1/reservations';
const orders = '/api/v1/orders';
const order = `${orders}/${id}`;
const ticket = `${order}/tickets/${id}`;
// Il percorso d'acquisto del cliente: prenotazione, ordine, pagamento e biglietti. Le rotte che non
// sono in questo elenco (per esempio quelle interne dei servizi) non passano.
const routes: [method: 'GET' | 'POST', path: RegExp, route: OrderRoute][] = [
  ['GET', new RegExp(`^${reservations}(?:/${id})?$`), { service: 'RESERVATIONS' }],
  ['POST', new RegExp(`^${reservations}$`), { service: 'RESERVATIONS', reserve: true }],
  ['POST', new RegExp(`^${reservations}/${id}/cancel$`), { service: 'RESERVATIONS' }],
  ['GET', new RegExp(`^${orders}(?:/${id})?$`), { service: 'ORDERS' }],
  ['POST', new RegExp(`^${orders}$`), { service: 'ORDERS' }],
  ['GET', /^\/api\/v1\/payment-methods$/, { service: 'PAYMENTS' }],
  ['GET', new RegExp(`^${order}/payment-status$`), { service: 'PAYMENTS' }],
  ['POST', new RegExp(`^${order}/payment-attempt/fake-confirm$`), { service: 'PAYMENTS' }],
  ['GET', /^\/api\/v1\/tickets$/, { service: 'TICKETS' }],
  ['GET', new RegExp(`^${order}/tickets$`), { service: 'TICKETS' }],
  ['GET', new RegExp(`^${ticket}/code$`), { service: 'TICKETS' }],
  ['GET', new RegExp(`^${ticket}/qr$`), { service: 'TICKETS', png: true }],
];

export function orderRoute(method: string, path: string): OrderRoute | undefined {
  return routes.find(([verb, pattern]) => method === verb && pattern.test(path))?.[2];
}
