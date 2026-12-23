# DJL Order — Product Requirements Document (v5.0)

> **Order from any AI. In-store prices. One flat $1. Restaurants keep their menu price.**

| | |
|---|---|
| Version | 5.0 — 2026-12-20 (supersedes "Bites Canada Engineering V4.0" PDF + contracts ZIP) |
| Name | **DJL Order** (chosen 2026-12-22; trademark and domain not checked yet). "Maple" in the specs and `maple` in code are the internal code name |
| Status | Approved for build (spec-driven; agents implement from `specs/`) |
| Market | Canada — pilot Toronto (Ontario); Quebec and BC later |
| Primary channels | ChatGPT app/plugin · Claude connector · any MCP agent · web (PWA) |
| Owners | Product: founder · Tech lead: TBD · Payments: TBD · Merchant ops: TBD |
| How to read | Sections 1–6 = why/what (10 min). Section 7 = requirements index. Engineering detail lives in `specs/00…13`. Build instructions for coding agents: `AGENTS.md`. Day-by-day plan: `tasks/PLAN.md`. |

---

## 1. TL;DR

1. **What:** A Canadian, AI-agent-first restaurant ordering network. People order food by talking to ChatGPT, Claude or any MCP-capable assistant; they pay the restaurant directly on a one-tap checkout page; food is picked up or delivered by on-demand couriers (Uber Direct / DoorDash Drive) or the restaurant's own driver.
2. **Model:** menu prices = in-store prices, **0% commission**, **CAD $1.00 flat service fee per order** (same on every channel), delivery fee passed through at cost, tips 100% to the courier. The restaurant is the merchant of record (Stripe Connect direct charges); we never hold food money.
3. **Why now:** a US startup (Bites, withbites.com — US$6M seed led by GV, Dec 2026) proved the model in ChatGPT in the US; **no one offers AI-chat restaurant ordering in Canada** as of 2026-12-20 (Uber Eats' and DoorDash's ChatGPT apps are US-only; Square's ChatGPT/Claude ordering is US-only; Google announced UCP checkout for Canada "in the coming months"). The window is months, not years.
4. **How we win (not "beat Uber" head-on):** we *rent* Uber's and DoorDash's fleets and compete where they are weak — restaurant economics (keep ~95% vs ~70–75% of the menu price), honest all-in pricing, agent-native ordering, Canadian compliance (EN/FR/ZH, Quebec SRM, Law 25) and opt-in restaurant partnerships.
5. **Product form:** **Web (PWA) + one MCP server**, not a native app first. Native iOS/Android (Expo) after the pilot proves repeat usage.
6. **This week:** a working staging system end-to-end (ChatGPT developer mode + Claude custom connector → cart → quote → Stripe test checkout → merchant tablet → pickup / sandbox delivery → tracking). Real first orders with 1–3 pilot restaurants follow once Stripe live accounts, OAuth production config and (for delivery) courier-provider production access are in place — see §13 for what can and cannot be done in 7 days.

## 2. Problem

**Restaurants** in Canada pay 20–30% commission on delivery marketplaces (DoorDash Canada 20/25/29%; Uber Eats Canada 20/25/30%, pickup 10–15%) [merchants.doordash.com/en-ca/pricing; merchants.ubereats.com/ca/en/pricing], lose the customer relationship, and are pushed into promotions. Average independent full-service margins are ~10% — a 25% commission wipes them out. Only BC caps fees (20%, permanent); Ontario's and Quebec's COVID caps lapsed.

**Diners** pay inflated app menu prices plus stacked fees; the Competition Bureau sued DoorDash in June 2025 over drip pricing. Meanwhile more of them start tasks in AI assistants, where today they can browse but not actually order from Canadian restaurants.

**AI assistants** need trustworthy, structured, real-time restaurant inventory and a safe way to complete a purchase. Scraped menus and unverified listings (the issue DoorDash raised about Bites in Aug 2026) create pricing errors and legal exposure.

Cost of not solving: restaurants keep bleeding margin; the AI-ordering channel in Canada gets claimed by a US entrant (Square, Bites via Stream, Google UCP partners) within months.

## 3. Vision, positioning, principles

**Vision:** every Canadian restaurant orderable from any AI, at in-store prices, with the restaurant keeping its menu price.

**Positioning statement:** For Canadians who use AI assistants, DJL Order lets you order from real local restaurants in a sentence, at the same prices as in store, with one flat $1 fee — unlike delivery apps that mark up menus and take up to 30% from restaurants.

**Principles (tie-breakers for every decision):**
1. **Truth over persuasion.** Prices, availability, ETAs and order status come only from the server; the AI never invents them. No paid ranking, no ads.
2. **Fail closed on money, fail open on information.** Never charge twice, never charge without explicit human confirmation, never guess an unknown payment outcome.
3. **The restaurant is the business.** Opt-in only, merchant of record, keeps customer relationship (with consent), keeps its menu price.
4. **One server, every agent.** No host-specific business logic; host packaging is thin.
5. **Asset-light.** Rent couriers, integrate POS, don't build fleets or hardware.
6. **Canadian by default.** Bilingual-ready, data in Canada, CASL/Law 25/AODA-aware from day one.
7. **Lean scope.** Ship the smallest system that safely moves real orders; V4.0's 754 never-run checks are replaced by automated tests that actually run.

## 4. Market & competition (research 2026-12-20; sources in `research/market-research.md`)

| Player | What they do | Canada? | Threat |
|---|---|---|---|
| **Bites** (US) | ChatGPT ordering since ~Apr 2026; $1 flat fee, 0% commission; self-reported 130k+ US locations (press counted ~300 restaurants in Oct 2026); POS injection via **Stream**; delivery by the restaurant's existing courier provider (DoorDash/Uber), plus pickup; iOS/Android apps; Claude/Gemini "coming" | No presence found | Medium-high: Stream already lists Canada (Skip, Fantuan, Cluster POS) — Bites could enter quickly |
| **Square** (Block) | ChatGPT app + Claude plugin for Square restaurants, auto opt-in, no marketplace commission (2026-07-01) | US only | **Highest** if launched in Canada |
| **Uber Eats** | ChatGPT app: browse only, checkout in Uber Eats app; UCP partner | US only | Medium |
| **DoorDash** | ChatGPT grocery app; MCP interface for external agents ("several hundred" agent orders vs 993M quarterly) | US only | Medium |
| **Google UCP** | Agentic checkout; Canada "in the coming months" (May 2026), food partners DoorDash, Square, Toast, Uber Eats | Announced | High (distribution), also an opportunity (P2 channel) |
| **SkipTheDishes, Fantuan, HungryPanda** | Canadian marketplaces, commissions 20–30% | Yes, no AI-chat ordering found | Low in AI channel |
| **Owner.com, UEAT** | Commission-free direct ordering sites | Yes, no agent channel | Low (also potential partners) |

**Demand reality check:** agent-originated food orders are tiny today (DoorDash CEO, Q3 2026). Agents are our **wedge and differentiator**, not the whole funnel: the same restaurant network powers our web/PWA, restaurant website embeds (P1), Google Business Profile order links (P1) and SMS reorder (P1).

### 4.1 How we beat Uber (realistically)
- **Don't fight logistics — buy it.** Uber Direct / DoorDash Drive deliver for us (~C$7–11/drop + C$2 ON/BC surcharge). Uber's fleet becomes our supplier; their marketplace margin becomes our price advantage.
- **Restaurant economics:** on a $40 order the restaurant keeps ~$38 (pays only card processing) vs ~$28–32 on a 20–30% marketplace. That is the sales pitch and the reason restaurants will promote "order us on ChatGPT" to their own customers.
- **Pickup first:** no courier cost, no fee stacking, fastest to launch; pickup is where "same price as in store" is most obviously true.
- **Agent-native UX:** "the usual from Chatime, 50% sugar" in one sentence; group/office orders with dietary constraints (P1) are where agents beat apps.
- **Trust & compliance moat:** opt-in only (no scraped listings), all-in price before payment, French/Quebec SRM readiness, Law 25.
- **Speed:** be live in ChatGPT and Claude in Canada before Square/Google/Bites arrive; secure 50–100 Toronto restaurants with exclusive launch promos (first 3 months: restaurants pay $0 and get a free "Order on ChatGPT" counter card + QR).

## 5. Goals, non-goals, success metrics

### 5.1 Goals (pilot = Toronto, first 90 days after first live order)

| # | Goal | Metric | Target (success / stretch) |
|---|---|---|---|
| G1 | Prove restaurants want it | LIVE restaurants (opt-in, Stripe active, ≥ 1 order) | 30 / 60 |
| G2 | Prove diners order through agents | Completed orders per month (month 3) | 1,000 / 3,000; ≥ 40% from AI agents |
| G3 | Frictionless agent ordering | Median first message → payment authorized | ≤ 3 min / ≤ 2 min |
| G4 | Checkout converts | Checkout link opened → authorized | ≥ 60% / 75% |
| G5 | Reliable fulfillment | Merchant accept rate · accept time p50 · defect rate (refunded orders) | ≥ 97% · ≤ 60 s · ≤ 3% |
| G6 | Correctness | Double charges · wrong-price orders · cross-tenant data incidents | 0 · 0 · 0 |
| G7 | Unit economics visible | Contribution per order (fee − variable platform costs) | ≥ $0.40 by month 3 |

### 5.2 Non-goals (v1)
| Non-goal | Why |
|---|---|
| Own courier fleet / dispatch (V4.0 ch. 72–90) | Ontario DPWRA (min $17.95/h engaged time since 2026-10-01) and BC rules ($21.89/h + $0.35/km) make it a payroll business; rent fleets instead. P3. |
| Dine-in reservations & table management (V4.0 V2.9–V3.1) | Earns no revenue, 15 endpoints + 6 tables; distracts from ordering. P2+. |
| Alcohol, cannabis, tobacco | Licensing, ID checks, and AI-platform age rules (ChatGPT apps must suit ages 13–17). |
| Native iOS/Android in week 1 | PWA covers the link-out checkout; native after repeat-usage evidence. P1 (month 2–3). |
| Paid placement, ads, sponsored ranking | Forbidden by OpenAI/Anthropic directory policies and our trust principle. Never. |
| Quebec in the pilot | Requires SRM-certified POS injection, French-first terms, Law 25 PIA. P2. |
| Platform-funded discounts/BOGO | Unit economics; restaurant-funded promos P1. |
| Grocery/retail | Focus. |

### 5.3 Metrics framework
- **North star:** weekly completed orders from repeat customers.
- **Leading (daily):** funnel per host (`search → menu → cart → quote → checkout_link → opened → authorized → accepted → completed`), tool error rate by code, eval pass rate, accept time, POS/courier exception counts.
- **Lagging (monthly):** restaurants retained, orders per restaurant, repeat rate (30-day), refund/defect rate, dispute rate (< 0.5%), contribution per order, NPS (diners, restaurants).
- Instrumentation: event list in `specs/07-consumer-web-ux.md` (analytics) and `specs/06-mcp-agent-channel.md` §14; dashboards in `specs/13-ops-deploy.md`.

## 6. Users & journeys

### 6.1 Personas
| Persona | Need | Pain today |
|---|---|---|
| **Mei** (27, downtown Toronto, uses ChatGPT daily; orders bubble tea/lunch 3×/week; bilingual EN/中文) | "Get me my usual" in one sentence; fair price | Apps mark up prices; tapping through menus |
| **David** (office coordinator, orders team lunch for 12, dietary constraints) — P1 | Collect choices, stay within budget, one payment | Spreadsheets + calls |
| **The Chens** (own 2-location noodle shop, Square POS, on Uber Eats + Fantuan) | More orders without 25–30% commission; keep their customers | Commission, menu markup pressure, no data |
| **Kitchen staff** (loud kitchen, gloves, tablet on the wall) | See new orders instantly, accept in one tap, never miss one | Multiple tablets, missed orders |
| **Restaurant driver** (merchant self-delivery) | Simple task list, address, customer contact relay | Texts and phone calls |
| **Ops/support (founder at first)** | One queue of things that need a human, with safe actions | Unclear money states |
| **The AI agent** (machine persona) | Clear tools, precise errors with next steps, stable ids | Ambiguous APIs, hidden state |

### 6.2 Core journeys (P0 unless marked)

| ID | Journey | Steps (happy path) | Spec |
|---|---|---|---|
| J1 | Pickup via ChatGPT/Claude (guest) | location → `search_restaurants` (cards) → pick → menu/options → `update_cart` → `quote_order` (exact total) → `create_checkout_link` → page: email/phone + Apple Pay → authorized → restaurant accepts (capture) → ready SMS with pickup code → pickup verified | 06, 03, 04, 08 |
| J2 | Delivery via agent (linked account with saved address) | as J1 + `get_fulfillment_options(address_id)` → exact delivery quote → tip on page → accept → courier dispatched at the right time → live tracking → delivered | 06, 05 |
| J3 | Delivery via agent (first-time guest) | provisional quote (delivery range) → address entered on checkout page → final quote → pay | 06 §5.7, 03 §5 |
| J4 | Order on web/PWA (no agent) | landing → address → search → store → cart → checkout → tracking | 07 |
| J5 | "Same as last time" | `reorder` → changes listed → quote → link (P1: `pay_with_saved_method` in chat with widget confirmation) | 06 |
| J6 | Track & get help | `get_order_status` in chat / tracking page → issue report → auto or human resolution | 06, 09 |
| J7 | Cancel | before acceptance: instant, card hold released; after: request → merchant decides | 01 §4, 04 §6 |
| J8 | Restaurant onboarding (self-serve ≤ 15 min) | sign up → business + tax numbers → store, hours → menu (manual/CSV/Square import) → Stripe embedded onboarding → fulfillment settings → test order → admin approval → LIVE | 08, 02, 09 |
| J9 | Restaurant receives an order | sound + banner → accept (or accept with changes / reject) → prep → ready → handoff (pickup code / courier) | 08 |
| J10 | Item sold out mid-service | 86 item on tablet (or POS sync) → disappears from agents within 60 s | 02, 08 |
| J11 | Delivery problem | courier cancels / can't deliver → re-dispatch or refund per responsibility matrix | 05, 04 §7 |
| J12 (P1) | Group/office order | shared cart link → per-person lines → host pays | 03 |

## 7. Requirements index

Each epic has detailed, testable requirements (IDs) and acceptance criteria in its spec. Priorities: **P0** = pilot cannot launch without it; **P1** = within 6 weeks after pilot start; **P2/P3** = designed-for, not built.

| Epic | P0 scope | P1 | P2+ | Spec |
|---|---|---|---|---|
| Architecture & platform | Monorepo, core services, outbox, idempotency, capabilities, RLS, observability | — | Multi-region | 00, 13 |
| Data model & state machines | All tables in 01; four-dimension order state; invariants tested | Ledger (double-entry) | — | 01 |
| Catalog & POS | Manual menu editor, availability/86, hours, Square import + order injection, DIRECT tablet mode, sanitizer | Clover; CSV/photo import; Deliverect/Stream | Toast, Lightspeed, SRM POS for QC | 02 |
| Cart, pricing, tax, quote, checkout | Everything in 03 except promos/scheduled/group | Promo codes (restaurant-funded), scheduled, group orders | Split pay | 03 |
| Payments | Stripe Connect Accounts v2 direct charges, manual capture, partial capture, void, refunds, disputes alerts, daily fee reconciliation | Saved cards cloned to connected accounts; PDF tax invoices; ledger | Agentic payment tokens (host programs) | 04 |
| Fulfillment & delivery | Pickup with code; merchant drivers; Uber Direct **or** DoorDash Drive (whichever approves first) with tracking | Second provider + fallback; driver location sharing | Own courier network | 05 |
| Agent channel (MCP) | 15 tools, guest + OAuth, MCP Apps widgets, ChatGPT + Claude packaging, evals | `pay_with_saved_method`, URL-mode elicitation | Native host checkout (OpenAI payment sheet, Google UCP) | 06 |
| Consumer web/PWA | Landing, search, store, cart, checkout, tracking, account, help; EN + ZH; WCAG 2.2 AA | FR complete (required before QC); web push; Ask-Maple web chat | Native apps | 07 |
| Merchant dashboard | Onboarding ≤ 15 min, live order board, menu, hours, pause/busy, finance views, team | Voice-call escalation, printer integration, analytics | Multi-brand | 08 |
| Admin & ops | Store approval, capabilities/kill switches, exception queue, support console, refunds, review-mode accounts | AI ops suggestions | — | 09 |
| Security, privacy, compliance | Threat model controls, PII encryption, CASL, drip-pricing compliance, PIPEDA program, PCI SAQ-A | Law 25 PIA (before QC), SOC2-lite | — | 10 |
| Edge cases | All `EC-*` in 11 have tests | — | — | 11 |
| Testing & acceptance | Automated suite + agent evals + pilot checklist | Load & chaos | — | 12 |

### 7.1 P0 acceptance highlights (the "launch-blocking ten")
1. A guest in ChatGPT developer mode and in Claude (custom connector) can complete J1 end-to-end on staging with Stripe test mode in ≤ 3 user turns + 1 tap.
2. Totals shown in chat equal the checkout page total equal the Stripe authorization, to the cent, for 100% of golden tests (03 §2).
3. No path creates two PaymentIntents for one checkout or two kitchen tickets for one order (race tests in 04 §12, EC-060/081/100).
4. Reject / timeout / cancel-before-accept always voids the authorization; customer is told "not charged".
5. Merchant tablet receives a new order in ≤ 5 s p95 with sound; accept → capture ≤ 10 s p95.
6. Cross-tenant access tests pass for every RLS table; IDOR tests on every id-taking endpoint/tool return 404.
7. Every tool has accurate annotations, strict schemas, actionable errors; agent eval pass ≥ 95%.
8. All-in total (incl. $1 fee, delivery, tax) visible before payment on every surface (drip-pricing compliance).
9. Kill switches work per channel/store/city within 10 s, reads keep working.
10. Restaurant onboarding to LIVE in ≤ 15 min of their time (excluding Stripe verification wait).

## 8. Business model & unit economics

### 8.1 Pricing
| Who | Pays | Notes |
|---|---|---|
| Diner | Menu price (= in-store) + **$1.00 service fee** + tax + delivery fee at cost (if delivery) + optional tip | Same on every channel (OpenAI forbids channel-specific surcharges) |
| Restaurant | Card processing on its own Stripe account (~2.9% + $0.30) · **0% commission** | Configurable per store: fee payer CUSTOMER (default) / MERCHANT / NONE (promos) |
| Courier provider | Paid by us from the application fee (cost + tip pass-through) | |

### 8.2 Per-order contribution (pickup, $25 order) — estimates to validate in pilot
| Item | CAD |
|---|---|
| Service fee revenue | +1.00 |
| SMS (3 messages) | −0.05 |
| Maps/geocoding (search, autocomplete) | −0.03 |
| Infra (amortized at pilot scale) | −0.05 |
| Support (3% of orders × 6 min × $30/h) | −0.09 |
| Platform-funded refunds (1% × $20) | −0.20 |
| **Contribution** | **≈ +0.58** |

Delivery orders add zero margin (pass-through) and more refund risk; keep delivery fees transparent and steer early growth to pickup and larger baskets (office/group orders). Restaurant-side revenue options for later (P1, decision pending): "Maple Pro" subscription ($49–99/mo: POS integration, branded ordering page, analytics) — never a percentage commission.

### 8.3 Restaurant value proposition (sales sheet numbers)
$40 order: marketplace at 25% → restaurant keeps ~$30 (minus processing in some plans). Maple → restaurant keeps $40 − $1.46 processing ≈ **$38.54**. On 300 orders/month ≈ **$2,500/month saved**.

## 9. Product decisions log (resolved — do not reopen without new evidence)

| # | Decision | Rationale |
|---|---|---|
| D1 | Web/PWA + MCP first; native apps P1 | Checkout is a link; no app-store gate; fastest to market |
| D2 | Restaurant = merchant of record; Stripe Connect Accounts v2, direct charges, `application_fee_amount` | 0% commission promise; we never hold food money; restaurant liable for its disputes |
| D3 | Authorize at checkout, capture on acceptance | Rejections/timeouts cost the restaurant nothing; no refunds needed |
| D4 | Rent couriers (Uber Direct, DoorDash Drive), no own fleet in v1 | Gig-worker law, capital, speed |
| D5 | Direct tablet mode first, Square first POS, aggregators via BD | Self-serve APIs ship this week; partnerships take weeks |
| D6 | Guest ordering in chat (no forced login); OAuth linking for history, saved addresses, reorder | Fewer steps to first order |
| D7 | No precise addresses in chat; saved address ids or entry on our page | OpenAI guideline (coarse location only); privacy |
| D8 | External checkout default; in-chat saved-card pay P1; host-native checkout P2 | Matches OpenAI monetization rules; Claude human-in-the-loop policy |
| D9 | Same $1 fee on every channel | OpenAI rule + honesty |
| D10 | Ontario pilot; Quebec only with SRM POS, French-first, PIA | Revenu Québec mandatory billing; Bill 96; Law 25 |
| D11 | Opt-in listings only | Bites/DoorDash consent dispute; Competition Act/passing-off exposure |
| D12 | Managed OAuth provider with MCP support | Security; speed |

## 10. Compliance summary (details: `specs/10-security-privacy-compliance.md`)
- **Pricing:** all-in total before payment; no drip fees; tips optional, default none (Competition Act).
- **Tax:** restaurant collects/remits tax on its sales; platform invoices restaurants for its services with GST/HST; unregistered small suppliers blocked until CPA confirms DPO obligations.
- **Payments:** PCI SAQ-A (Stripe elements); RPAA applicability — legal to confirm (direct-charge model minimizes fund-holding).
- **Privacy:** PIPEDA program, breach log, DSR within 30 days; Law 25 PIA before Quebec users / US sub-processors for Quebec data; data in Canada by default; no profiling from conversation content.
- **Messaging:** transactional SMS/email only by default; marketing requires CASL express consent (unchecked box).
- **Language & accessibility:** EN + ZH at pilot, FR before any Quebec user acquisition and equal prominence; WCAG 2.2 AA.
- **Food:** merchant-declared allergens shown with "may be incomplete" caveat; no safety guarantees; food-safety incident pause.
- **Platform policies:** OpenAI plugin guidelines (physical goods, external checkout, no surcharges/ads, 13–17-safe, coarse location, annotations) and Anthropic directory policy (human-in-the-loop for transactions, no ads/paid placement, data minimization).

## 11. Risks & mitigations

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| Agent demand stays small | High / High | Same network on web/PWA, restaurant embeds, QR counter cards, SMS reorder; restaurants market "order us on ChatGPT" |
| Square/Google/Bites launch in Canada | Medium / High | Speed (live in weeks), opt-in exclusivity promos, Canadian compliance, multi-POS (not Square-only), Chinese-language community focus |
| OpenAI/Anthropic policy or review delays | Medium / High | Custom-connector & developer-mode pilots; web channel independent; follow guidelines literally; submit early |
| Courier provider access delayed (DoorDash Drive CA demo/review 5–10 days; Uber Direct pilot) | High / Medium | Pickup-first launch; merchant self-delivery; apply day 1 to both + Shipday/Skip DaaS as alternates |
| Delivery cost ($7–11 + surcharge) uncompetitive vs DashPass/Uber One | High / Medium | Pickup-first; larger baskets (group/office); restaurant-funded free-delivery thresholds (P1) |
| Restaurant acquisition slow | Medium / High | Door-to-door in 2–3 dense neighbourhoods; 15-min onboarding; $0 for 3 months; Square import |
| Stripe onboarding friction for restaurants | Medium / Medium | Embedded onboarding, assist calls, notification banner, pre-check documents list |
| Tax/legal misconfiguration | Medium / High | CPA + lawyer review before live (blocking open questions §12) |
| Double charge / lost order bug | Low / Critical | Invariants, idempotency, outbox, race tests, UNKNOWN-state handling, reconciliation jobs |
| Prompt injection via menu text | Medium / Medium | Sanitizer + review at publish; text is data; output limits |
| Small team overwhelmed by ops | High / Medium | Exception queue, kill switches, automation for safe actions only, on-call rota, pilot size cap |

## 12. Open questions (owner · blocking?)

| # | Question | Owner | Blocking for |
|---|---|---|---|
| Q1 | Final brand name, domain, logo (must not resemble Bites) | Founder | Public listings (not staging) |
| Q2 | Tax "Model A" (03/04) correct? Fee/delivery tax treatment, DPO obligations for unregistered vendors, Ontario $4 rule | CPA | Live payments |
| Q3 | RPAA registration needed for our model? | Payments lawyer | Live payments |
| Q4 | Merchant terms & consumer terms (refund responsibility, fee payer, data use, SLA) | Lawyer | First live restaurant |
| Q5 | OpenAI: confirm submission path for UI-bearing MCP app; "no direct checkout links" wording vs external checkout | Agent-channel lead (ask OpenAI) | ChatGPT public listing |
| Q6 | Which courier provider approves first in Canada (DoorDash Drive platform access for multi-merchant? Uber Direct Organizations API pilot) | BD | Delivery go-live |
| Q7 | Restaurant fee payer default: customer $1 (Bites app-store wording) vs $1 each side (Bites website/TechCrunch)? We chose customer-pays; revisit after 50 restaurants | Founder | No |
| Q8 | Stream/Deliverect partnership terms for Canada | BD | P1 POS coverage |
| Q9 | Pilot neighbourhoods and first 10 restaurants list | Founder | Pilot |
| Q10 | Support hours for pilot (proposal 11:00–23:00 ET daily) | Founder | Pilot |
| Q11 | Can Square/Clover orders be marked "paid externally"? Otherwise the ticket carries "PAID — DO NOT CHARGE" (02) | Tech lead (sandbox test) | POS mode go-live |
| Q12 | Courier sandbox facts: lookup by our external id, webhook names/signing, quote lifetimes, undeliverable-food disposal (05 DLV-020) | Tech lead (sandbox test) | Delivery go-live |
| Q13 | Which POS systems are SRM-certified for Quebec, and Deliverect/Stream per-order price (target ≤ $0.25) | BD | Quebec; P1 POS |
| Q14 | Privacy assessment for US-region web functions (Vercel) and other US sub-processors; PCI SAQ-A script controls (10) | Privacy lawyer / PCI assessor | Quebec; public launch |

## 13. Timeline

**Reality of "this week" (Dec 21–27, includes Dec 25–26 holidays):** coding agents can build and verify the full P0 system on staging in ~7 working days if the spec is followed and accounts are ready day 1. What cannot be finished by humans' or agents' effort alone this week: OpenAI/Anthropic directory approval (no review SLA), courier production access, POS partner agreements, CPA/legal sign-off, restaurant Stripe verification.

| When | Milestone | Exit criteria |
|---|---|---|
| Day 0 (today) | Accounts & access | Stripe platform + sandboxes, OAuth provider tenant, cloud + DB in ca-central-1, Google Maps key, Twilio, domain, OpenAI developer org verification started, Uber Direct + DoorDash Drive sandbox applications, Square developer app |
| Days 1–7 | **Build P0 on staging** (`tasks/PLAN.md`) | Launch-blocking ten (§7.1) pass on staging; ChatGPT developer mode + Claude custom connector demo recorded |
| Week 2 | Pilot readiness | CPA/legal answers (Q2–Q4); 3 pilot restaurants onboarded live (pickup); production deploy with capabilities limited to pilot stores |
| Week 3 | **First real orders** (pickup) | 50 orders, 0 money incidents; submit ChatGPT + Claude listings |
| Weeks 4–6 | Delivery + growth | First courier provider live; 15–30 restaurants; P1 items (saved cards, Clover, FR) |
| Month 3 | Scale pilot | 30–60 restaurants, 1,000+ orders/month; native app decision; Quebec readiness plan |

## 14. What changed from V4.0 (the "optimized PDF")

V4.0 was a careful but runaway spec: 371 pages, 163 endpoints, 91 tables, 22 migrations, 754 acceptance cases (all NOT_RUN), 19 "freezes", and ChatGPT — the headline channel — scheduled last. V5.0 keeps its correctness ideas and cuts everything a pilot doesn't need.

| Area | V4.0 | V5.0 | Why |
|---|---|---|---|
| Channels | ChatGPT only, phase D (last) | ChatGPT + Claude + any MCP host, built in week 1 | Distribution is the product |
| Tools | 11 + 4 guest (blocked) + 2 optional | 15 tools, safe guest mode, MCP Apps widgets, P1 in-chat saved-card pay | Smooth ordering within host rules |
| Addresses in chat | Address ids | Ids or postal code; exact address on our page | OpenAI coarse-location rule |
| Payment timing | Capture then send to kitchen | Authorize → capture on accept; partial capture for substitutions | No refunds for rejections |
| Fee routing | 4 routes incl. B2B invoice, approval workflow | Application fee only; fee policy table with notice period | Simplicity |
| Delivery | Own courier network, dispatch, earnings, DPWRA payroll | Uber Direct / DoorDash Drive + merchant drivers | Asset-light, legal |
| Dine-in | Bookings, tables, physical state, location leases | Removed (P2+) | No revenue |
| Catalog | Publication heads, dirty epochs, identity quarantine, sticky pause | Versioned menus + stable keys + 86 table + atomic publish | Same safety, 10% of the complexity |
| Release control | Ed25519 dual-signed evidence bundles | Capabilities (kill switches) + CI gates + audit log | Startup-appropriate |
| Central AI ops | Proposal/approval framework for 2 actions | Read-only AI suggestions; 2 safe automations | Focus |
| Tests | 754 manual NOT_RUN cases | ~100 edge cases + ≥ 80 acceptance scenarios, automated; agent evals | Executable |
| Stack | Suggested only | Pinned stack, repo layout, ADRs | Agents can build it |
| Gaps filled | — | Tax engine, Quebec SRM, CASL/AODA/Bill 96, fraud limits, GTM, unit economics, UX/design system, Claude, reviewer accounts | Research 2026-12-20 |

Retained from V4.0 (good ideas): separate payment/fulfillment/refund/exception state dimensions; immutable quote snapshots with hashes; one cart → one checkout → one order; idempotency keys and effect keys; outbox/inbox; never auto-retry unknown outcomes; merchant-of-record direct charges; allergen honesty; capability switches that fail closed; no paid ranking.

## 15. Glossary
**Agent/host** — ChatGPT, Claude or other assistant calling our MCP server. **MCP Apps** — standard for interactive UI widgets inside agent hosts. **Direct charge** — Stripe charge created on the restaurant's connected account. **Application fee** — the part of a direct charge the platform keeps. **Effect key** — deterministic idempotency key sent to a provider. **86** — mark an item sold out. **SRM** — Quebec's mandatory sales recording module. **DPO** — GST/HST distribution platform operator rules. **DaaS** — delivery-as-a-service (Uber Direct, DoorDash Drive). **Capability** — fail-closed feature switch scoped by global/province/city/store/channel.
