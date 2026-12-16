const uuid = '[0-9a-fA-F-]{36}';
const member = '[A-Za-z0-9_:-]{1,128}';
const org = `/api/v1/organizations/${uuid}`;
// Le organizzazioni nascono da Identity (UC-ADM-01) e gli addetti pure (UC-STF-01): qui non ci
// sono più la creazione, gli inviti e i cambi di ruolo di EventFlow.
const routes: [string[], RegExp][] = [
  [['GET'], /^\/api\/v1\/organizations$/],
  [['GET'], new RegExp(`^${org}$`)],
  [['GET'], new RegExp(`^${org}/venues$`)],
  // Categorie di evento: elenco per i gestori e gestione per l'amministratore (UC-ADM-02).
  [['GET'], /^\/api\/v1\/event-categories$/],
  [['GET', 'POST'], /^\/api\/v1\/admin\/categories$/],
  [['PATCH', 'DELETE'], new RegExp(`^/api/v1/admin/categories/${uuid}$`)],
  [['POST'], new RegExp(`^/api/v1/admin/categories/${uuid}/(?:deactivate|reactivate)$`)],
  // Ricerca eventi dell'amministratore, in sola lettura (UC-ADM-04).
  [['GET'], /^\/api\/v1\/admin\/(?:published-)?events$/],
  [['GET'], new RegExp(`^/api/v1/admin/events/${uuid}$`)],
  [['GET', 'POST'], new RegExp(`^${org}/events$`)],
  [['GET', 'PATCH'], new RegExp(`^${org}/events/${uuid}$`)],
  [['PUT'], new RegExp(`^${org}/events/${uuid}/(?:draft-)?configuration$`)],
  [['GET', 'POST'], new RegExp(`^${org}/events/${uuid}/cover$`)],
  [['GET'], new RegExp(`^/api/v1/covers/${uuid}$`)],
  // Pagina pubblica dell'organizzatore e modello dei biglietti (UC-EVT-06): le impostazioni sono del
  // gestore, la pagina, il modello e le immagini li legge chiunque.
  [['GET', 'PUT'], new RegExp(`^${org}/(?:page|ticket-template)$`)],
  [['POST'], new RegExp(`^${org}/images/[A-Za-z0-9-]{1,40}$`)],
  [['GET'], new RegExp(`^/api/v1/organizers/${uuid}/(?:page|ticket-template)$`)],
  [['GET'], new RegExp(`^/api/v1/organizer-images/${uuid}$`)],
  [['GET', 'POST'], new RegExp(`^${org}/events/${uuid}/publication$`)],
  [['POST'], new RegExp(`^${org}/events/${uuid}/publication/retry$`)],
  [['PUT'], new RegExp(`^${org}/events/${uuid}/availability$`)],
  [['GET'], /^\/api\/v1\/events$/],
  [['GET'], new RegExp(`^/api/v1/events/${uuid}$`)],
];
type Service = 'EVENTS' | 'ORDERS' | 'TICKETS' | 'RESERVATIONS' | 'ANALYTICS';
const event = `${org}/events/${uuid}`;
// Dati di altri servizi nelle stesse pagine di gestori e amministratore.
const elsewhere: [Service, string[], RegExp][] = [
  // I cruscotti: dell'organizzatore (UC-REP-02) e dell'amministratore (UC-REP-03, UC-REP-04,
  // UC-ADM-04 flusso 6a).
  ['ANALYTICS', ['GET'], new RegExp(`^${org}/statistics$`)],
  ['ANALYTICS', ['GET'], /^\/api\/v1\/admin\/reports\/(?:platform|sales)$/],
  ['ANALYTICS', ['GET'], new RegExp(`^/api/v1/admin/reports/events/${uuid}$`)],
  // Gli ordini dell'organizzatore (UC-REP-01) e la commissione della piattaforma (UC-ADM-03).
  ['ORDERS', ['GET'], new RegExp(`^${event}/orders$`)],
  ['ORDERS', ['GET', 'POST'], /^\/api\/v1\/admin\/commission$/],
  // Lo staff di un evento (UC-STF-02) e i biglietti emessi (UC-REP-01, flusso 1a).
  ['TICKETS', ['GET'], new RegExp(`^${event}/(?:staff|tickets)$`)],
  ['TICKETS', ['PUT', 'DELETE'], new RegExp(`^${event}/staff/${member}$`)],
  // Quanti biglietti di ogni categoria sono venduti e riservati (UC-EVT-03).
  ['RESERVATIONS', ['GET'], new RegExp(`^${event}/ticket-categories$`)],
];

/** Il servizio che risponde a una richiesta; undefined se la rotta non esiste. */
export function managementService(method: string, path: string): Service | undefined {
  if (routes.some(([methods, pattern]) => methods.includes(method) && pattern.test(path)))
    return 'EVENTS';
  return elsewhere.find(
    ([, methods, pattern]) => methods.includes(method) && pattern.test(path),
  )?.[0];
}
