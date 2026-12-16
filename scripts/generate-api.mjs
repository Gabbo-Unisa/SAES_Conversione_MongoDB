import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import openapiTS, { astToString } from 'openapi-typescript';
import prettier from 'prettier';
import ts from 'typescript';

const events = JSON.parse(readFileSync('services/events/openapi.json', 'utf8'));
const reservations = JSON.parse(readFileSync('services/reservations/openapi.json', 'utf8'));
const orders = JSON.parse(readFileSync('services/orders/openapi.json', 'utf8'));
const payments = JSON.parse(readFileSync('services/payments/openapi.json', 'utf8'));
const tickets = JSON.parse(readFileSync('services/tickets/openapi.json', 'utf8'));
const analytics = JSON.parse(readFileSync('services/analytics/openapi.json', 'utf8'));
const reviews = JSON.parse(readFileSync('services/reviews/openapi.json', 'utf8'));
const identity = JSON.parse(readFileSync('services/identity/openapi.json', 'utf8'));
const auth = JSON.parse(readFileSync('apps/bff/auth.openapi.json', 'utf8'));
const realtime = JSON.parse(readFileSync('apps/bff/realtime.openapi.json', 'utf8'));
const search = JSON.parse(readFileSync('apps/bff/search.openapi.json', 'utf8'));
assert.deepEqual(
  events.components.schemas.VenueMap,
  reservations.components.schemas.VenueMap,
  'Event and Reservation must describe the same published venue map',
);
const schema = {
  openapi: '3.1.0',
  info: { title: 'EventFlow public API', version: '1.0.0' },
  paths: {
    ...Object.fromEntries(
      Object.entries(events.paths).filter(([path]) => path.startsWith('/api/v1/')),
    ),
    ...Object.fromEntries(
      Object.entries(reservations.paths).filter(([path]) => path.startsWith('/api/v1/')),
    ),
    ...Object.fromEntries(
      Object.entries(orders.paths).filter(([path]) => path.startsWith('/api/v1/')),
    ),
    ...auth.paths,
    ...realtime.paths,
    ...search.paths,
    ...Object.fromEntries(
      Object.entries(payments.paths).filter(([path]) => path.startsWith('/api/v1/')),
    ),
    ...tickets.paths,
    ...analytics.paths,
    ...reviews.paths,
    ...Object.fromEntries(
      Object.entries(identity.paths).filter(([path]) => path.startsWith('/api/v1/')),
    ),
  },
  components: {
    schemas: {
      ...events.components.schemas,
      ...reservations.components.schemas,
      ...orders.components.schemas,
      ...auth.components.schemas,
      ...realtime.components.schemas,
      ...search.components.schemas,
      ...payments.components.schemas,
      ...tickets.components.schemas,
      ...analytics.components.schemas,
      ...reviews.components.schemas,
      ...identity.components.schemas,
    },
    parameters: tickets.components.parameters,
    securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'eventflow_session' } },
  },
  security: [{ session: [] }],
};
const format = await prettier.resolveConfig('package.json');
const files = {
  'apps/bff/openapi.json': await prettier.format(JSON.stringify(schema), {
    ...format,
    parser: 'json',
  }),
  'packages/api-client/src/schema.ts': await prettier.format(
    astToString(
      await openapiTS(schema, {
        transform(node) {
          if (node.format === 'binary') return ts.factory.createTypeReferenceNode('Blob');
        },
      }),
    ),
    {
      ...format,
      parser: 'typescript',
    },
  ),
};
for (const [path, content] of Object.entries(files)) {
  if (process.argv.includes('--check')) {
    if (readFileSync(path, 'utf8') !== content)
      throw new Error(`API contract is stale: ${path}. Run pnpm api:generate.`);
  } else writeFileSync(path, content);
}
console.log(
  process.argv.includes('--check')
    ? 'Generated API contracts match their sources.'
    : 'Public API contract and typed client schema generated.',
);
