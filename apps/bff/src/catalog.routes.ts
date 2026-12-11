const uuid = '[0-9a-fA-F-]{36}';
const member = '[A-Za-z0-9_:-]{1,128}';
const org = `/api/v1/organizations/${uuid}`;
// Le organizzazioni nascono da Identity (UC-ADM-01) e gli addetti pure (UC-STF-01): qui non ci
// sono più la creazione, gli inviti e i cambi di ruolo di EventFlow.
const routes: [string[], RegExp][] = [
  [['GET'], /^\/api\/v1\/organizations$/],
  [['GET'], new RegExp(`^${org}$`)],
  [['GET'], new RegExp(`^${org}/(?:audit|members)$`)],
  [['GET'], new RegExp(`^${org}/statistics$`)],
  [['GET'], /^\/api\/v1\/admin\/published-events$/],
  [['GET', 'POST'], new RegExp(`^${org}/events$`)],
  [['GET', 'PATCH'], new RegExp(`^${org}/events/${uuid}$`)],
  [['PUT'], new RegExp(`^${org}/events/${uuid}/configuration$`)],
  [['GET', 'POST'], new RegExp(`^${org}/events/${uuid}/cover$`)],
  [['GET'], new RegExp(`^/api/v1/covers/${uuid}$`)],
  [['POST'], new RegExp(`^${org}/events/${uuid}/publication$`)],
  [['POST'], new RegExp(`^${org}/events/${uuid}/publication/retry$`)],
  [['PUT'], new RegExp(`^${org}/events/${uuid}/availability$`)],
  [['GET'], /^\/api\/v1\/events$/],
  [['GET'], new RegExp(`^/api/v1/events/${uuid}$`)],
];
export function isCatalogRoute(method: string, path: string) {
  return routes.some(([methods, pattern]) => methods.includes(method) && pattern.test(path));
}
// Gli ordini dell'organizzatore (UC-REP-01) sono di Booking. I rimborsi non ci sono più (passo 4a).
export function isOrganizerOrderRoute(method: string, path: string) {
  return method === 'GET' && new RegExp(`^${org}/events/${uuid}/orders$`).test(path);
}
// Lo staff di un evento (UC-STF-02) è di Ticket dal passo 4a.
export function isEventStaffRoute(method: string, path: string) {
  return (
    (method === 'GET' && new RegExp(`^${org}/events/${uuid}/staff$`).test(path)) ||
    (['PUT', 'DELETE'].includes(method) &&
      new RegExp(`^${org}/events/${uuid}/staff/${member}$`).test(path))
  );
}
