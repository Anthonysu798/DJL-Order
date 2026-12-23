# Codebase architecture

How the DJL Order monorepo is organised, which code may import which, and the size rules that keep every file small enough to read in one sitting. `pnpm check:arch` enforces the rules in this file; CI fails when they break.

## 1. Shape in one picture

```
 apps/        thin edges: HTTP routes, MCP tools, pages, jobs. No business rules.
   web  api  mcp  widgets  worker
     │    │    │     │       │
     ▼    ▼    ▼     ▼       ▼
 packages/core        use cases: one file per action (placeOrder.ts). Opens DB transactions.
     │         │            │
     ▼         ▼            ▼
 packages/domain   packages/db   packages/adapters (ports + providers)
 pure rules:       schema,       Stripe, Uber Direct, DoorDash Drive,
 money, tax,       migrations,   Square, Twilio, Maps — each behind
 pricing, states   queries       an interface with a mock twin
     ▲
 packages/contracts   Zod schemas shared by every layer (REST, MCP, events, errors)
```

Read it top-down: an edge receives a request, validates it with a contract, calls one core use case, and returns. The use case loads data through `db`, decides with pure `domain` functions, writes the result plus outbox rows in one transaction, and the worker later calls providers through `adapters`.

## 2. Folder map

```
apps/
  api/src/
    routes/<feature>.ts        one router per feature (cart.ts, orders.ts, merchant-orders.ts)
    webhooks/<provider>.ts      stripe.ts, square.ts, uber-direct.ts, doordash-drive.ts, twilio.ts
    middleware/                 auth.ts, rate-limit.ts, idempotency.ts, errors.ts
    container.ts                composition root: picks real or mock adapters
    server.ts                   starts Hono
  mcp/src/
    tools/<tool_name>.ts        one file per MCP tool (search_restaurants.ts …), each ≤ 150 lines, built with defineTool
    tools/index.ts              TOOLS list (+ defineTool, registerTools)
    resources/widgets.ts        ui:// widget resources
    auth/                       optional bearer check (401 + WWW-Authenticate), Caller from token
    http/app.ts                 Hono routes: /mcp, /.well-known/oauth-protected-resource/mcp, /healthz, /readyz
    instructions.ts             server instructions text (≤ 1,500 chars, fixed text only)
    server.ts                   new McpServer per request
    container.ts  main.ts       composition root; process entry
  web/
    app/(consumer)/…            Next.js routes: /, /s/[slug], /cart, /checkout/[id], /o/[id], /account
    app/(merchant)/m/…          /m/orders, /m/menu, /m/settings, /m/finance
    app/(admin)/admin/…         /admin/stores, /admin/exceptions, /admin/capabilities
    src/features/<feature>/     components + hooks for one feature (checkout/, order-board/, menu-editor/)
  widgets/src/<widget>/         restaurant-list, menu, cart, checkout-card, order-tracker
  worker/src/
    jobs/<job>.ts               outbox-dispatch.ts, accept-deadline.ts, reconcile-payments.ts …
    schedule.ts                 cron table
packages/
  contracts/src/<feature>.ts    Zod: cart.ts, quote.ts, order.ts …; errors.ts; events.ts
  domain/src/
    money/  tax/  pricing/  quote/  state/      pure functions + tests beside them
    clock/  property/                         Clock interface + fixedClock; seeded generator for property tests
  core/src/<feature>/           cart/addItem.ts, quote/createQuote.ts, orders/acceptOrder.ts …
  db/
    migrations/NNNN_*.sql       forward-only SQL; 0001–0008 generated from specs/01 by scripts/extract-ddl.mjs,
                                0009+ hand-written (roles + RLS, triggers, public_catalog view)
    src/migrate/                runner: checksums, advisory lock, one transaction per file
    src/rls/withActor.ts        transaction + SET LOCAL actor context (the only way app code reaches tables)
    src/schema/generated/       Drizzle types pulled from the migrated DB (pnpm db:pull; CI fails on drift)
    src/seed/                   pnpm db:seed --profile=dev
    test/                       integration tests on real Postgres (RT-021 cross-tenant, triggers, invariants)
  adapters/src/
    <kind>/port.ts              PaymentsAdapter, DeliveryAdapter, PosAdapter, Notifier, Geocoder
    <kind>/<provider>.ts        stripe.ts, uber-direct.ts, doordash-drive.ts, square.ts, mock.ts
  auth/  ui/  i18n/  observability/  testing/
```

Rule of thumb: **to find code, follow the feature name.** "Accept an order" lives in `core/src/orders/acceptOrder.ts`, its route in `api/src/routes/merchant-orders.ts`, its button in `web/src/features/order-board/`, its contract in `contracts/src/order.ts`, its state rule in `domain/src/state/orderTransitions.ts`. Every state machine is a table in `domain/src/state/` built with `defineMachine`; a new state or edge must also be added to the hand-written spec table in `machines.table.test.ts`.

## 3. Who may import whom

| Package | May import | Must not import |
|---|---|---|
| `domain` | nothing (no packages, no Node built-ins, no clock, no network) | everything else |
| `contracts` | `zod` | all `@maple/*` |
| `db` | `contracts`, Drizzle, pg | `core`, `adapters`, apps |
| `adapters` | `contracts`, `domain` (types), provider SDKs, `observability` | `core`, `db`, apps |
| `core` | `domain`, `contracts`, `db`, `adapters` (port **types** only), `observability` | provider SDKs, apps |
| `auth`, `observability`, `i18n` | `contracts` | `core`, `db`, apps |
| `ui` | `i18n` | `core`, `db`, `adapters` |
| `testing` | anything (tests only) | — (never imported by runtime code) |
| apps | `core`, `contracts`, `auth`, `observability`, `i18n`, `ui`; `adapters` and `db` **only** in `container.ts` | another app |

Why: business rules stay in two places (`domain`, `core`) so they are tested once and shared by REST, MCP and web; providers can be swapped or mocked without touching rules.

### 3.1 Module boundaries (so one feature cannot break another)

Inside a package, each top-level folder of `src/` is a **module** (`domain/src/tax`, `core/src/cart`, `core/src/payments`, …); in apps, each folder of `src/features/` is one. Files directly in `src/` (`index.ts`, `errors.ts`) are shared by all modules.

| Rule | Why | Enforced by |
|---|---|---|
| A module is used only through its `index.ts`. Importing `../cart/internal.ts` from `checkout` fails. | A module can rewrite its internals without breaking anyone | `check:arch` |
| No cycles between modules (`cart → checkout → cart` fails) | Cycles make two modules one; neither can change or be removed alone | `check:arch` |
| Modules that react to something another module did listen to an **event** (outbox) instead of being called. Example: `payments` emits `order.accepted.captured`; `fulfillment` dispatches a courier. | If `fulfillment` is broken or switched off, accepting and paying still work | Review + spec 01 events |
| Each module owns its tables. Another module reads them only through the owner's `index.ts` functions. | Schema changes stay inside one module | Review (DB roles per module later) |
| Each module can be switched off with a capability (spec 09) | Remove or pause a feature in production without a deploy | Review |

**Removing a feature:** turn its capability off → delete its module folders (`core/src/<m>`, `web/src/features/<m>`, tools/routes that call it) → `pnpm check`. Anything that still imports it fails the type check and names the file, so nothing breaks silently.

**Fault isolation at runtime:** each worker job type runs in its own queue with its own retry budget, and each provider adapter has its own circuit breaker. A courier outage stops dispatch only; pickup, menus, the merchant board and MCP keep working.

## 4. Size and shape rules

| Rule | Limit | Enforced by |
|---|---|---|
| Lines per source file (`.ts`, `.tsx`, `.mjs`) | **300** (blank lines and comments excluded); tests 500 | `check:arch` + ESLint `max-lines` |
| Lines per function | 80 | ESLint `max-lines-per-function` |
| One exported use case / tool / route group / job per file | — | review |
| Generated files (OpenAPI, migrations snapshots) | exempt, must live under `generated/` or `migrations/` | `check:arch` |

When a file nears the limit, split by responsibility (types, validation, calculation, persistence), never into `utils2.ts`. Folders named `utils`, `helpers`, `misc` or `common` are not allowed; name the thing.

## 5. Naming

- Files: `camelCase.ts` for a function or use case (`priceOrder.ts`), `kebab-case.ts` for routes, jobs and tools that mirror external names (`search_restaurants.ts` keeps the MCP tool name).
- Tests: `*.test.ts` beside the code. Golden tests name the spec (`// 04 §3.2`).
- Exports: named only, no default exports (Next.js pages excepted).
- Money: `…Cents` suffix, `bigint` in `domain`, `number` (safe integer) only at JSON edges via `contracts/money.ts`.

## 6. Adding a feature (the recipe)

1. Contract: add Zod schemas in `contracts/src/<feature>.ts`.
2. Rule: add pure logic + tests in `domain/src/…` if there is a rule.
3. Use case: `core/src/<feature>/<action>.ts` — load, decide with domain, write + outbox in one transaction.
4. Edge: route in `api`, tool in `mcp`, page or component in `web/src/features/<feature>/`.
5. Side effects: worker job in `worker/src/jobs/` calling an adapter port with an effect key.
6. Run `pnpm check` (types, lint, architecture, tests).

### 6.1 Changing the database

1. Change the SQL in `specs/01-domain-model.md` §3 first (01 wins), with a decision-log entry if it is a deviation.
2. Add a **new** migration file (`NNNN_<what>.sql`). Never edit an applied one: the runner refuses changed checksums.
3. Every new table: RLS policy in the same migration, a row in the two-tenant fixture (`packages/db/test/fixtures/tenantFixture.ts`) so RT-021 covers it, and grants for `app_rw`/`app_system`.
4. `pnpm db:pull` to refresh the Drizzle types; commit them (CI re-pulls and fails on any diff).
5. `pnpm test:int`.

## 7. Commands

```bash
pnpm install
pnpm check          # typecheck + lint + check:arch + test (what CI runs)
pnpm test           # all unit tests
pnpm check:arch     # import rules and file sizes only
docker compose up -d   # Postgres+PostGIS, Redis, Mailpit for integration work
pnpm db:migrate && pnpm db:seed   # local database (DATABASE_URL)
pnpm test:int       # db integration tests (fresh database per test file)
pnpm db:pull        # refresh Drizzle types from the migrations
pnpm --filter @maple/app-mcp dev       # MCP server on :4100/mcp
pnpm --filter @maple/app-mcp test:mcp  # MCP Inspector CLI smoke (tools/list)
```
