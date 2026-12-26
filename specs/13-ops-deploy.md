# 13 — Infrastructure, Deploy & Operations

> Status: **Approved for build** · Owner: Platform engineer (on-call lead)
> Supersedes V4.0 ch. 70–79, 111, 143 (release evidence, signed manifests, multi-region fantasies)
> Depends on: `00` §3–4 (stack, environments, hostnames, NFRs), `09` §3 (capabilities) and §10 (business alerts), `10` (security controls), `12` (test gates)

## 1. Decisions (build week defaults)

| # | Decision | Default | Fallback / trigger to change |
|---|---|---|---|
| OPS-D01 | Compute for `apps/api`, `apps/mcp`, `apps/worker` | **Fly.io, region `yyz` (Toronto)**, Docker images, ≥ 2 machines each | AWS ECS Fargate `ca-central-1` if DB round-trip p95 > 15 ms or compliance asks for single-provider AWS |
| OPS-D02 | Postgres 16 + PostGIS | **Supabase (Pro), region `ca-central-1`**, PITR add-on (7 days). We use it as plain Postgres only. | AWS RDS `ca-central-1` (same SQL; migrate via logical replication) |
| OPS-D03 | Web (`apps/web`, consumer + merchant + admin) and widgets build | **Vercel** (Pro), functions region `iad1`; no PII persisted on Vercel; SSR fetches from `api.<domain>` | Next.js `output: 'standalone'` container on Fly `yyz` if counsel requires Canada-only processing (PRIV-006, *legal to confirm*) |
| OPS-D04 | Redis | Upstash Redis on Fly (`yyz`) | ElastiCache `ca-central-1` |
| OPS-D05 | Object storage, KMS | AWS S3 + KMS `ca-central-1`; images via CDN at `img.<domain>` | — |
| OPS-D06 | DNS, TLS, WAF | Cloudflare (proxied for `api.`, `mcp.`, `img.`, `track.`); Vercel-managed for `www.`, `merchant.`, `admin.` | — |
| OPS-D07 | Auth | WorkOS AuthKit on custom domain `auth.<domain>` (`00` ADR-006) | Stytch / Auth0 |
| OPS-D08 | CI/CD | GitHub Actions + GitHub Environments (`staging`, `production`) with required reviewers | — |
| OPS-D09 | IaC | OpenTofu in `infra/` for Cloudflare, AWS (S3, KMS, IAM), Supabase project settings; `fly.toml` per app; `vercel.json` | — |
| OPS-D10 | Observability | OpenTelemetry SDK → Grafana Cloud (traces, metrics, logs); Sentry (errors, release health); Better Stack (uptime + status page) | Datadog |

Supabase-specific hardening (must do on project creation):
- **Disable the Data API (PostgREST/GraphQL)** or remove `public` from exposed schemas; we never ship the anon key. All access goes through our API with our DB roles.
- Do not use Supabase Auth, Storage or Realtime (one auth system, one storage, our own SSE).
- Two connection strings: `DATABASE_URL` = Supavisor **transaction** pooler (app traffic; `prepare: false` in postgres-js; RLS context via `SET LOCAL` inside each transaction works in transaction mode); `DATABASE_URL_DIRECT` = direct/session connection (migrations, pg-boss, `LISTEN/NOTIFY`).
- Roles created by migration: `app_rw` (RLS enforced), `app_system` (its own policy on every table, not BYPASSRLS; used only by worker system jobs and admin paths per `01` §3), `app_migrator` (DDL), `app_readonly` (BI). Passwords in secret manager, rotated 90 d. Hosted api, mcp and worker refuse to serve on a superuser, a BYPASSRLS login, the tables' owner or a login of the wrong group, and don't start without `DATABASE_URL` / `WORKER_DATABASE_URL` (RT-021).

## 2. Hostnames & routing (`<domain>` placeholder)

| Host | Target | Notes |
|---|---|---|
| `www.<domain>` | Vercel `apps/web` | Consumer PWA, checkout `/c/*`, tracking `/o/*`, legal. Apple Pay domain association served at `/.well-known/apple-developer-merchantid-domain-association` (Stripe-managed via Payment Method Domains) |
| `merchant.<domain>` | Vercel `apps/web` (merchant route group) | Separate cookie scope |
| `admin.<domain>` | Vercel `apps/web` (admin route group) | `SameSite=Strict`, optional IP allow-list (`09` §1) |
| `api.<domain>` | Fly `maple-api` | REST `/v1/*`, webhooks `/v1/webhooks/{stripe,stripe-connect,square,uber-direct,doordash,twilio,authkit}`, SSE |
| `mcp.<domain>` | Fly `maple-mcp` | `POST /mcp` (Streamable HTTP, stateless), `/.well-known/oauth-protected-resource`, `/.well-known/openai-apps-challenge`, widget assets |
| `auth.<domain>` | WorkOS AuthKit custom domain | OAuth 2.1 AS metadata at `/.well-known/oauth-authorization-server` |
| `track.<domain>` | Cloudflare redirect rule → `www.<domain>/o/{code}` | Short links in SMS |
| `img.<domain>` | Cloudflare → S3 public-images bucket | Immutable, content-hashed keys, `Cache-Control: public, max-age=31536000, immutable` |

Cloudflare rules (critical for agent traffic):
- **No JS challenge / Bot Fight Mode / "Under attack" on `mcp.` and `api.`** — ChatGPT/Claude backends and webhook senders cannot solve challenges. Protect with rate limits (`10` SEC-070), WAF managed rules in *log* first, then *block* only for clear exploits.
- Do not IP-allow-list AI hosts (egress ranges change); authenticate with OAuth instead.
- Disable response buffering for SSE paths (`/v1/orders/*/stream`, `/v1/merchant/stores/*/events`); proxied idle timeout is 100 s → server heartbeat every 15 s.
- Webhook paths: skip WAF body inspection that could alter raw bodies (signature verification needs exact bytes).

## 3. Environments & configuration

| Env | Data | Stripe | POS / delivery | Auth | Who uses it |
|---|---|---|---|---|---|
| `local` | Docker Postgres+PostGIS, Redis, Mailpit; `pnpm db:seed --profile=dev` | CLI sandbox (`stripe listen`) | `mock` | AuthKit dev env or local mock issuer | Engineers / agents |
| `ci` | Testcontainers per job | dedicated CI sandbox (`rk_` keys) | `mock` + recorded fixtures | mock issuer | GitHub Actions |
| `staging` | Supabase `maple-staging` (ca-central-1), seed `e2e` + `review` profiles | staging sandbox | Square sandbox, Uber Direct + DoorDash Drive sandboxes, `mock` fallback | AuthKit staging env | Team, ChatGPT developer mode, Claude custom connector, host reviewers |
| `production` | Supabase `maple-prod` | live (`rk_live_` restricted keys) | live as approved; capabilities OFF until enabled | AuthKit production env | Customers, merchants |

Rules: no production data in lower environments (ever); staging customers are seed or team accounts; production keys exist only in the production secret scope; `livemode` columns (`01`) must match the environment (worker asserts on boot and on every Stripe event).

### 3.1 Environment variables (validated at boot by `packages/core/config.ts` Zod schema — process exits on missing/invalid)

| Variable | Apps | Notes |
|---|---|---|
| `APP_ENV` | all | `local|ci|staging|production` |
| `PUBLIC_WEB_URL`, `PUBLIC_API_URL`, `PUBLIC_MCP_URL`, `PUBLIC_AUTH_URL` | all | `https://www.<domain>` etc. |
| `DATABASE_URL`, `DATABASE_URL_DIRECT` | api, mcp, worker | see §1 |
| `REDIS_URL` | api, mcp, worker | |
| `PII_KMS_KEY_ARN`, `HMAC_PEPPER_SECRET_REF` | api, mcp, worker | envelope encryption (`10` SEC-022) |
| `AWS_ROLE_ARN` | api, mcp, worker | Fly machine OIDC → AWS STS (no static AWS keys) |
| `STRIPE_API_KEY` | api (`rk_` checkout+read), worker (`rk_` capture/refund/void) | different restricted keys per app (`10` SEC-042) |
| `STRIPE_API_VERSION` | api, worker | `2026-09-30.endive` (pinned; confirm at build time) |
| `STRIPE_WEBHOOK_SECRET_PLATFORM`, `STRIPE_WEBHOOK_SECRET_CONNECT` | api | one per endpoint (`04` §5) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | web | |
| `AUTH_ISSUER`, `AUTH_JWKS_URL`, `AUTH_CLIENT_ID`, `AUTH_API_KEY` | api, mcp, web | AuthKit |
| `MCP_RESOURCE_URL` | mcp | `https://mcp.<domain>/mcp` — must equal token `aud` (`10` SEC-010) |
| `OPENAI_APPS_CHALLENGE_TOKEN` | mcp | served at `/.well-known/openai-apps-challenge` |
| `GOOGLE_MAPS_API_KEY` / `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` (later) | api, mcp, worker / web | server key restricted to the Geocoding API and our server IPs; set a daily quota in Google Cloud too; browser key HTTP-referrer restricted to `www.<domain>/*` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY`, `TWILIO_API_SECRET`, `TWILIO_FROM_CA` | worker | Canadian long code / toll-free verified |
| `POSTMARK_SERVER_TOKEN`, `MAIL_FROM` | worker | SPF, DKIM, DMARC `p=quarantine` on `<domain>` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | api (public key only), worker (all three or none) | P-256 pair, how to make one: `.env.example`. A new pair ends every sign-up: people tap again |
| `ADAPTER_POS`, `ADAPTER_DELIVERY` | api, worker | `mock|square|clover|…`, `mock|uber_direct|doordash_drive|multi` |
| `UBER_DIRECT_CLIENT_ID/SECRET/CUSTOMER_ID`, `DOORDASH_DEVELOPER_ID/KEY_ID/SIGNING_SECRET`, `SQUARE_APP_ID/SECRET` | api, worker | per provider docs |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_HEADERS`, `SENTRY_DSN`, `RELEASE_SHA` | all | |
| `ADMIN_IP_ALLOWLIST` | api | optional (`09` §1): comma-separated addresses and CIDR blocks, IPv4 and IPv6, that may reach `/v1/admin/*`; everyone else gets 404. Empty = no restriction; a malformed entry stops the start. The web console needs no copy: its pages read through the api, which sees the visitor's address |

Secrets live in Fly secrets (per app, per env) and Vercel encrypted env vars, sourced from one secret manager (Doppler or AWS Secrets Manager) via CI sync — never in the repo, `.env.example` lists names only (`10` SEC-081).

## 4. Runtime topology & sizing (pilot)

| App | Instances | Size | Health | Notes |
|---|---|---|---|---|
| `maple-api` | 2 (autoscale to 6 on concurrency > 50) | shared-cpu-2x, 1 GB | `GET /healthz` (process), `GET /readyz` (database answers and has the newest migration this build knows; Redis once it is used) | Graceful shutdown 30 s (drain SSE with `retry:` hint) |
| `maple-mcp` | 2 (to 6) | shared-cpu-2x, 1 GB | same | Stateless; `createMcpHandler` per request; no sticky sessions |
| `maple-worker` | 2 | shared-cpu-2x, 1 GB | `/healthz` on `WORKER_HEALTH_PORT` (no public address) + pg-boss heartbeat metric | pg-boss distributes jobs; cron-like jobs use `singletonKey` so exactly one instance runs them |
| Supabase | 1 primary | Small → Medium compute | — | PITR 7 d; connection limits: pooler 200, direct 60 |
| Redis | 1 | 256 MB | — | Only hashed identifiers, rate-limit buckets, short caches; loss is tolerable (fail-open for caches, **fail-closed for rate limits on auth OTP**) |

Worker job catalogue (owner specs in parentheses): outbox dispatcher (every 1 s poll + NOTIFY), accept-deadline timers (`08` §4.4), payment reconcile `reconcile.checkouts` every 2 min (`04` §5), delivery poller for providers without webhooks (`05`), POS catalog sync (`02`), quote/cart expiry sweeper (5 min), retention jobs (nightly, `01` §7), notification sender, daily finance reconciliation (`09` §7), grant-mirror sync (nightly, `07` §14), push-subscription cleanup (hourly), store positions looked up again before 30 days (Google terms).

## 5. CI/CD pipeline

### 5.1 Pull request (`.github/workflows/pr.yml`), target < 12 min wall time
1. `pnpm install --frozen-lockfile` (cache by lockfile hash) → `turbo run lint typecheck` (affected only).
2. Unit tests (domain, ui) with coverage gates (`12` §1).
3. Integration (Testcontainers Postgres+PostGIS, Redis), RLS suite, invariants subset.
4. MCP protocol tests + tool-descriptor snapshot diff (comment on PR when tools/annotations/schemas change).
5. Contract tests against recorded fixtures.
6. Migration checks: `drizzle-kit check`, **squawk** lint (no `ADD COLUMN … NOT NULL` without default on big tables, no non-concurrent index on existing tables, no `ALTER TYPE` rewrites), apply on a copy of the seed DB and run `down`-free forward check.
7. Playwright smoke (web checkout with Stripe sandbox, merchant accept) against a compose stack.
8. Lighthouse CI on checkout + store page; axe on smoke pages.
9. Security: gitleaks, Semgrep, Socket/Snyk dependency gate, license check (deny GPL/AGPL in shipped code).
10. Vercel preview deploy of `apps/web` pointing at **staging API** (preview origin pattern added to staging CORS allow-list; previews can't reach production).

Merge requires: all checks green, 1 human approval for `packages/domain`, `packages/core/payments*`, `packages/db/migrations`, `apps/mcp/tools*` (CODEOWNERS); agents may approve nothing.

### 5.2 Main → staging (`deploy-staging.yml`, automatic)
Until that workflow exists, the same steps by hand: `docs/runbooks/deploy.md`.
1. Build OCI images for api/mcp/worker (`infra/Dockerfile`: `node:24-trixie-slim` builder → `gcr.io/distroless/nodejs24-debian13` runtime, both by digest), tag with git SHA, push to GHCR, **cosign sign**, attach CycloneDX SBOM.
2. Run migrations (`app_migrator`, `DATABASE_URL_DIRECT`, `lock_timeout = '5s'`, `statement_timeout = '15min'`) as a one-off Fly machine.
3. `fly deploy --image <sha>` rolling for mcp, api, then worker; Vercel promote web.
   `/readyz` answers 200 with `not_working: [switches]` when a switch is on whose feature needs `ADMIN_DATABASE_URL` on the api and it is missing (`apps/api/src/systemLogin.ts`; also the error `features.off_without_system_login` in the log at start). Look at it after every deploy.
4. Post-deploy smoke (`pnpm smoke`, reads only; the scripted order comes with the staging environment): health endpoints, OAuth metadata, MCP `tools/list`, scripted order in `maple-test-kitchen` via MCP → checkout with Stripe test card → auto-accept → captured → refund; must pass within 5 min or the deploy is marked failed and the previous image restored automatically.
5. Nightly on staging: full Playwright, live sandbox contract suite, agent evals (`12` §5), chaos suite (weekly), ZAP baseline (weekly).

### 5.3 Production release (`release.yml`)
- Trigger: tag `v2026.MM.DD.N` on a commit already green on staging for ≥ 2 h (and ≥ 1 nightly for changes touching payments/MCP).
- GitHub Environment `production` requires 1 approver (2 for migrations flagged `contract`).
- Order: **expand migrations** → api + mcp rolling (max unavailable 0, health-gated) → worker → web → production read-only smoke (no money: health, OAuth metadata, `tools/list`, search in Toronto, menu read) → Sentry release marked.
- Canary: Fly deploys one machine first, waits 5 min watching error rate and p95 (auto-abort on > 2× baseline), then the rest.
- Freeze windows: no deploys Fri 16:00–Sun 23:59 ET and 11:00–13:30 / 17:00–20:30 ET (meal peaks) unless fixing a SEV1/SEV2.

### 5.4 Migrations policy (expand → migrate → contract)
1. Expand: add nullable columns / new tables / `CREATE INDEX CONCURRENTLY` (separate migration file, non-transactional).
2. Deploy code that writes both shapes and reads the new one with fallback.
3. Backfill in batches via a worker job (≤ 5k rows per batch, sleep 100 ms), idempotent, resumable.
4. Contract (drop/rename/NOT NULL) only in a later release after the previous code version is fully gone.
Every migration must be safe for the **previous** application version (rollback = redeploy old image, never `down` migrations in production).

### 5.5 Rollback
- Code: `fly deploy --image <previous-sha>` (≤ 3 min) and Vercel instant rollback (≤ 1 min).
- Behaviour: flip capabilities OFF (`09` §3) — effective ≤ 10 s (cache TTL) and immediately on money paths.
- Data: PITR restore into a **new** project, then targeted repair; never restore over production in place.

### 5.6 MCP / host release notes
- Tool descriptors are an API: changes are additive (new optional fields, new tools); renames/removals require a deprecation window. Widget URIs are versioned (`ui://maple/cart.v1.html` → `.v2`) and old versions stay served ≥ 30 days.
- After directory approval, tool name/description/schema changes may require host re-review (OpenAI/Anthropic) — *confirm current host policy before each change*; batch descriptor changes and re-run the reviewer prompt set (`06` §12) before resubmitting.
- Keep `/.well-known/openai-apps-challenge` and OAuth metadata stable across deploys (smoke test asserts).

## 6. Observability

### 6.1 Signals
- **Traces** (OTel): one trace per request/tool call; spans for DB transactions, each outbox effect, each provider call (attributes: provider, operation, effect key hash, http status, retry count — never PII). Trace context is propagated through outbox rows by storing the W3C `traceparent` in `outbox.payload._trace`.
- **Metrics** (OTel → Prometheus-compatible): RED per route/tool (`maple_http_requests_total`, `maple_mcp_tool_calls_total{tool,host,result}`, `maple_mcp_tool_latency_seconds`), business counters (`maple_orders_total{status,channel,fulfillment}`, `maple_checkout_authorizations_total{result}`, `maple_accept_latency_seconds`, `maple_delivery_exceptions_total{type}`), queue (`maple_outbox_pending_age_seconds`, `pgboss_queue_size{queue}`), provider (`maple_provider_calls_total{provider,op,result}`, circuit state).
- **Logs**: JSON, one line per event, fields `ts, level, msg, service, env, release, request_id, trace_id, actor_kind, actor_hash, route|tool, order_id?, store_id?`; redaction allow-list (`10` §6.1); 30 days hot.
- **Errors**: Sentry with `beforeSend` scrubbing, source maps uploaded per release, PII scrubbing server-side rules enabled.
- **Uptime/synthetics** (Better Stack, 1 min from Toronto + Montreal): `www` home, `api /healthz`, `mcp /.well-known/oauth-protected-resource`, MCP `tools/list` POST with no auth (expects tool list), `auth` metadata. Public status page `status.<domain>` (components: Ordering, Checkout, ChatGPT app, Claude connector, Merchant tablet).

### 6.2 SLOs (from `00` NFRs; 28-day windows; error budget policy below)

| SLO | Target | SLI |
|---|---|---|
| API availability | 99.9% | non-5xx / all for `/v1/*` excluding webhooks |
| MCP availability | 99.9% | tool calls without `INTERNAL`/5xx / all |
| MCP latency | p95 ≤ 400 ms (search ≤ 700 ms) | server-side tool latency excluding provider calls |
| Checkout authorization success | ≥ 97% of attempts that reach Stripe (excl. issuer declines) | |
| Order-to-kitchen | p95 ≤ 5 s | `order.placed` commit → first device ack |
| Webhook lag | p95 ≤ 10 s | provider event created → processed |
| Web vitals (field) | LCP p75 ≤ 2.5 s, INP p75 ≤ 200 ms on checkout | RUM via `web-vitals` → our analytics endpoint |

Error-budget policy: budget < 25% remaining → feature freeze for the affected service; only reliability work ships until recovered.

### 6.3 Infrastructure alerts (business alerts are in `09` §10; both route to the same on-call)

| Alert | Condition | Sev |
|---|---|---|
| Availability burn | 2% of 28-day budget burned in 1 h (fast) or 5% in 6 h (slow) | P1 / P2 |
| MCP latency | p95 > 800 ms for 10 min | P2 |
| 5xx spike | > 1% of requests for 5 min on api or mcp | P1 |
| Synthetic failure | 2 consecutive failures from both locations | P1 |
| DB | CPU > 80% 10 min; connections > 85% of limit; replication/PITR lag > 5 min; disk > 80% | P1/P2 |
| Queue | outbox pending age > 2 min; pg-boss failed jobs > 0 in `capture`, `void`, `refund` queues | P1 |
| Provider circuit open | Stripe any; POS/delivery provider > 5 min | P1 / P2 |
| Certificate / domain | TLS expiry < 14 d; domain expiry < 30 d; DMARC failures spike | P3 |
| Cron missed | reconcile job not run in 6 min; retention job not run in 26 h | P2 / P3 |
| Security | webhook signature failures (`09`), auth OTP rate-limit trips > 100/h, WAF blocks spike, new admin role grant | P2 |
| Cost | daily Maps/SMS/courier-quote spend > 2× 7-day average | P3 |

Every alert has `runbook_url` → `docs/runbooks/<id>.md`. An alert without a runbook does not ship (`12` §7 DoD).

## 7. On-call & incident operations

- Pilot coverage: live human coverage **11:00–23:00 ET** (restaurant hours) by an on-call operator (`09` OPS role) + engineer secondary; outside hours only P0/P1 page. Ack target 5 min (P0/P1), 30 min (P2).
- Tooling: PagerDuty/Opsgenie (or Twilio SMS fallback in pilot) → phone; Slack `#ops-alerts`, `#incidents`; incident doc template.
- Severity & process: `10` §5 (SEV1–3) maps to alert severities P0/P1 → SEV1, P2 → SEV2, P3 → SEV3. SEV1: incident commander named in 10 min, status page updated in 15 min, merchant SMS broadcast template if ordering is affected, post-mortem (blameless) in 5 business days with action items tracked.
- Weekly ops review: SLOs, exceptions by type (`09` §4), refunds by reason, missed orders per store, provider incidents, cost.

## 8. Runbooks (must exist before pilot; each: symptoms → checks → actions → comms → exit criteria)

| ID | Runbook | Key actions |
|---|---|---|
| OPS-R01 | Stripe API degraded/outage | Capabilities `payments.new_checkouts` OFF if authorization failures > 30%; captures/voids queue and retry (effect keys); reconcile job resolves UNKNOWN after recovery; never mark orders paid without Stripe confirmation |
| OPS-R02 | Webhook backlog / lag | Check `inbound_webhooks` unprocessed, worker health, DB locks; scale worker; reconcile job covers missed events; replay from Stripe Dashboard/CLI with dedupe safe |
| OPS-R03 | POS provider down | Connections go DEGRADED (`02`); switch affected stores to tablet-accept fallback (DIRECT ticket view) or pause store; QC stores: pause (no DIRECT allowed) |
| OPS-R04 | Delivery provider down / no couriers | Turn off that provider capability; multi-provider fallback; offer pickup; merchant self-delivery prompt; contact customers of in-flight orders (`11` EC-121) |
| OPS-R05 | AI host errors spike / misbehaving agent | Check tool error codes by host; flip `channel.<host>` or `mcp.write_tools` OFF (reads keep working); review recent descriptor changes; contact host developer support |
| OPS-R06 | Bad deploy | Roll back image (§5.5); if data written incorrectly, stop the affected job queue, write a repair script reviewed by 2 people, run on a PITR copy first |
| OPS-R07 | Secret / key rotation (scheduled 90 d, or on suspicion) | Create new key → deploy with both accepted (webhook secrets support overlap) → revoke old → verify; Stripe RAK roll; AuthKit signing keys rotate via JWKS (we cache ≤ 10 min) |
| OPS-R08 | Database restore / failover | PITR restore to new project; point a staging-like env, verify invariants (`12` §4), then cut DNS/env; communicate RPO impact; reconcile Stripe/provider state for the gap window |
| OPS-R09 | Merchant tablet offline during open hours | `08` device heartbeat alert → SMS owner → phone store → pause store if unreachable 10 min with orders arriving |
| OPS-R10 | Payment UNKNOWN / CAPTURE_FAILED | Retrieve PI; if `requires_capture` and before 7-day auth expiry → retry capture; if expired → re-charge impossible → merchant absorbs per `04` matrix or platform credit; document in exception |
| OPS-R11 | Suspected data breach | Follow `10` §5 (PIPEDA/Law 25 assessments, 24-month register `security_incidents`), preserve logs, rotate credentials, counsel on notification |
| OPS-R12 | Allergy report (P0) | Call customer within 1 h; advise 911 if symptoms; pause item; notify merchant; preserve evidence; insurer notice |
| OPS-R13 | Apple Pay/Google Pay missing on checkout | Verify Payment Method Domain registered for that connected account (`04`); re-register via API; Express Checkout falls back to card meanwhile |
| OPS-R14 | Cost spike (Maps/SMS/courier quotes) | Identify actor/IP via rate-limit logs; tighten limits; enable quote caching; block abusive client ids |

## 9. Backups & disaster recovery

- **OPS-B01** Supabase PITR (7 days) → RPO ≤ 5 min. Daily encrypted logical dump (`pg_dump -Fc`, age-encrypted, key in KMS) to S3 `ca-west-1` (Calgary) retained 35 days for provider-independent recovery (RPO 24 h worst case).
- **OPS-B02** Monthly restore drill into a scratch project: restore → run migrations check → invariants (`12` §4) → RLS suite → record time (target RTO ≤ 1 h) in `docs/evidence/restore-YYYY-MM.md`.
- **OPS-B03** S3 versioning + 30-day noncurrent retention on private buckets; public images reproducible from originals.
- **OPS-B04** Config & IaC in git; secrets exportable from the secret manager by two admins (break-glass, audited).
- Region loss (Toronto compute): redeploy Fly apps to `yul` (Montreal) from images; DB in `ca-central-1` unaffected. Region loss (`ca-central-1` DB): restore latest dump/PITR into a new Supabase/RDS project in `ca-west-1`; accept RPO per backup age; declare SEV1.

## 10. Merchant field operations

- Recommended hardware (we can ship a starter kit, P1): 10–11" Android tablet or iPad (iPadOS 17+), stand, charger, optional thermal printer via Star CloudPRNT (P1). Tablet runs the merchant PWA installed to home screen; Screen Wake Lock; notifications allowed.
- Onboarding call script (30 min): menu verification against in-store menu, hours, prep time, accept/reject/ready/pickup-code practice with 3 test orders in staging-like **sandbox store**, pause/busy, refund policy, who to call.
- Store go-live checklist = `12` §8 Gate B items for that store; evidence stored on the store record (admin console).
- Payment Method Domain registration for each connected account runs automatically at onboarding (`04`); job verifies Apple Pay/Google Pay status before LIVE.

## 11. Cost model (pilot month, ≤ 1,000 orders; USD list prices, *verify at sign-up*)

| Item | Estimate / month | Notes |
|---|---|---|
| Fly.io (6 machines shared-cpu-2x 1 GB + bandwidth) | $60–120 | |
| Supabase Pro + Small compute + PITR 7 d | $25 + ~$15 + ~$100 | PITR is the main cost |
| Vercel Pro | $20 per member | |
| Upstash Redis | $0–10 | |
| Cloudflare Pro (WAF rules) | $20–25 | |
| AWS S3 + KMS + CloudWatch minimal | $10–20 | |
| WorkOS AuthKit | $0 at pilot scale (free tier — verify current MAU limit) | custom domain may be paid add-on |
| Sentry Team / Grafana Cloud free / Better Stack | $26 + $0 + $0–30 | |
| Postmark | $15 (10k emails) | |
| Twilio SMS (≈ 6 SMS per order) + voice escalation | ≈ $60–100 + number rental | Canadian rates per segment — verify |
| Google Maps (autocomplete sessions, geocoding, static maps) | $0–200 | monthly free usage per SKU applies — verify |
| **Total infra** | **≈ $400–700** | Excludes Stripe processing (paid by restaurants on direct charges) and courier fees (pass-through) |

## 12. Build-week bring-up checklist

Human-only (accounts, contracts, money — agents cannot do these): buy `<domain>`; create GitHub org/repo; Stripe platform account (Canada) + sandboxes + Connect settings; WorkOS, Fly, Supabase, Vercel, Cloudflare, AWS, Google Cloud (Maps), Twilio (CA number + toll-free verification), Postmark (domain DKIM), Sentry, Grafana, Better Stack accounts; Uber Direct and DoorDash Drive developer sandbox access; Square developer app; OpenAI platform org (developer mode) and Claude account for connector testing.

Agent-executable (Day 1–2): `infra/` OpenTofu for DNS records, S3 buckets + KMS key + IAM roles (OIDC trust for Fly and GitHub); `fly.toml` × 3 with health checks and `[deploy] strategy = "rolling"`; Supabase migrations + roles + seed; GitHub workflows (`pr.yml`, `deploy-staging.yml`, `release.yml`, `nightly.yml`); secrets sync script; OTel/Sentry wiring in `packages/observability`; synthetic checks as code; runbook skeletons `docs/runbooks/*.md` from §8.

Done when: `https://mcp.<staging-domain>/mcp` passes `pnpm smoke:staging` end-to-end (OAuth → search → cart → quote → checkout link → Stripe test pay → test-kitchen auto-accept → capture → status), and the same flow works from ChatGPT developer mode and a Claude custom connector (`12` AT-103).

## 13. Out of scope / later

Multi-region active-active; Kubernetes; self-hosted observability stack; SOC 2 automation tooling (Vanta/Drata) until month 6; blue/green database migrations tooling; on-prem printers beyond CloudPRNT; data warehouse (start with read replica + Metabase in P1); dedicated staging per PR (ephemeral full stacks) — revisit when team > 5 engineers.

## 14. Schema deltas for 01-domain-model.md

None required. (Uses `outbox.payload._trace` for trace propagation inside the existing JSONB payload; `security_incidents` is defined in `10` §12.)
