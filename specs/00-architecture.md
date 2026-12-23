# 00 — Architecture, Stack and Decisions (ADRs)

> Status: **Approved for build** · Owner: Tech lead · Supersedes V4.0 PDF ch. 05, 30–32
> Read with: `01-domain-model.md` (data + state machines), `AGENTS.md` (how to work)

## 1. System in one picture

```
 ┌───────────── Demand channels ──────────────┐
 │ ChatGPT app   Claude connector   Other MCP │   Web (PWA)   Native app (P2)
 └──────┬───────────────┬───────────────┬─────┘      │
        │  MCP over Streamable HTTP + OAuth 2.1       │ HTTPS + session cookie
        ▼                                            ▼
 ┌──────────────┐                           ┌─────────────────┐
 │  apps/mcp    │                           │  apps/web       │  Next.js: consumer, checkout,
 │  MCP server  │                           │  (Next.js)      │  tracking, merchant, admin
 │  + UI widgets│                           └────────┬────────┘
 └──────┬───────┘                                    │ typed client (contracts)
        │ in-process call to application services   ▼
        │                                   ┌─────────────────┐
        └──────────────────────────────────►│  apps/api       │  REST /v1 (OpenAPI 3.1)
                                            │  (Hono on Node) │  webhooks /v1/webhooks/*
                                            └────────┬────────┘
                                                     │
                         packages/core  (application services: authz → domain → repo → outbox)
                         packages/domain (pure logic: pricing, tax, state machines — no I/O)
                                                     │
            ┌──────────────────────┬─────────────────┼──────────────────┬──────────────────┐
            ▼                      ▼                 ▼                  ▼                  ▼
     PostgreSQL 16 + PostGIS   pg-boss queue    Redis (rate limit,   apps/worker        Object storage
     (source of truth, RLS)    (in Postgres)    short caches)        (outbox, sync,     (menu images,
                                                                     polling, recon)     proofs)
                                                     │
                              packages/adapters ─────┴──────────────────────────────────────
                              psp/stripe · pos/{direct,square,clover,deliverect,stream,mock}
                              delivery/{uber-direct,doordash-drive,merchant,mock}
                              maps/google · notify/{twilio,postmark,webpush} · auth/<provider>
```

**Key rule:** MCP, REST and the web app are three *front doors* to **one** application-service layer (`packages/core`). Business rules never live in a front door. Every front door passes an authenticated `Actor` into `core`; `core` enforces authorization, validation, idempotency, state transitions and writes the outbox in the same DB transaction.

## 2. Monorepo layout

```
/
├─ AGENTS.md  CLAUDE.md  PRD.md  specs/  tasks/
├─ apps/
│  ├─ web/            Next.js (App Router). Route groups:
│  │                  (consumer) /, /s/[storeSlug], /cart, /checkout/[checkoutId], /o/[orderId],
│  │                  /account/*  ·  (merchant) /m/*  ·  (admin) /admin/*  ·  /legal/*
│  ├─ api/            Hono REST server: /v1/*, /v1/webhooks/{stripe,pos/:provider,delivery/:provider}
│  ├─ mcp/            MCP server (official TS SDK v2, Hono adapter, Streamable HTTP at /mcp) + OAuth resource metadata
│  ├─ widgets/        MCP Apps UI widgets (Vite → single-file HTML bundles served as ui:// resources)
│  └─ worker/         pg-boss consumers: outbox dispatcher, POS sync, delivery poller,
│                     accept-deadline timer, reconciliation, notifications, retention purge
├─ packages/
│  ├─ contracts/      Zod schemas = single source for REST bodies, MCP tool I/O, web forms, events
│  ├─ domain/         Pure functions + state machines (100% unit-tested, no I/O, no Date.now())
│  ├─ core/           Application services (use cases). Only place that opens DB transactions.
│  ├─ db/             Drizzle schema, SQL migrations, RLS policies, seed data
│  ├─ adapters/       Provider adapters behind interfaces (see §6); each has a `mock` twin
│  ├─ auth/           Token verification, Actor resolution, scopes, step-up checks
│  ├─ ui/             Design system (tokens, components) shared by web + widgets
│  ├─ i18n/           Message catalogs: en-CA, fr-CA, zh-Hans (ICU MessageFormat)
│  ├─ observability/  Logger (PII redaction), tracing (OpenTelemetry), metrics
│  └─ testing/        Factories, fixtures, fake clock, provider simulators, e2e helpers
├─ infra/             IaC (Terraform or SST), Dockerfiles, env templates
└─ .github/workflows  CI: typecheck, lint, unit, integration (Postgres container), e2e, security scans
```

## 3. Stack (pinned choices)

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript strict (`"strict": true, "noUncheckedIndexedAccess": true`), Node 24 LTS | One language end-to-end; agents are strongest here |
| Package mgr / build | pnpm workspaces + Turborepo | Fast, cache-friendly CI |
| Web | Next.js (latest stable, App Router, RSC), React, Tailwind CSS v4, Radix primitives (shadcn/ui style), Framer Motion (sparingly) | Fast to build polished UI; PWA-capable |
| API | Hono + `@hono/zod-openapi` on `@hono/node-server` | OpenAPI 3.1 generated from Zod contracts |
| MCP | Official TypeScript SDK **v2** (`@modelcontextprotocol/server` + `@modelcontextprotocol/express` + `@modelcontextprotocol/node`; `createMcpHandler` per request, stateless Streamable HTTP, `requireBearerAuth`) + `@modelcontextprotocol/ext-apps` for UI resources. Do **not** use v1 `@modelcontextprotocol/sdk` imports. Zod 4 (`zod/v4`). | Official SDK; works in ChatGPT, Claude and other MCP hosts |
| Validation | Zod 4 | Shared runtime + static types |
| DB | PostgreSQL 16 + PostGIS, Drizzle ORM, hand-reviewed SQL migrations | Relational integrity, RLS, geo queries |
| Queue / jobs | pg-boss (Postgres-backed) | Transactional outbox in same DB; no extra infra |
| Cache / rate limits | Redis (Upstash or ElastiCache) | Token buckets, short-lived caches |
| Payments | Stripe Connect, **Accounts v2**, **direct charges**, Checkout Sessions (embedded) + Payment Element; API version pinned `2026-09-30.endive` (confirm latest at build time) | Restaurant = merchant of record; platform takes `application_fee_amount` |
| Maps | Google Maps Platform (Places Autocomplete, Geocoding, Routes) | Best Canadian address quality; one vendor |
| Delivery | Uber Direct + DoorDash Drive (both behind one adapter); merchant self-delivery | Rent the fleet, don't build it (ADR-004) |
| POS | Direct (our tablet app) → Square → Clover → aggregator (Deliverect/Stream/Otter) | Self-serve APIs first, partnerships in parallel (ADR-005) |
| Auth | Managed OAuth 2.1 provider with documented MCP support (CIMD + DCR, PKCE S256, resource indicators). Default: **WorkOS AuthKit**; acceptable: Stytch, Auth0, or self-hosted Better Auth OIDC provider | OAuth is the riskiest code to hand-roll (ADR-006) |
| Notifications | Twilio (SMS, voice call to restaurant on missed orders), Postmark (email), Web Push | Reliable, Canadian numbers |
| Observability | OpenTelemetry → Grafana Cloud or Datadog; Sentry for errors; structured JSON logs with redaction | Trace a tool call → order → provider call |
| Hosting | Web: Vercel for build week + Ontario pilot (functions `iad1`, no PII persisted, cross-border processing disclosed in privacy policy); move to a Next.js standalone container on Fly `yyz` before any Quebec user (Law 25) — see `13` OPS-D03. api/mcp/worker: containers on Fly.io (`yyz` Toronto) or AWS ECS (`ca-central-1`). Postgres: AWS `ca-central-1` (RDS, Supabase or Neon). | Canadian data residency for PII by default |
| Secrets | Cloud secret manager (Doppler / AWS Secrets Manager / Fly secrets). Never in repo, never in MCP responses. | |

## 4. Environments

| Env | Purpose | Providers |
|---|---|---|
| `local` | Dev on laptop. `docker compose up` gives Postgres+PostGIS, Redis, Mailpit, Stripe CLI listener | All adapters = `mock` by default; flip per adapter via env |
| `ci` | Ephemeral | mocks + Stripe **sandbox** (dedicated CI sandbox) |
| `staging` | Public HTTPS, used by ChatGPT developer mode + Claude custom connector + reviewers | Stripe sandbox, Square sandbox, Uber Direct / DoorDash Drive sandbox, real maps |
| `production` | Live | Live keys, per-capability switches all **off** until enabled (see `09-admin-ops.md` capabilities) |

Domains (placeholders until brand is final): `maple.example` → replace. Required hostnames: `www.`, `api.`, `mcp.`, `auth.`, `merchant.` (alias of web `/m`), `admin.`, `img.` (menu images via CDN), `track.` (short tracking links), `status.` (status page). Full table: `13-ops-deploy.md`.

## 5. Request lifecycle (all front doors)

1. **Authenticate** → `Actor { kind: 'anonymous'|'customer'|'guest'|'merchant_user'|'admin'|'system'|'provider', userId?, guestCartIds?, merchantIds?, roles[], scopes[], channel, clientId? }`.
2. **Rate-limit** by actor + IP + tool/operation (see `10-security-privacy-compliance.md` §4.5, SEC-070).
3. **Validate** input with the Zod contract (reject unknown keys; bounds on every number/string/array).
4. **Idempotency** (writes): `Idempotency-Key` header (REST) or `idempotency_key` arg (MCP, server-generated if the host does not supply one — see `06-mcp-agent-channel.md` §5). Same key + same request hash → replay stored response; same key + different hash → `409 IDEMPOTENCY_CONFLICT`.
5. **Open transaction** → `SET LOCAL app.user_id/app.merchant_ids/app.role` for RLS → load aggregate `FOR UPDATE` → check `version`/`revision` → apply pure domain transition → persist → append `order_events`/`audit_log` → insert `outbox` rows → commit.
6. **After commit**: worker dispatches outbox (provider calls, notifications) **at-least-once**, every external call carries a stable *effect key* so providers de-duplicate.
7. **Respond** with the canonical envelope `{ request_id, data }` or `{ request_id, error: { code, message, retryable, details? } }`.

## 6. Adapter interfaces (ports)

Every external dependency is an interface in `packages/adapters/<kind>/port.ts` with a `mock` implementation used by default in `local`/`ci`. Adapters **never** import from `core`; they receive plain DTOs and return plain DTOs or typed errors (`ProviderUnavailable`, `ProviderRejected`, `ProviderUnknownOutcome`, `RateLimited`, `Unsupported`).

```ts
// POS / order-injection
interface PosAdapter {
  capabilities(): Set<'READ_CATALOG'|'AVAILABILITY'|'VALIDATE_ORDER'|'WRITE_ORDER'|'LOOKUP_ORDER'|'CANCEL_ORDER'|'STATUS_EVENTS'>;
  fetchCatalog(conn: PosConnectionRef, cursor?: string): Promise<CatalogPage>;          // READ_CATALOG
  fetchAvailability(conn: PosConnectionRef): Promise<AvailabilitySnapshot>;              // AVAILABILITY
  submitOrder(conn: PosConnectionRef, order: PosOrderDTO, effectKey: string): Promise<PosSubmitResult>; // WRITE_ORDER
  lookupOrder(conn: PosConnectionRef, effectKey: string): Promise<PosOrderStatus | null>; // LOOKUP_ORDER
  cancelOrder(conn: PosConnectionRef, externalOrderId: string, reason: string): Promise<void>;
  verifyWebhook(rawBody: Buffer, headers: Headers): PosWebhookEvent;                     // throws on bad sig
}

// Last-mile delivery
interface DeliveryAdapter {
  quote(req: DeliveryQuoteReq): Promise<DeliveryQuote>;                  // CAD cents, pickup/dropoff ETA, expires_at
  create(req: DeliveryCreateReq, effectKey: string): Promise<DeliveryRef>; // uses external_delivery_id = effectKey
  get(ref: DeliveryRef): Promise<DeliveryStatus>;
  cancel(ref: DeliveryRef, reason: string): Promise<CancelResult>;       // may incur fee depending on state
  verifyWebhook(rawBody: Buffer, headers: Headers): DeliveryWebhookEvent;
}

// Payments (Stripe only in v1, but keep the seam). Authoritative: packages/adapters/src/payments/types.ts
interface PaymentsAdapter {
  readonly provider: 'stripe' | 'mock';
  readonly publishableKey: string | null;
  createConnectedAccount(input, idempotencyKey): Promise<{ accountId: string }>;   // Accounts v2
  accountReadiness(accountId): Promise<AccountReadiness>;
  createAccountSession(accountId, components): Promise<{ clientSecret: string }>; // Connect embedded components
  registerPaymentMethodDomain(accountId, domain, idempotencyKey): Promise<{ enabled: boolean }>;
  createCheckoutSession(req, idempotencyKey): Promise<CheckoutSessionResult>;     // ui_mode 'elements', manual capture
  retrieveCheckoutSession(sessionId, accountId): Promise<CheckoutSessionState>;
  expireCheckoutSession(sessionId, accountId): Promise<{ status }>;              // "complete" instead of an error if already paid
  retrievePaymentIntent(id, accountId): Promise<PaymentIntentState>;
  capture(req, idempotencyKey): Promise<PaymentIntentState>;
  cancelAuthorization(req, idempotencyKey): Promise<PaymentIntentState>;
  refund(req, idempotencyKey): Promise<RefundResult>;
  listRefunds(paymentIntentId, accountId): Promise<RefundResult[]>;               // match an UNKNOWN refund by metadata
  refundApplicationFee(req, idempotencyKey): Promise<{ id: string }>;
  retrieveDispute(disputeId, accountId): Promise<DisputeState>;
  verifyWebhook(rawBody: string, signature: string): VerifiedPaymentEvent;        // snapshot destination
  verifyThinEvent(rawBody: string, signature: string): VerifiedThinEvent;         // thin v2 destination
}
```

## 7. Architecture Decision Records

Each ADR: decision · why · consequences · revisit when.

**ADR-001 — Web-first PWA + agent channels; native apps are P2.**
Distribution is the AI assistant, and checkout happens on a link. A PWA needs no app-store review, works from a ChatGPT/Claude link on any phone, and supports Apple Pay/Google Pay in the browser. Native iOS/Android (Expo/React Native sharing `packages/contracts` and `packages/ui` tokens) only after repeat-order data justifies it. *Revisit* when >30% of orders are repeat orders from returning web users.

**ADR-002 — One MCP server for every agent host.**
The same `/mcp` endpoint serves ChatGPT, Claude and any MCP client. Interactive UI uses the open **MCP Apps** standard (`ui://` resources, `text/html;profile=mcp-app`); ChatGPT-only extras (`window.openai.*`) are progressive enhancements. Every tool result also carries plain-text `content` so text-only hosts work. *Revisit* if a host requires a different protocol (e.g., a commerce protocol for native in-chat payment — see ADR-008).

**ADR-003 — Restaurant is merchant of record (Stripe Connect direct charges).**
Charges are created on the restaurant's connected account (Accounts v2, `configuration.merchant`, `dashboard: "full"`, `fees_collector: "stripe"`, `losses_collector: "stripe"`). The platform collects its revenue via `application_fee_amount`. The platform never holds food money. This mirrors the "restaurant keeps 100% of menu price" promise and keeps us out of money-transmission scope as much as possible (legal to confirm RPAA position — see `10-security-privacy-compliance.md`). Card-processing fees are paid by the restaurant (≈2.9% + $0.30 on Stripe CA standard pricing — verify contract).

**ADR-004 — Rent the fleet: Uber Direct + DoorDash Drive behind one adapter; merchant self-delivery supported; own courier network deferred (P3).**
We cannot out-build Uber's logistics; we can out-price its marketplace. Delivery is fulfilled by on-demand couriers through white-label delivery APIs, quoted live and passed through at cost. The platform is the delivery-API customer; it recovers the courier cost through `application_fee_amount` (delivery cost + tip + service fee) — see `04-payments-stripe.md` §4. A platform-owned courier network (V4.0 ch. 72–90) is postponed: Ontario's Digital Platform Workers' Rights Act and BC app-worker rules add payroll-like obligations that a 1-week team cannot carry.

**ADR-005 — POS strategy: Direct first, Square next, aggregators in parallel.**
P0 works with *no POS integration*: restaurants receive orders on our merchant tablet web app (sound + push + auto-print via browser print / Star CloudPRNT P1) and an automated phone call if not accepted. Square is the first real POS adapter because its OAuth + Catalog + Orders APIs are self-serve with a sandbox. Clover second (open app market). Toast, Lightspeed, TouchBistro via partner programs or an aggregator (Deliverect / Stream / Otter) — business development starts day 1 because approvals take weeks. **Quebec exception:** Revenu Québec mandatory billing requires every restaurant bill to come from a certified SRM/WEB-SRM, so Quebec stores must use POS injection (`order_source = 'POS'` with an SRM-certified POS); DIRECT mode is blocked for `province = 'QC'`. Quebec launches after Ontario (P2).

**ADR-006 — Managed OAuth 2.1 provider.**
MCP hosts require OAuth 2.1 with PKCE, protected-resource metadata (RFC 9728), authorization-server metadata (RFC 8414), resource indicators (RFC 8707) and client registration via Client ID Metadata Documents and/or Dynamic Client Registration. Hand-rolling this in a week is the single biggest security risk, so use a provider with documented MCP support. Our consumer accounts (email/phone OTP, Sign in with Apple/Google) live in the same provider so a ChatGPT-linked account and a web account are the same `user_id`.

**ADR-007 — Authorize at checkout, capture on restaurant acceptance.**
Deviation from V4.0 (which captured first). Checkout Session uses `payment_intent_data.capture_method = "manual"`. On merchant acceptance → capture. On reject / accept-timeout / customer cancel before acceptance → cancel the authorization (no refund, no lost processing fee for the restaurant). Card authorizations remain valid ≥ 7 days online, far longer than any order. Wallets that do not support manual capture are hidden by Stripe automatically.

**ADR-008 — Checkout channels, in order.**
P0 *Link-out checkout*: the agent returns a one-time checkout link to our page (Apple Pay / Google Pay / Link / card in one screen). P1 *Express re-order*: a signed-in customer with a saved wallet confirms on the same page with one tap. P2 *In-chat native checkout* (OpenAI's commerce/checkout protocol, Google UCP, Claude equivalents) only after the platform approves us; built behind the same `Checkout` aggregate so it is "just another payment surface". The model never sees card data and never triggers a charge without an explicit human confirmation on a surface we control or the host certifies.

**ADR-009 — Postgres is the only source of truth; outbox for every side effect.**
No dual writes. Every provider call (POS submit, capture, refund, delivery create/cancel, notifications) is an outbox job with a deterministic effect key derived from the aggregate id + action + attempt-generation. Unknown outcomes are *queried*, never blindly retried.

**ADR-010 — Integer cents, CAD only, per-line rounding.**
All money is `bigint` cents. No floats anywhere (lint rule bans `parseFloat`/`Number()` on money fields). Tax rounds per line, half-up, to the cent (finance to confirm; isolated in `domain/tax.ts`).

**ADR-011 — Scope cut from V4.0 (see PRD §14 for the full mapping).**
Kept the good bones (separate payment/fulfillment/refund state dimensions, immutable quote snapshots, idempotency, outbox, fail-closed capability switches, merchant-of-record direct charges, never-auto-refund-on-unknown). Deferred: own courier network, dine-in reservations & physical tables, location-authority leases, item-identity quarantine, cryptographically signed release evidence, central AI auto-remediation, multi-version migration chains. These are post-PMF concerns.

## 8. Non-functional targets

| Metric | Target (pilot) |
|---|---|
| MCP tool latency (p95, excluding provider calls) | ≤ 400 ms; `search_restaurants` ≤ 700 ms |
| REST core endpoints (p95) | ≤ 300 ms |
| Checkout page LCP on 4G mid-range phone | ≤ 2.0 s; INP ≤ 200 ms |
| Availability (api, mcp, web) | 99.9% monthly |
| RPO / RTO | ≤ 5 min (PITR) / ≤ 1 h |
| Order-to-kitchen (payment authorized → merchant notified) | p95 ≤ 5 s |
| Webhook processing lag | p95 ≤ 10 s |
| Accessibility | WCAG 2.2 AA (AODA) |
