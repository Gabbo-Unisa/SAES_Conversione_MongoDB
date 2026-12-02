console.log(`EventFlow development commands

pnpm env:init          Generate local credentials; preserve an existing .env
pnpm env:postgres-port PORT  Change a reserved PostgreSQL host port while preserving data
pnpm infra:up          Start local dependencies and wait for health checks
pnpm infra:down        Stop dependencies; preserve project data volumes
pnpm infra:status      Show dependency status
pnpm identity:seed     Configure local Keycloak and demo accounts
pnpm db:migrate        Apply service database migrations
pnpm dev               Start applications behind the shared local origin
pnpm check             Boundaries, API contract, format, lint, types and unit tests
pnpm build             Build every workspace
pnpm test:smoke        Launch and check all eleven applications
pnpm recommendations setup | model:setup  Install the isolated Python environment and pinned local model
pnpm recommendations evaluate --benchmark  Compare multilingual quality and exact/HNSW retrieval locally
pnpm recommendations worker --rebuild  Rebuild vectors while retaining the active generation
pnpm test:recommendations  Test vector projection, private profiles and real telemetry
pnpm test:infra        Test actual local dependencies and database isolation
pnpm test:catalog      Test access, schedules, covers and public catalog in isolated databases
pnpm test:publication  Test RabbitMQ publication, recovery, idempotency and sales windows
pnpm test:booking      Test reservation races, expiry, cancellation and restart recovery
pnpm test:payments     Test payments, refunds, identity, webhooks and crash recovery locally
pnpm test:tickets      Test ticket issuance, redelivery and admission locally
pnpm test:operators    Test human roles, safe recovery, audit and worker crashes
pnpm payments:reconcile --list  List payments and refunds that require operator review
pnpm test:identity     Test real Keycloak login, sessions, CSRF and token validation
pnpm test:e2e          Run the full browser journey against built applications
pnpm browser:install   Install the Chromium browser used by identity and E2E tests
pnpm audit:runtime     Audit production dependencies; reject high/critical findings

Runtime: Node.js 24.22.1, pnpm 10.34.9
Storefront: http://127.0.0.1:18000
Organizer: http://127.0.0.1:18000/organizer/
Local demo credentials: work/local/demo-users.json (never committed)
Backend health: http://127.0.0.1:4000/health/ready (services: 4001–4008)
`);
