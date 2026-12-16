#!/bin/sh
for s in test-events test-tickets test-identity test-analytics test-notification test-reviews test-pubblicazione test-concorrenza test-acquisto test-realtime test-mongo; do
  echo "== $s"
  SITE_URL=http://localhost:8081 docker compose run --rm $s 2>&1 | grep -E "^ℹ (tests|pass|fail)|not ok|^✖" | head -10
done
echo "== unit"
docker run --rm --entrypoint sh saes-ops-mongodb:latest -c "pnpm lint 2>&1 | tail -3; pnpm exec prettier --check . 2>&1 | tail -2; node --test scripts/*.test.mjs infra/tests/*.test.mjs 2>&1 | grep -E '^ℹ (tests|pass|fail)|^✖'; pnpm exec turbo run test 2>&1 | grep -E 'ℹ fail|✖|Tasks|FAIL'"
echo FINITO
