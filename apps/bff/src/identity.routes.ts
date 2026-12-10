const uuid = '[0-9a-fA-F-]{36}';
const account = '[0-9a-f]{24}';

/** Richieste del browser che il BFF gira a Identity (UC-ADM-01 e UC-STF-01). */
const routes: [string[], RegExp][] = [
  [['GET', 'POST'], /^\/api\/v1\/admin\/organizers$/],
  [['GET', 'PATCH'], new RegExp(`^/api/v1/admin/organizers/${uuid}$`)],
  [['GET', 'POST'], /^\/api\/v1\/staff$/],
  [['PATCH'], new RegExp(`^/api/v1/staff/${account}$`)],
  [['POST'], new RegExp(`^/api/v1/staff/${account}/(?:deactivate|reactivate)$`)],
];

export function isIdentityRoute(method: string, path: string) {
  return routes.some(([methods, pattern]) => methods.includes(method) && pattern.test(path));
}
