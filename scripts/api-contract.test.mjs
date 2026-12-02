import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('public OpenAPI uses declared browser authentication', () => {
  const schema = JSON.parse(readFileSync('apps/bff/openapi.json', 'utf8'));
  const declared = Object.keys(schema.components.securitySchemes);
  for (const path of Object.values(schema.paths)) {
    for (const operation of Object.values(path)) {
      for (const requirement of operation.security ?? schema.security) {
        assert.ok(Object.keys(requirement).every((name) => declared.includes(name)));
      }
    }
  }
});
