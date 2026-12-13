import assert from 'node:assert/strict';
import test from 'node:test';
import { findBoundaryViolations } from './boundaries.mjs';

const packages = {
  '@eventflow/orders': 'services/orders',
  '@eventflow/event-contracts': 'packages/event-contracts',
  '@eventflow/ui': 'packages/ui',
  '@eventflow/ui/format': 'packages/ui',
};
test('rejects cross-service alias, relative imports and deep package implementation imports', () => {
  for (const statement of [
    "import x from '@eventflow/orders';",
    "export * from '../../orders/src/main';",
    "const x = import('@eventflow/orders');",
    "const x = require('@eventflow/orders');",
    "import x from '@eventflow/event-contracts/src/index';",
    "import x from '@eventflow/ui/src/format';",
    "import x from '@eventflow/ui/format/private';",
  ]) {
    assert.equal(
      findBoundaryViolations({ 'services/events/src/main.ts': statement }, packages).length,
      1,
    );
  }
});
test('permits public shared contracts and local implementation imports, ignoring comments', () => {
  const source =
    "import x from '@eventflow/event-contracts'; import y from './orders'; // import z from '@eventflow/orders';";
  assert.deepEqual(findBoundaryViolations({ 'services/events/src/main.ts': source }, packages), []);
});

test('permits an explicitly exported shared package subpath', () => {
  assert.deepEqual(
    findBoundaryViolations(
      { 'apps/storefront/app/format.ts': "import { formatMoney } from '@eventflow/ui/format';" },
      packages,
    ),
    [],
  );
});
