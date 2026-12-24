# Build plan — P0 on staging in 7 days

Goal: by end of Day 7, the **launch-blocking ten** (`PRD.md` §7.1) pass on staging, and a recorded demo shows a guest ordering from ChatGPT (developer mode) and Claude (custom connector), paying with a Stripe test card, the merchant accepting on the tablet, and pickup / sandbox delivery completing with live status.

Calendar note: Dec 21–27 includes Dec 25–26. Treat "Day N" as working days; humans do the Day-0 account checklist first because several approvals take days.

## 0. Day 0 — human checklist (start now; agents cannot do these)

| # | Item | Owner | Lead time | Needed by |
|---|---|---|---|---|
| H1 | Pick working brand + buy domain; DNS for `www/api/mcp/auth/merchant/track` | Founder | 1 h | Day 1 |
| H2 | GitHub org + repo, CI minutes, branch protection | Founder | 1 h | Day 1 |
| H3 | Cloud: Postgres (ca-central-1, PostGIS), Redis, container host (Fly `yyz` or AWS), Vercel project, secret manager | Tech lead | 2 h | Day 1 |
| H4 | Stripe platform account (Canada) + **Connect enabled** + 3 sandboxes (dev, CI, staging); restricted keys per service; platform branding | Payments | 1 day (Connect review can take longer) | Day 3 |
| H5 | OAuth provider tenant (WorkOS AuthKit) with MCP settings (CIMD + DCR) | Tech lead | 2 h | Day 4 |
| H6 | OpenAI platform: org verification (needed to submit), developer mode on a test ChatGPT account | Founder | days | Day 7 submission |
| H7 | Anthropic: Claude account with custom connectors; read directory submission form | Founder | 1 h | Day 7 |
| H8 | **Uber Direct** sandbox + production application (Canada) | BD | 5–10 days for prod | Day 6 sandbox |
| H9 | **DoorDash Drive** developer account + Canada production review request | BD | 5–10 days | Day 6 sandbox |
| H10 | Square developer app (sandbox) | Tech lead | 30 min | Day 2 |
| H11 | Google Maps Platform key (Places, Geocoding, Routes), restricted by referrer/IP | Tech lead | 30 min | Day 2 |
| H12 | Twilio (Canadian long code; A2P not needed in CA but register sender), Postmark sender domain | Tech lead | 1 day | Day 5 |
| H13 | CPA engagement (tax Model A, DPO), lawyer (terms, RPAA, privacy policy) | Founder | 1–2 weeks | Pilot |
| H14 | Pilot restaurants: shortlist 10 in one Toronto neighbourhood, sign 3 (pickup) with opt-in letter | Founder | 1–2 weeks | Week 2 |
| H15 | Sentry + Grafana/Datadog accounts | Tech lead | 30 min | Day 1 |

## 1. Lanes (max 3 concurrent agents)

| Lane | Owns (write access) | Agent |
|---|---|---|
| **A — Core & money** | `packages/{contracts,domain,core,db}`, `apps/api`, `apps/worker`, payments adapter | Agent 1 (most senior; serializes shared schema) |
| **B — Agent channel** | `apps/mcp`, `apps/widgets`, `packages/auth`, `packages/testing/evals` | Agent 2 |
| **C — Surfaces** | `apps/web` (consumer, merchant, admin), `packages/{ui,i18n}` | Agent 3 |
| Adapters (POS/delivery/maps/notify) | `packages/adapters/*` — assigned per day below | Whichever lane the day says |

Rules: shared files (`contracts`, `db/schema`, migrations) change only in Lane A or in a tiny serialized PR; others rebase. Consumers code against `mock` adapters until the real one merges. Each lane merges to `main` at least twice a day behind green CI.

## 2. Work packages by day

Each WP lists: specs/IDs, deliverable, done-when. DoD in `AGENTS.md` §6 applies to all.

### Day 1 — Foundation
| WP | Lane | Scope | Done when |
|---|---|---|---|
| W0.1 | A | Monorepo scaffold (pnpm, Turborepo, TS strict, ESLint money rules, Vitest, Playwright), `docker compose`, CI pipeline, `.env.example`, scripts in `AGENTS.md` §3 | `pnpm typecheck lint test` green in CI |
| W0.2 | A | `packages/db`: full schema from `01` §3 (P0 tables), RLS policies, triggers, seed profiles `dev/e2e/review` (`12` §2) | Migrations apply on clean DB; cross-tenant RLS test per table passes |
| W0.3 | A | `packages/domain`: money, ids, clock, state machines `01` §4, invariants `01` §5 as property tests | All transitions table-tested; illegal transitions rejected |
| W0.4 | B | `packages/auth` Actor resolution; `apps/mcp` skeleton (SDK v2, stateless Streamable HTTP, `/mcp`, health, protected-resource metadata stub); Inspector smoke in CI | Inspector lists 0 tools without error; CI job runs |
| W0.5 | C | `packages/ui` tokens + core components (`07` §2–3), `packages/i18n` (en-CA, zh-Hans, fr-CA keys), app shell, Storybook or Ladle | Components render in light/dark; axe passes |
| W0.6 | A | Observability package: redacting logger, OTel tracing, Sentry; outbox table + dispatcher skeleton, idempotency middleware (`00` §5) | Redaction test proves phone/email/address never logged |

### Day 2 — Catalog, stores, merchant onboarding
| WP | Lane | Scope | Done when |
|---|---|---|---|
| W1.1 | A | Catalog services + REST: stores, hours, zones, menus (versioned publish), items, modifiers, availability/86, sanitizer (`02` CAT-*) | CAT acceptance (`12` §3.1) passing at integration level |
| W1.2 | A | Search: PostGIS + text search, open-now, delivery zone check, ranking without paid placement (`02`) | p95 ≤ 700 ms on seed of 2,000 stores |
| W1.3 | C | Merchant onboarding + menu editor + hours + pause/busy (`08` MRC-*) | New merchant reaches "ready for review" ≤ 15 min in e2e |
| W1.4 | B | MCP read tools: `search_restaurants`, `get_restaurant_menu`, `get_menu_item` + widgets `restaurant-list`, `menu` (`06` §5.1–5.3, §8) | Inspector + ChatGPT dev mode render cards from staging seed |
| W1.5 | A/adapters | Square adapter: catalog import (sandbox) + mapping table (`02` POS-*) | Square sandbox menu imports into a draft menu version |

### Day 3 — Cart, pricing, tax, quote, checkout, Stripe
| WP | Lane | Scope | Done when |
|---|---|---|---|
| W2.1 | A | Pricing + tax engine with golden tests (`03` §2–3) | All golden totals match to the cent |
| W2.2 | A | Cart + quote services (CART-*, QUOTE-*), JCS hash, expiry rules | QUOTE acceptance passing |
| W2.3 | A | Stripe: Accounts v2 onboarding link (embedded), Checkout Session on connected account (manual capture, `application_fee_amount`), webhooks, order creation (`04` §2–5) | `checkout.session.completed` (test) creates exactly one order; replay is no-op |
| W2.4 | C | Checkout page `/checkout/[id]` (link-out target): contact, address entry for delivery, tip, Payment Element, all-in summary (`07` UX-*, `03` CHK-*) | Playwright: guest pays with 4242 and 3DS card; declines show recoverable error |
| W2.5 | B | MCP cart tools: `create_cart`, `update_cart`, `get_cart`, `get_fulfillment_options`, `quote_order`, `create_checkout_link` + `cart` and `checkout-card` widgets (`06` §5.4–5.9) | Agent can go search → link in Inspector; totals match checkout page |

### Day 4 — Agent channel complete + OAuth
| WP | Lane | Scope | Done when |
|---|---|---|---|
| W3.1 | B | OAuth 2.1 via WorkOS: protected-resource metadata, audience check, scopes, account linking, guest→account cart merge (`06` §4, §11) | ChatGPT and Claude complete the link flow on staging |
| W3.2 | B | Post-order tools: `get_order_status`, `list_my_orders`, `reorder`, `cancel_order`, `report_order_issue`, `list_saved_addresses` + `order-tracker` widget (`06` §5.10–5.14) | Tools pass contract tests; IDOR tests return not-found |
| W3.3 | B | Server `instructions`, tool annotations, rate limits, injection defenses (`06` §9–10) | Snapshot of tool descriptors reviewed; abuse tests pass |
| W3.4 | C | Consumer web: landing, search, store, item sheet, cart, tracking, account, help (`07` UX-001…) | Full web order flow e2e green on 375px and 1280px |
| W3.5 | A | Capabilities/kill switches + admin store approval (`09` ADM-*) | Switch off channel → tools return `CHANNEL_PAUSED` within 10 s |

### Day 5 — Merchant order flow, pickup, notifications
| WP | Lane | Scope | Done when |
|---|---|---|---|
| W4.1 | C | Live order board (tablet PWA): new-order sound + wake lock, accept / accept-with-changes / reject, prep timers, ready, handoff with pickup code (`08`) | New order visible ≤ 5 s p95; works offline-tolerant with reconnect |
| W4.2 | A | Accept → capture; reject/timeout → void; accept-with-changes → partial capture; accept-deadline timer + escalation (SMS → voice call) (`04` §6, `01` §4) | EC tests for timeout/race pass; customer told "not charged" |
| W4.3 | A | Notifications: SMS/email templates (EN/ZH), CASL-safe, tracking short links (`07`, `10`) | Mailpit/Twilio test numbers receive correct messages |
| W4.4 | A | Square order injection (DIRECT vs POS mode), POS failure → tablet fallback (`02` POS-*) | Order appears in Square sandbox; failure routes to tablet |
| W4.5 | B | Agent eval suite v1 (`12` §5, `06` §13) on staging: 30 scenarios across ChatGPT-style and Claude-style runners | Pass rate ≥ 90% (target 95% by Day 7) |

### Day 6 — Delivery
| WP | Lane | Scope | Done when |
|---|---|---|---|
| W5.1 | A | Delivery adapter: Uber Direct and/or DoorDash Drive sandbox — quote, create, cancel, webhooks, tracking URL; effect keys (`05`) | Sandbox delivery runs created → delivered via simulator |
| W5.2 | A | Dispatch timing (ready-based), courier cancel → re-dispatch / refund matrix, merchant self-delivery tasks (`05`, `04` §7) | DLV acceptance (`12` §3.7) passing |
| W5.3 | C | Tracking page live map/status, delivery ETA, help flows; merchant driver view (`07`, `08`) | e2e: customer sees each stage update ≤ 10 s |
| W5.4 | C | Admin/ops console: exception queue, order timeline, refund action with step-up, support cases (`09`) | Ops can resolve an UNKNOWN payment and a failed delivery in e2e |
| W5.5 | B | MCP delivery path: exact/provisional delivery quotes, address on checkout page, status in chat | Eval scenarios for delivery pass |

### Day 7 — Hardening, evidence, submission kit
| WP | Lane | Scope | Done when |
|---|---|---|---|
| W6.1 | A | Reconciliation jobs (Stripe ↔ orders, delivery ↔ orders), invariant checker (`12` §4), backups/PITR test | Invariant checker clean after full e2e + chaos run |
| W6.2 | A+B | Security pass: `security-review`, dependency audit, secret scan, rate-limit tests, CSP for widgets, webhook signature tests (`10`) | No high/critical open |
| W6.3 | B | Host packaging: OpenAI plugin (`plugin.json` + `mcp.json`, domain verification, 5 positive + 3 negative test prompts, demo video, reviewer account), Claude directory kit (screenshots ≥ 1000 px, annotations, privacy policy URL) (`06` §12) | Kits complete; reviewer accounts work without MFA in `review` mode |
| W6.4 | C | Polish: empty/error/loading states, FR keys flagged, accessibility audit, Lighthouse ≥ 90 mobile, merchant help pages | Release gate in `12` §8 green |
| W6.5 | all | Full acceptance run + recorded demo (ChatGPT + Claude + web + tablet) | Launch-blocking ten checked off with links to evidence |

## 3. Dependencies (critical path)

```
W0.1 → W0.2 → W1.1 → W2.2 → W2.3 → W4.2 → W5.1 → W6.5
                 ↘ W1.4 → W2.5 → W3.1 ↗
Stripe Connect (H4) gates W2.3 · OAuth tenant (H5) gates W3.1 · courier sandbox (H8/H9) gates W5.1
```
If H4 slips: W2.3 runs against `mock` payments adapter; demo uses mock until approved. If H8/H9 slip: Day 6 ships merchant self-delivery + delivery mock; pilot launches pickup-only (PRD §13 already assumes this).

## 4. Week 2–3 (after build week)
- Production deploy with all capabilities off; enable per pilot store.
- CPA/legal answers merged into specs (Q2–Q4) → enable live payments.
- Onboard 3 pilot restaurants (pickup), staff training (15 min), counter card + QR.
- Submit ChatGPT and Claude listings once production endpoint, privacy policy and reviewer accounts are ready.
- First 50 live orders with founder on support; daily review of funnel + exceptions.
- Courier production access → enable delivery for 1 store, then expand.

## 5. Daily ritual (agents + humans)
- Morning: each lane reads yesterday's merged PRs + `DECISIONS-LOG.md`; picks WPs.
- Midday + evening: merge green PRs; run e2e on staging; update this file's checkboxes.
- End of day: 10-line status in `tasks/STATUS.md` (done, blocked, decisions, tomorrow).

## 6. Progress checklist
- [ ] Day 0 human items H1–H5, H10–H12, H15
- [ ] Day 1 W0.1–W0.6 — **W0.1 done** (monorepo, lint, `check:arch`, CI); **W0.3 done**: money, tax, pricing golden tests, injected `Clock` (`fixedClock` in domain, `systemClock` in core), 9 table-driven state machines (order, payment, refund dimension, refund row, POS, delivery, cart, checkout, store with the LIVE checklist) each tested on every (from, to) pair, invariant property tests for 01 §5 items 1–5 and 7 plus ADR-007 (seeded, 400 runs each, mutation-checked); ids live in `packages/db/src/ids`; **Security baseline done**: CI security gates (gitleaks, Semgrep, CodeQL, audit, dependency review, pinned actions), module-boundary + cycle checks, merchant-text sanitizer with RT-001–003 corpus (specs/14); **W0.2 done** except seed profiles `e2e`/`review` and the other 8 seed stores (move to W1.1): 11 migrations, roles + RLS on every table, triggers, `public_catalog`, migration runner, Drizzle types with drift check, `dev` seed, 36 integration tests incl. RT-021 on every table; **W0.4 done**: `packages/auth` (Actor, JWT verification RT-030, guest tokens, scopes), `apps/mcp` skeleton (Hono, stateless, optional bearer, metadata, health), Inspector CLI lists 0 tools; **W0.6 done**: error envelope + codes (contracts), redacting logger + tracing helpers (observability), canonical JSON, idempotency + outbox enqueue/dispatcher with leases (core, 15 integration tests), `apps/api` (Hono/OpenAPI, CSRF, security headers, health) and `apps/worker` (scheduler, outbox job); **W0.5 done** (no Storybook: the live Today page and component tests replace it): `packages/i18n` (typed ICU-lite catalogs en-CA/zh-Hans/fr-CA flagged, CAD/time formatters), `packages/ui` (tokens light/dark, Figtree/Fraunces, primitives, 6 SVG charts with table views, stat tiles, dashboard shell with rail/bottom bar and ⌘K), `apps/web` Next.js app with merchant shell and `/m` Today on sample data
- [ ] Day 2 W1.1–W1.5 — **W1.1 done** (catalog services + REST: hours, availability/86, draft menu edits, versioned publish with price-jump confirm, sanitizer; CAT acceptance at integration level); **W1.2 done** (PostGIS + text search, open-now, zones; 2,000-store p95 still to measure on staging); **W1.3 done** (self-serve sign-up, 9-step onboarding wizard reaching READY_FOR_REVIEW — verified in the browser and in `apiOnboarding.int.test.ts`; menu editor, hours, pause/busy, settings, team + invites, live store facts on Today; screenshots in `docs/screens/m2/`); **W1.5 done** as mock + sandbox-ready import (live Square sandbox run needs keys; webhook retry window kept at strict 5 min — blocking decision in DECISIONS-LOG); W1.4 (MCP read tools) moves to M4. Not yet: Playwright e2e for onboarding (covered by the HTTP-level test for now), axe run, onboarding photo upload, holiday prompts
- [ ] Day 3 W2.1–W2.5 — **built and tested locally on mocks** (M3–M10); open until it runs on staging with real accounts, see `tasks/STATUS.md`
- [ ] Day 4 W3.1–W3.5 — **built and tested locally on mocks** (M3–M10); open until it runs on staging with real accounts, see `tasks/STATUS.md`
- [ ] Day 5 W4.1–W4.5 — **built and tested locally on mocks** (M3–M10); open until it runs on staging with real accounts, see `tasks/STATUS.md`
- [ ] Day 6 W5.1–W5.5 — **built and tested locally on mocks** (M3–M10); open until it runs on staging with real accounts, see `tasks/STATUS.md`
- [ ] Day 7 W6.1–W6.5 — **built and tested locally on mocks** (M3–M10); open until it runs on staging with real accounts, see `tasks/STATUS.md`
- [ ] Launch-blocking ten (PRD §7.1) all green on staging
