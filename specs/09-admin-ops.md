# 09 — Admin & Operations Console (`/admin`)

> Status: **Approved for build** · Owner: Ops lead · Supersedes V4.0 ch. 26–27, 109, 124, 141, V2.4 (central AI), V2.6 (fee governance), V3.5 (signed release evidence — replaced by audited capability switches)
> Goal: **one operator can run the pilot city** with this console, a phone and the runbooks below.

## 1. Access & roles

- Route group `(admin)` in `apps/web`, served only on `admin.<domain>` (separate cookie scope, `SameSite=Strict`). Admin API routes under `/v1/admin/*` reject any token without an admin role.
- Sign-in: same identity provider + **mandatory phishing-resistant MFA** (passkey/WebAuthn; TOTP fallback). Session 8 h idle-out 30 min. Re-auth (≤ 5 min old) for: capability changes, fee policies, refunds > $100, role changes, reviewer account creation.
- **Built:** a staff passkey or TOTP is the second factor. Another ADMIN resets both at `/admin/access`, and every ADMIN is told. Five wrong codes lock TOTP for 15 min, doubling up to 24 h, with an email to every ADMIN. `/admin` and `/v1/admin` answer only on `ADMIN_HOST`, and admin writes need `Origin` = `ADMIN_ORIGIN`. Runbook: `docs/runbooks/admin-mfa.md`.
- **Built (sessions and devices, SEC-013):** every session remembers the browser's own name (control characters removed, 300 characters at most) and the address it was opened from (the audit log's trusted source; never a raw `X-Forwarded-For`); both are forgotten when the session ends (0066). Staff of any role read their own working sessions at `GET /v1/admin/sessions`, end one with `DELETE /v1/admin/sessions/{id}` (not theirs → 404) and all the others with `POST /v1/admin/sessions/revoke-others`. A request with the header `X-Maple-Background: 1` (a page that polls by itself) is answered while the session lives but never moves an ADMIN session's 30-minute idle clock.
- **Built:** a session that runs out without a sign-out has its browser name and address cleared by the worker within the hour (`sessions.devices` sweep), so neither outlives the session.
- **Built (sign-in trail on the audit log):** `auth.admin_session` (a console session opened: which second step, and whether it was a step-up), `auth.sign_out` (a member of staff signed out), `session.revoke`, `session.revoke_others`, `mfa.code_wrong` (each wrong code or passkey check, never the code) and `mfa.locked`. The last two are written by `SYSTEM` about the person, outside the 60-writes-a-minute limit: they are not the person's own writes and must not be able to use up their budget or keep a miss from being counted.
- Optional IP allowlist (env `ADMIN_IP_ALLOWLIST`) for production. **Built** on the api: comma-separated addresses and CIDR blocks, IPv4 and IPv6; a malformed entry stops the start; when set, `/v1/admin/*` answers 404 to every other address (the address the audit log records: the edge's header or our web server's word, never `X-Forwarded-For`).
- **Built:** one gate in front of every `/v1/admin/*` route answers 404 unless the session's user has an active staff role, whatever the handler behind it checks. `GET /v1/admin/me` and `/v1/admin/mfa/*` open with the role alone; everything else needs the second step too. The staff API is not in the public `/v1/openapi.json`.
- **Built:** ADMINs give, change and take away roles in the console (§12). Each needs the second step ≤ 5 min old and a reason, is audited (`staff.grant`, `staff.role`, `staff.revoke`) and emailed to every ADMIN. Nobody changes their own role; the last ADMIN can't be demoted or removed; a new or returning person has no second step and must set one up first; taking a role away ends every session and erases the staff passkeys and authenticator.
- **Built:** the second step ≤ 5 min old is also needed to reveal a customer's phone or email and to export the audit log.
- **Built (the person is told):** when a role is given, changed or taken away, the person concerned gets their own email besides the one to every ADMIN: what changed, the role, and who to ask (reply to the email, or a DJL Order admin). Plain text, in the person's language, no link, and never the reason the admin typed (that stays in the audit log). Queued with the change (`staff-notice-<change>:<user>:<time>`), sent after commit; a person whose account is not active is not written to.
- **Built (a warning before the session ends):** `GET /v1/admin/sessions/current` answers `{now, idle_ends_at, ends_at}` for the session in use. The console asks with `X-Maple-Background: 1` (once a minute, every 15 s near the end), which is not activity, and shows a notice under the top bar from 5 minutes before the idle end: "Stay signed in" (the same read without the mark, so the idle end moves) and "Sign out". Near the 8 hours the notice only says when: that end cannot be moved. When the API no longer knows the session (run out, or ended from another device: that read and `GET /v1/admin/me` both answer 404), the browser goes to `/sign-in?next=/admin&ended=1`, which says "You were signed out. Your session ended."

| Permission | SUPPORT | OPS | FINANCE | ADMIN |
|---|---|---|---|---|
| View orders, customers (masked PII), stores, timelines | ✓ | ✓ | ✓ | ✓ |
| Reveal full customer phone/email/address (logged, reason required) | ✓ (own cases) | ✓ | — | ✓ |
| Support cases: triage, reply, close | ✓ | ✓ | — | ✓ |
| Refunds | ≤ $50 | ≤ $100 | ≤ $100 | any (2nd approver if > $100) |
| Cancel order after acceptance (support cancel) | ✓ | ✓ | — | ✓ |
| Resolve order exceptions | customer reports (not a colleague's); read the rest | ✓ | payment types | ✓ |
| Store approval / suspend / retire | — | ✓ (approve needs ADMIN co-sign in pilot) | — | ✓ |
| Pause/resume any store | — | ✓ | — | ✓ |
| Capabilities (kill switches) | — | turn **OFF** only | — | ON/OFF |
| Places (§3.4) | — | **close** only | — | open/close, tick the checklist |
| Fee policies | — | — | propose | approve |
| Reconciliation queue, statements | — | — | ✓ | ✓ |
| Reviewer (`review_mode`) accounts | — | ✓ | — | ✓ |
| Admin user & role management | — | — | — | ✓ |
| AI ops assistant suggestions: view / approve | ✓ / per own perms | ✓ | ✓ | ✓ |

Every admin write → `audit_log` with `before/after`, `reason` (required free text ≥ 10 chars for sensitive actions), `request_id`, actor IP. Audit log viewer `/admin/audit` (filter by actor/target/action and by time, CSV export; each row shows the actor IP).

## 2. Merchant & store review (`/admin/stores/review`)

Queue of `READY_FOR_REVIEW` stores, oldest first; SLA target 1 business day.

**LIVE checklist** (all must be green; each item auto-checked where possible, else a reviewer tick with note):
| # | Check | Source |
|---|---|---|
| 1 | Merchant agreement accepted by an OWNER member | `merchants.agreement_*` |
| 2 | Stripe `card_payments` = active; Apple Pay domain registered (warning only) | `stripe_accounts` |
| 3 | GST/HST number present and format-valid (or `merchant.unregistered_allowed` ON for this merchant) | merchants |
| 4 | Store phone verified; address geocoded `ROOFTOP` | stores |
| 5 | Published menu with ≥ 1 available item; no blocking validation errors; allergens UNKNOWN ratio shown | menu_versions |
| 6 | **Price spot-check:** reviewer compares 5 random items against the restaurant's own website/in-store menu photo; mismatch → request changes (protects the in-store-price promise) | manual |
| 7 | Hours set; at least one fulfilment mode; pickup instructions present if pickup | stores |
| 8 | Delivery zones sensible (≤ 10 km radius; polygon not crossing water/highways P1) | delivery_zones |
| 9 | Photos: rights checkbox ticked; no stock-photo watermarks; no people's faces without consent | manual |
| 10 | Test order completed on the owner's device (`review_mode`) | orders (livemode=false) |
| 11 | Quebec: POS on SRM list + French names | 02 §10.8 |
| 12 | No restricted items (alcohol/cannabis/tobacco) | validator |

Actions: **Approve → LIVE** (sets `live_at`, emits `store.live`, sends go-live kit), **Request changes** (template message, store back to `DRAFT`), **Reject** (reason; owner may reapply after 30 days). Pilot rule: approval needs OPS + ADMIN (two clicks by different people).

Ongoing: `/admin/stores/:id` shows health (acceptance rate, missed orders, avg accept time, refund rate, dispute rate, POS sync age), actions **Pause**, **Suspend** (with reason; owner notified), **Retire** (only with zero open orders), **Force resync menu**.

## 3. Capabilities (kill switches) (`/admin/capabilities`)

### 3.1 Semantics (fail-closed)
`isEnabled(key, ctx)` = **AND** over every `capabilities` row matching the key and the context (GLOBAL, PROVINCE=ctx.province, CITY=ctx.city, STORE=ctx.storeId, CHANNEL=ctx.channel). **No GLOBAL row ⇒ OFF.** Any matching row with `enabled=false` ⇒ OFF. So a switch can be turned off at any level, and nothing is on unless explicitly turned on globally.
- Evaluated in `packages/core/capabilities.ts`, cached 10 s per process, cache busted by `capability.changed` event; **money paths** (`create_checkout_link`, checkout session creation, capture enqueue, refund send) re-read inside their DB transaction.
- Turning OFF stops **new** effects only; existing orders continue (captures, refunds, delivery tracking, support).

### 3.2 Keys

| Key | Default prod | Effect when OFF |
|---|---|---|
| `orders.new` | ON (GLOBAL) after go-live | No new carts → checkout; tools return `ORDERING_PAUSED` with friendly copy; web shows banner |
| `payments.new_checkouts` | ON | `create_checkout_link`/Pay disabled; existing authorizations still captured/voided |
| `channel.chatgpt` / `channel.claude` / `channel.other_mcp` | ON / ON / OFF | That host's write tools return `CHANNEL_PAUSED`; reads continue |
| `mcp.write_tools` | ON | All MCP write tools paused (reads continue) |
| `mcp.guest_carts` | ON | Guest `create_cart` returns `SIGN_IN_REQUIRED` |
| `mcp.saved_method_pay` | OFF (P1) | `pay_with_saved_method` hidden from `tools/list` |
| `delivery.uber_direct` / `delivery.doordash_drive` | per approval | That provider excluded from quotes and new dispatches (both OFF ⇒ courier delivery unavailable; pickup / own drivers still on). Also written OFF by the system when a provider circuit stays open > 15 min (05 §8) |
| `delivery.merchant_drivers` | ON | Own-driver delivery unavailable |
| Geographic rollout | — | Not a capability: provinces and cities open and close at `/admin/areas` (§3.4). An `orders.new` row at PROVINCE or CITY scope still pauses orders there, but restaurants stay visible |
| `merchant.unregistered_allowed` | OFF | Merchants without GST/HST number can't go LIVE (STORE/merchant scope exception allowed by ADMIN after CPA sign-off) |
| `ops.ai_assistant` / `ops.ai_auto_actions` | ON / OFF | Suggestions hidden / auto-actions disabled |
| `notifications.voice_calls` | ON | Twilio voice escalation off |
| `signup.merchants` | ON | Merchant self-signup closed (waitlist form instead). `/admin/waitlist` sends the one email per place once it is true: a live restaurant there, or sign-ups on again |

### 3.3 Change flow
Toggle → modal with scope picker, mandatory reason, preview "This will pause new orders for 42 stores in Toronto" (computed impact) → re-auth if needed → write row + audit + Slack/email alert to all ADMINs. OPS can only turn OFF. A history tab shows every change with actor and reason. Scheduled toggles (e.g. "turn on Montreal at 09:00") are P1.

### 3.4 Places (`/admin/areas`, S1, EC-242)
A place is open only when a person opened it. The rule is one SQL function, `place_open(province, city)` (01, migration 0053), read in each request's transaction and never cached: the province must be `OPEN`, and the city must be `OPEN` itself or have no row while the province's `city_rule` is `ALL`. No province row means closed.

| Setting | Values |
|---|---|
| Province | `CLOSED` (default) or `OPEN` |
| `city_rule` | `ALL`: every city, except those closed alone · `LISTED`: only cities opened by name |
| City | its own `OPEN`/`CLOSED`; without one it follows the province. Other names count as the same city (`city_aliases`: Scarborough is Toronto) |

- **Closed place:** its restaurants are not in search, the menu page answers `NOT_FOUND`, and new carts, quotes, checkout links and payments answer `ORDERING_PAUSED` (`reason: AREA_CLOSED`). An existing cart can still be read. Orders already placed, refunds and support carry on. `review_only` stores are exempt.
- **Checklist before a province opens:** `LEGAL`, `TAX`, `CITY_LICENCE`, `FOOD_ROLE`; Quebec also `QC_BILLING`, `QC_FRENCH`, `QC_PRIVACY`. Opening with a line unticked → `INVALID_TRANSITION` with `missing`. A tick keeps who and when, needs a note, and can't be taken back while the province is open. BC, SK and MB show "provincial tax not confirmed" (03: we charge only GST there).
- **Who:** OPS may only make fewer places sell (close, or `ALL` → `LISTED`). Only ADMIN opens and ticks. Every change needs a sign-in ≤ 5 min old and a reason, checks `expected_version`, is audited (`area.province`, `area.city`, `area.check`) and, when a place opens or closes, emails every ADMIN.
- **Before the change** the console shows how many restaurants would appear or disappear and how many carts are open at them.
- **Restaurants:** sign-up in a closed place works as a draft, says it can't go live yet and links to the waitlist. Going live needs the place open (blocker `AREA_CLOSED`). The waitlist email goes out only where the place is open.
- **Selling checks in a quote**, after the pause check: place closed → food-safety stop → no valid food licence. The last two answer `STORE_PAUSED` with `reason: SAFETY_STOP` or `PERMIT`; the words a customer reads never say why.

## 4. Order exception queue (`/admin/exceptions`)

Created by `core` whenever an order needs human judgment; `orders.exception_status = OPEN` while any exception is open. Sorted by severity then age. Each row: type, order short code, store, age, SLA timer, assigned to, last automated check result.

| Type | Raised when | Severity / SLA | Runbook (allowed actions) |
|---|---|---|---|
| `PAYMENT_UNKNOWN` | capture/void/auth outcome unknown > 10 min after automatic retrieval attempts | P1 / 15 min | **Re-query Stripe** (button) → shows PI state → apply; never "force capture" with new key; if Stripe unreachable → wait, escalate to FINANCE |
| `PAYMENT_MISMATCH` | authorized amount/currency/account ≠ quote | P1 / 15 min | PI already canceled automatically; contact customer with template "Your payment didn't go through, you were not charged"; investigate tampering |
| `CAPTURE_FAILED` | capture rejected | P1 / 5 min (kitchen may be cooking) | Call store ("stop preparing"); order canceled automatically; offer customer re-order link |
| `POS_UNKNOWN` | POS submit outcome unknown > 5 min | P1 / 10 min | **Lookup in POS** (button), call store; mark "Merchant confirms ticket exists" (→ SUBMITTED) or "Not in POS" (→ merchant accepts on tablet) |
| `POS_FAILED` / `POS_PRICE_MISMATCH` | explicit POS reject / price drift | P2 / 15 min | Ensure merchant sees tablet alert; if PLACED and no action → expires normally |
| `DELIVERY_NO_COURIER` | provider can't assign courier within 15 min of dispatch | P1 / 10 min | Re-dispatch other provider (button), ask store to self-deliver, offer customer pickup + refund delivery fee, or cancel + full refund |
| `DELIVERY_FAILED` | courier reports failed/returned | P1 / 15 min | Attribution (05 §9) → refund per matrix (04 §7.1) → resolve order (`COMPLETED`/`CANCELED`) |
| `DELIVERY_UNKNOWN` | provider status unknown > 15 min | P2 / 30 min | Re-query provider; contact provider support with `external_delivery_id` |
| `DELIVERY_PRICE` | on the restaurant's own courier account, the booking cost over $1.00 more than shown or agreed (05 §4.3) | P2 / 24 h | The delivery carries on. Tell the restaurant the amount and delivery number so it can ask the courier company; the customer pays nothing more |
| `CREDIT_MISMATCH` | the daily check finds credit entries that don't match a balance (M11 §4.3) | P1 / 60 min | New credits are paused. Change nothing by hand; a developer compares the entries |
| `CREDIT_REPEAT` | an order paid with returned credit is fully refunded again (EC-254) | P2 / 24 h | That credit has ended. Look at both orders and the customer's refunds before giving it back |
| `REFUND_UNKNOWN` | refund outcome unknown | P2 / 1 h | Re-query by refund metadata; never resubmit with new key |
| `DISPUTE_OPENED` | Stripe dispute | P3 / 24 h | Notify merchant, generate evidence pack, track deadline |
| `LATE_ORDER` | ready > 15 min after promised or delivery > 20 min after promised max | P2 / 10 min | Proactive customer message with new ETA; flag attribution |
| `ALLERGY_REPORT` | `report_order_issue` category ALLERGY_REACTION | **P0 / 5 min** | Call customer if phone available; advise emergency services; contact store; preserve evidence; legal notified |

Resolution requires a resolution code + note; reopening allowed. Automated workers keep re-checking `*_UNKNOWN` types every 2 min and auto-close them when the provider returns a definitive state (logged as `actor_kind = 'system'`).

## 5. Support console (`/admin/support`)

- Inbox of `support_cases`: filters (status, category, priority, store, channel, age), saved views ("Live orders with issues", "Waiting on merchant").
- Case page: customer summary (first name, masked contact, order count, refund count 90 d), the order timeline (`order_events`, delivery events with map), quote breakdown, payments panel (authorized/captured/refunded), conversation thread (email/SMS replies threaded by case id), internal notes.
- **Refund panel**: line picker with computed allocation (`domain/refunds.ts`), responsibility selector (Restaurant / Courier / Platform / Customer per 04 §7.1) which determines whether an application-fee refund is created, approval routing per role limits; auto-approve rules shown ("This qualifies for auto-approval: ≤ $15, first refund in 90 days").
- **Contact**: send templated message (EN/FR/ZH) by email/SMS; call store (click-to-call via Twilio, P1 masked bridge); merchant message appears on their dashboard as a banner on the order.
- Customer-facing SLAs: in-flight order issue first response ≤ 5 min (07:00–02:00 local), post-order issue ≤ 4 h, allergy ≤ 5 min 24/7 (on-call phone).

Templates (en-CA examples; all with fr-CA and zh-Hans):
| Key | Text |
|---|---|
| `refund.issued` | "We've refunded $8.50 to your Visa ••4242 for the missing Brown Sugar Boba. It can take 5–10 business days to appear. Sorry about that!" |
| `late.update` | "Your order from {store} is running about {n} minutes late. New estimate: {time}. You can cancel for a full refund if it no longer works for you." |
| `canceled.not_charged` | "{store} couldn't take your order this time, so it was canceled. You weren't charged — the temporary hold will drop off within a few days." |
| `merchant.missing_item` | "A customer reported a missing item on K7P-2QX (Brown Sugar Boba ×1). We refunded $8.50 from the order. Please double-check bagging on busy nights." |

## 6. Fee policy management (`/admin/fees`)

- List: platform default + per-store policies with effective ranges.
- Create (FINANCE proposes, ADMIN approves): payer (`CUSTOMER|MERCHANT|NONE`), amount (0–500 cents), `effective_from`, optional `effective_to`, reason.
- Rules: **increases** (or payer change to MERCHANT) require `merchant_notified_at` ≥ 14 days before `effective_from` (system sends the notice email + dashboard banner and blocks approval otherwise); decreases and `NONE` may be immediate; never retroactive; no overlapping ranges (DB exclusion constraint). Quotes reference the policy effective at quote time; a quote stays valid for its 15-minute life even if a new policy starts.
- No channel-specific fees ever (OpenAI rule and our principle): the UI has no channel selector by design.

### 6.1 Credits (`/admin/growth`, M11 §4.4, §4.5)
- **Read:** every staff role. This month's money (limit, used, waiting), what people could spend, invitations to check, what each restaurant is owed, people who stopped earning, the offer.
- **Invitations:** SUPPORT writes down what they found; OPS or ADMIN approves or refuses with a note. Never somebody who is part of it or shares a phone, email or card with either side. Flags: handed over without the code, closed by itself, same address, many at one restaurant, card not compared. That a phone line couldn't be checked is said once for the page (`docs/runbooks/phone-line-check.md`). Approving asks everything again (refund, dispute, both accounts) and pays both or nobody. Nothing can be approved while `growth.earn` is off.
- **Two people for money** (`growth_proposals`): FINANCE or ADMIN asks, somebody else approves, one of the two is an ADMIN today. Whoever asked may take it back; an ADMIN may turn it down.
- **Restaurants:** an Interac e-Transfer that was already sent is written down with Interac's reference number, once: at most what is owed when it is asked, never for their own restaurant. If a refund makes our debt smaller before the second person approves, it is still written down as it was sent and the balance goes below zero. Until then fees don't pay the same money back. The owners get an email with the amount and the number. The restaurant reads the note, so names, emails and numbers are refused.
- **Stopped people:** OPS and ADMIN allow earning again. A credit that was used before its order was refunded is shown as owed; the next credits cover it before they can be spent, also after earning is allowed again. Nobody is asked for money.
- **Offer:** two people. A new row from now on; invitations and stamp cards already started keep theirs. This month's limit follows, never below what is promised.
- **Daily check** (`growth.check`): balances and what people owe = Σ entries, reserved credits have a live payment, charged orders have a spent credit, owed = Σ entries, month used = Σ paid and set aside, every earned credit has its invitation or reward. A difference opens `CREDIT_MISMATCH`, switches `growth.earn` off and emails the ADMINs. It repairs nothing.

### 6.2 The path of an invitation (top of `/admin/growth`)
- **Read:** every staff role, like the page: `GET /v1/admin/growth/funnel?days=7|30|90`, 30 when it isn't said, nothing else may be asked. Four reads in one repeatable-read, read-only transaction. Nothing is written and nothing is audited: the answer is counts and amounts.
- **Which invitations:** those used (`referrals.joined_at`) in the last 7, 30 or 90 days, just after the period's first moment up to and including now, wherever they have got to since. So every step is part of the one before, and a share never passes 100%. With a week to wait after the order, the 7-day view shows almost nobody paid. Opening a link and a join that was refused leave no row, so joining is the first step.
- **Steps:** joined → first order counted (`order_id` is set) → week over, credit earned (`REVIEW`, `PAID`, `REVERSED`; `ORDERED` and `QUEUED` once `pay_after` has passed; or refused at or after `pay_after`) → both paid (`PAID`, `REVERSED`). For each step after the first: its share of the step before in hundredths of a percent (null when that step is empty), how many of the step before still wait (no finished order yet; in their week; week over and not paid yet, because a person has to look, the budget is used up or earning is off), and how many ended. Step + waiting + ended = the step before. How many wait for next month's budget (`QUEUED`) is given once for all steps.
- **Why they ended:** `refuse_reason`, counted. One this code doesn't know is counted as `OTHER`. Paid and then taken back after a refund or dispute (`REVERSED`) is counted by itself.
- **Money**, in cents and for both people together: earned (under the offer each started with), not paid yet (of what was earned), and paid and taken back as `credit_entries` say. Sums leave Postgres as text, not `int4`, and are checked with `toJsonCents`. The page shows what the server sends and works out no amount.
- **Who brings people in:** how many people invited somebody; how many of them brought one friend, two to four, five or more; and the five with the most friends by their place in the list: joined, order counted, paid, ended, share of all. With fewer than five inviters in the period (`FUNNEL_INVITERS_MIN`) no place is sent and the page says why: among so few a place is a person, and the invitations to check on the same page show masked emails. No id, name, email, phone, code or order. Who is behind an invitation is shown only where it is checked (§6.1).
- **Kinds:** there is one kind of invitation, a customer invites a customer. Restaurants are not invited with a link, so nothing is split.
- **Page:** one chart in ink, a bar per step against the first; reasons and inviters as plain lists under it. It reads again when another period is picked, when somebody tries again after a failed read, and after a decision on the page; there is no timer. If the read fails the rest of the page still opens.
- Tests: `growthFunnel.int.test.ts` (every figure of the three periods, who may read, what leaves the API), `referralFunnel.test.ts`, `funnelRows.test.ts`.

## 7. Finance & reconciliation (`/admin/finance`)

- Daily dashboard: GMV, orders, application fees (expected vs Stripe-reported), delivery costs vs recoveries, tips passed through, refunds by responsibility, platform credits, contribution per order, card dispute rate.
- **Reconciliation queue** (`reconciliation_items`) populated by `finance.daily` (04 §11): `APP_FEE_MISMATCH`, `MISSING_APP_FEE`, `ORPHAN_STRIPE_CHARGE` (charge on a connected account with our metadata but no order), `DELIVERY_COST_MISMATCH` (provider invoice ≠ `deliveries.cost_cents`), `DELIVERY_CHARGE_WITHOUT_ORDER`, `REFUND_UNMATCHED`. Actions: annotate, attach evidence link, resolve with code (`TIMING`, `PROVIDER_ERROR_CLAIMED`, `WRITE_OFF`, `MERCHANT_CREDIT`), export.
- **Monthly merchant statement** job (1st of month 06:00 ET) → CSV per merchant, stored in object storage, link emailed and shown in `/m/finance`. Columns: `period, merchant_legal_name, merchant_gst_hst, store, order_date_local, short_code, order_id, channel, fulfillment_type, food_subtotal, service_fee, service_fee_payer, service_fee_tax, delivery_fee, delivery_tax, courier_tip, application_fee_total, application_fee_refunded, platform_credit, maple_gst_hst_number`. Totals row. P1: PDF tax invoice with Maple's GST/HST (and QST) registration numbers.
- **Built (2026-12-28):** `/admin/finance` for FINANCE and ADMIN: sales, our fee, fee given back, couriers on our own bill, credits and what is left, per Toronto day for 7, 30 or 90 days, and per order on average; the open differences with a reason to close them (fresh code, audited, no money moves). `finance.refunds` compares every night the fees we gave back over five weeks and files `REFUND_UNMATCHED`. Tax and tips inside our fee are not split out. The delivery kinds wait for the couriers' invoices. Tests: `adminFinance.int.test.ts`, `financeView.test.tsx`.
- Provider invoices (Uber Direct, DoorDash Drive monthly) uploaded or pulled via API (P1) and matched.

## 8. Reviewer accounts (`/admin/reviewers`)

Create reviewer user: email, display name, host (`CHATGPT`/`CLAUDE`/`OTHER`), password (generated 20 chars, shown once), `review_mode = true`, expiry date (default 30 days). Manage the internal **Maple Test Kitchen** stores (visible only to `review_mode` users; Stripe test-mode connected account; auto-accept after 20 s; auto-ready after 60 s; pickup code shown). View reviewer orders (`livemode = false`). Rotate/revoke passwords after each review cycle. Reviewer accounts can never see live stores, and live users can never see test stores (RLS + search filter + test).

## 9. AI ops assistant (default ON for suggestions, OFF for auto-actions)

- Runs in `apps/worker` on a schedule (every 5 min) and on exception creation; uses the latest Claude model via the Anthropic API with **read-only tools** over our data (orders by id, exceptions, store health, provider status pages) — no write tools except the whitelist below.
- Output: suggestions on exception/case pages ("Likely cause: Square API 5xx for this location since 18:02; 3 orders affected. Suggested: pause store 30 min and call owner. [Apply] [Dismiss]") and drafted customer/merchant messages that a human must send.
- **Automatic actions allowed** (only if `ops.ai_auto_actions` ON; each reversible, logged, and notifies OPS + store owner): (1) refresh menu cache / search index for a store; (2) trigger POS catalog resync; (3) pause a store for 30 min when its POS connection is `DEGRADED` **and** ≥ 3 failures in 10 min **and** tablet-accept fallback also failed (no device heartbeat). Max 3 auto-actions per store per hour.
- **Never** (hard-coded denylist, not prompt-based): capture, void, refund, application-fee refund, fee changes, capability changes, merchant/payment account changes, messaging customers or merchants without human send, deleting data, deployments.
- Logging per run: model id, prompt version, input object ids (no PII), suggestion text, action taken, approver, outcome. Monthly token budget alert at 80%.

### 9a. Asking the assistant (`/admin/assistant`, ADMIN only)

A page where an ADMIN asks about the network in words. Behind `ops.ai_assistant` (off ⇒ the API answers 404 and the page says it is off). Each question is one Claude API request from `apps/api`, made outside any transaction, with **no tools at all**: the model is handed a snapshot read as that ADMIN a moment before (the live board of §11 and the database figures of §11a: counts, restaurant names and cities, switch keys) and returns text. It cannot look anything else up and cannot change anything, so the "never" list above holds by construction. Text inside the snapshot is data, never instructions. No customer, order or payment detail is in the snapshot. Nothing typed and nothing answered is stored: the audit row `assistant.ask` holds the prompt version, the mode and two sizes. Usage (model, tokens, outcome) goes to the log without text. One person may ask 20 times in 5 minutes. The key is `OPS_ASSISTANT_API_KEY` (its own key and workspace); without it the page says "not connected", and local development answers with a stand-in that calls nobody. Each question's tokens are also written to the run log (§9b), without text, so the monthly budget counts them. The scheduled suggestions are built (§9b); automatic actions are not.

### 9b. What is built of §9 (2026-12-24)

**Built.** The worker job `assistant.suggest` runs every 5 minutes behind `ops.ai_assistant`. Each tick takes at most three open exceptions (most severe, then oldest) that have no suggestion for their present facts (`md5(type || details)`), and asks the model once for each, outside any transaction. The model gets four reads and nothing else: `get_exception`, `get_order {order_id}` (this item's order or one of the same restaurant), `get_store_health`, `get_provider_status`. Each read is one `READ ONLY` transaction over our own tables, bound in code to the run's exception, order and restaurant. No read selects a phone, an email, an address, a customer's name or anything a customer typed. Text written by a restaurant or a provider is cleaned per `02` and withheld whole when it reads like an instruction or holds a phone number, an email or a street address; a recorded fact whose key names a person's detail (`customer_name`, `email`, …) is left out; it travels only inside tool results marked as data. The fixed prompt (`ops-suggest-v1`) is the only instruction.

- **Suggestion.** Plain text, at most 2,000 characters, with every invisible or reordering character (zero-width, bidirectional, tag, other default-ignorable) removed before it is read or stored, shown on the exception sheet and, for a customer report or an allergy report, on the support case. Whoever may act on the item may **Dismiss** it (audit `assistant.suggestion.dismiss`); it stays in the run log.
- **Apply** is offered only when the model names the one step the console already has for that kind of item: `PAYMENT_UNKNOWN` → ask the payment provider again, `POS_UNKNOWN` → mark as confirmed, `DELIVERY_NO_COURIER` → look for a courier again, `DELIVERY_UNKNOWN` → ask the delivery provider again. Pressing it opens the same form as the sheet's own button and runs the person's own exception action (role, version, reason, second proof, audit row), then records who applied it (audit `assistant.suggestion.apply`). It is refused when the item's facts changed since the suggestion was written, when the item is closed, and when the version the person saw is no longer the item's. If the action was carried out but the run could not be marked, the person gets the action's result and `assistant.apply_not_recorded` is logged. Any other suggestion has no Apply; the reason is logged as `assistant.apply_left_out` (`NO_STEP_NAMED`, `KIND_HAS_NO_STEP`, `NOT_THIS_KINDS_STEP`).
- **Run log** (`ai_ops_runs`, migration 0070): model id, prompt version, ids of what was read (no text, no PII), suggestion text, step offered and whether applied and by whom, outcome (`SUGGESTED`, `NOTHING`, `DECLINED`, `CUT_SHORT`, `FAILED`, `UNKNOWN`; `ANSWERED` for a §9a question), input and output tokens, who dismissed it and when. Rows are never deleted. Only the system role reads or writes the table.
- **Unknown outcomes.** The row is written `PENDING` before the request. A timeout or 5xx after send becomes `UNKNOWN` and is not retried by the SDK; the item is asked about again no sooner than 30 minutes later, at most 4 times in 24 hours, and the tick stops at the first failure. A `PENDING` row older than 10 minutes (a worker that died) is marked `UNKNOWN`.
- **Monthly budget.** `OPS_ASSISTANT_MONTHLY_TOKENS` (default 10,000,000; api and worker) is the allowance for a UTC calendar month, questions and suggestions together, input plus output tokens. At 80% every ADMIN gets one email for the month (`admin.alert`, effect key `assistant-budget:<YYYY-MM>`). At 100% the scheduled job asks nothing more until the month ends and logs `assistant.suggestions.stopped`; a person's question on §9a is still answered. The Assistant page shows the count, the share and the state.
- **No key.** In production the worker asks nothing (the job still compares the count, since questions spend from it). On a machine that says it is `local` or `ci` a stand-in writes practice suggestions and calls nobody.

**Not built.** Automatic actions: `ops.ai_auto_actions` has no row and no code reads it, and the model has no tool that writes, so the "never" list holds because there is nothing to call. The run on exception creation (the 5-minute tick finds new items). Drafted customer or merchant messages. Suggestions for items other than exceptions (reconciliation items, restaurants in review).

## 10. Alerts & on-call

Routing: PagerDuty/Opsgenie (or Twilio SMS in pilot) to the on-call operator; Slack `#ops-alerts` mirror.

| Alert | Condition | Sev |
|---|---|---|
| Payments webhook lag | Stripe webhook processing p95 > 60 s for 5 min, or `inbound_webhooks` unprocessed > 20 | P1 |
| Checkout failure spike | payment authorization success rate < 85% over 30 min (≥ 20 attempts) | P1 |
| Order accept stall | any PLACED order within 30 s of deadline with no device heartbeat for the store | P2 |
| Missed-order rate | > 10% of orders expired in last hour (≥ 10 orders) | P1 |
| Exceptions backlog | any P1 exception older than its SLA | P1 |
| Allergy report | any `ALLERGY_REPORT` | P0 (phone call) |
| POS degraded | any connection DEGRADED > 15 min during open hours | P2 |
| Delivery no-courier | ≥ 2 `DELIVERY_NO_COURIER` in 30 min in a city | P2 |
| MCP error rate | tool error rate (5xx + unexpected) > 2% over 15 min | P2 |
| Webhook signature failures | > 5/hour from one provider | P2 (security) |
| DB / queue health | outbox `PENDING` age > 2 min, pg-boss DLQ > 0, DB CPU > 80% 10 min, replication lag | P1 |
| Capability changed | any change | info |

Each alert links to a runbook page in `docs/runbooks/<alert>.md` (to be written with the alert).

## 11. Ops dashboards

Live board (`/admin`): orders in flight by stage, per-store accept time & missed count (last 2 h), delivery in progress with late flags, open exceptions by type, capability summary. Channel funnel (06 §14) per host/day. Store league table (acceptance rate, refund rate, ratings P1).

### 11a. System health (`/admin/system`, OPS and ADMIN)

How the API process that answered is doing, read again every 10 s while the page is open: processor share of this process and the machine's load, memory (process, heap against its limit, machine), event-loop delay, disk of the volume it runs from, database size and connections against the limit, outbox work that is due and the age of the oldest, and requests per minute for the last hour with server errors and answers that took a second or more. The figures are kept in memory per instance (a restart starts from zero; each instance has its own) and hold counts only: no caller address, no path, no customer or order. Health probes are not counted. The build each console page loaded with is shown in the side list; `GET /v1/admin/build` is read again every 5 min and, when the commit differs, a line offers to reload (nothing reloads by itself). These reads carry `X-Maple-Background: 1` and do not keep a session alive (§1). Alerts stay in §10: this page is for looking, it pages nobody.

**Every running instance (0071).** The page also lists every process that reported in the last hour, grouped by service (API, MCP server, worker), because one answer from one API instance says nothing about the others. Each process writes one row to `service_health` about once a minute (the first within seconds of its start), from a timer and never from a request or a job: a random id made at that start, the service, the commit it runs, when it started, processor share, load, memory, event-loop delay, disk, and how many requests it answered since its last sample with how many were 5xx and how many took a second or more. The worker answers no requests, so it reports job runs and the runs that threw; the MCP server counts HTTP answers, so a tool error returned inside a 200 is not an error here. An answer is counted under the status the caller got, so a refusal (404, 409) is not an error. Health probes are not counted. No caller address, path, id of a person or request body is stored. A write that fails is logged once (`fleet.sample_failed`) and changes nothing else; that sample is lost and the line in the chart is broken there. The database's clock stamps each row, so an instance with a wrong clock cannot look fresh. An instance is **reporting** while its last sample is at most 150 s old and **silent** after that (stopped, replaced by a deploy, or stuck); it leaves the list an hour after its last sample. A service with no instance reporting says so in red. Each row shows the commit, so a deploy that is half way is visible: when the reporting instances run more than one commit, a line names each commit and how many run it. Three small charts per instance show the hour: requests (or job runs) a minute, processor, memory. Their width is always the whole hour and their height starts at nothing, so a late start, a silence and a quiet processor look like what they are; each has its lowest, highest and latest figure in words for screen readers. At most 20 instances of each service are listed, the reporting and newest first. The instance that answered the page is marked. `GET /v1/admin/system` carries this as `fleet` beside the fields it had, and `instance_id` names the instance that answered. The api and the mcp server may only add rows (`app_rw`: INSERT, no read); the admin services read them and the worker deletes rows older than 24 hours every hour (`fleet.sweep`). A role that may not see the page (SUPPORT, FINANCE) gets 404 from this route, like someone with no role. Only the three `main.ts` files start the samples: a one-off script or a test that builds a container (`test:invariants`) writes nothing.

## 12. Admin API surface (`/v1/admin/*`, admin session + CSRF, `Idempotency-Key` on writes, every write audited)

| Method | Path | Role |
|---|---|---|
| GET | `/v1/admin/stores?status=READY_FOR_REVIEW` · `/stores/{id}` | OPS+ |
| POST | `/v1/admin/stores/{id}/actions` `{action}`: `approve`, `request_changes`, `reject`, `pause`, `suspend`, … | OPS / ADMIN |
| POST | `/v1/admin/stores/{id}/route-switch` | ADMIN (02 §10.6) |
| GET/PUT | `/v1/admin/capabilities` · `/capabilities/{key}` | read OPS+, write per §3.3 |
| GET | `/v1/admin/areas` · `/areas/impact?province=&city=&status=&city_rule=` | OPS+ (§3.4) |
| PUT | `/v1/admin/areas/{province}` · `/areas/{province}/cities` · `/areas/{province}/checklist` | close: OPS, open and tick: ADMIN (§3.4) |
| GET | `/v1/admin/exceptions?status=OPEN` · `/exceptions/{id}` | SUPPORT+ |
| POST | `/v1/admin/exceptions/{id}/actions` `{action}` | per runbook (§4); actions: `requery_payment`, `requery_pos`, `requery_delivery`, `redispatch`, `mark_pos_confirmed`, `cancel_order`, `resolve` |
| GET/POST | `/v1/admin/support/cases` · `/cases/{id}/messages` | SUPPORT+ |
| POST | `/v1/admin/orders/{id}/refunds` | role limits (§1) → may create `approval_requests` |
| POST | `/v1/admin/approvals/{id}/approve` · `/reject` | second approver ≠ requester |
| POST | `/v1/admin/orders/{id}/reveal-pii` | `{field, reason}` → value returned once, audited; second step ≤ 5 min old |
| GET/POST | `/v1/admin/fee-policies` | FINANCE propose, ADMIN approve |
| GET/POST | `/v1/admin/reconciliation` · `/reconciliation/{id}/resolve` | FINANCE+ |
| GET/POST | `/v1/admin/reviewers` | OPS+ |
| GET | `/v1/admin/audit?actor=&target=&action=&from=&to=` | ADMIN. `from`/`to`: a UTC day (`2026-12-24`, `to` includes the whole day) or an instant with offset; `from` ≤ `to`. Rows carry `actor_ip` |
| GET | `/v1/admin/audit/export` (same query) | ADMIN, second step ≤ 5 min old; CSV with an `actor_ip` column; the export is audited |
| GET | `/v1/admin/staff` | ADMIN |
| POST | `/v1/admin/staff` `{email, role, reason}` | ADMIN, second step ≤ 5 min old → staff list. Audit `staff.grant` |
| PUT | `/v1/admin/staff/{id}/role` `{role, reason}` | ADMIN, second step ≤ 5 min old → staff list. Audit `staff.role`; the same role again is a no-op |
| POST | `/v1/admin/staff/{id}/revoke` `{reason}` | ADMIN, second step ≤ 5 min old → staff list. Audit `staff.revoke` |
| POST | `/v1/admin/staff/{id}/reset` `{reason}` | ADMIN, second step ≤ 5 min old → staff list. Audit `admin.mfa_reset` |
| GET | `/v1/admin/system` | OPS / ADMIN (§11a) |
| GET/POST | `/v1/admin/assistant` · `/assistant/ask` | ADMIN (§9a) |
| GET | `/v1/admin/exceptions/{id}/suggestion` | SUPPORT / OPS / FINANCE / ADMIN → `{suggestion \| null}`; `apply` only for a role that may act on the item (§9b) |
| GET | `/v1/admin/support/cases/{id}/suggestion` | SUPPORT / OPS / ADMIN (§9b) |
| POST | `/v1/admin/assistant/suggestions/{id}/dismiss` | the role that may act on the item. Audit `assistant.suggestion.dismiss` |
| POST | `/v1/admin/assistant/suggestions/{id}/apply` `{action, …}` | body and rules of `POST /exceptions/{id}/actions`; `action` must be the step offered. Audit: the action's own row and `assistant.suggestion.apply` |
| GET | `/v1/admin/assistant/budget` | ADMIN → month, allowance, tokens used, state `OK` / `WARNED` / `STOPPED` (§9b) |
| GET | `/v1/admin/build` | any staff role (§11a) |
| GET | `/v1/admin/growth/funnel?days=7\|30\|90` | any staff role (§6.2); counts and amounts only |
| GET | `/v1/admin/sessions/current` | any staff role → `{now, idle_ends_at, ends_at}` (§1); with `X-Maple-Background: 1` it is not activity |

Staff role changes refuse with `details.reason`: `OWN_ROLE` (403 `ROLE_NOT_ALLOWED`: your own role), `LAST_ADMIN` (409 `INVALID_TRANSITION`), `ALREADY_STAFF` (409: change the role instead), `ACCOUNT_NOT_ACTIVE` (409: the account is locked or being deleted). An unknown person is 404.

Admin API is never exposed through MCP, never callable with consumer or merchant tokens, and rate-limited: 60 audited writes a minute per person, 600 requests a minute per session, and 10 answers a minute to the second step (`/v1/admin/mfa/verify`, `/v1/admin/mfa/passkeys/check`) per session and per address. Over a limit: 429 `RATE_LIMITED`, `retryable`, `details.retry_after_s`. The limits apply after the gate, so a caller without a role sees 404 and never 429.

**`Idempotency-Key` (built).** Every `POST`, `PUT`, `PATCH` and `DELETE` under `/v1/admin` needs the header (8–128 of letters, digits, `_ . : -`; missing or malformed → 400). The gate stores it in `idempotency_keys` per person (`user:<id>`, operation `admin.write`) with a hash of method, path, query, the caller's role and the body:

- the same key with the same request → the first answer again, with the header `Idempotent-Replayed: true`; the handler does not run, so nothing is changed, audited or queued twice;
- the same key with another body, another path, or after the person's role changed → 409 `IDEMPOTENCY_CONFLICT`; so is a second request while the first is still running;
- only a 2xx answer is kept: for a day, or 30 days under `/v1/admin/orders`, `/growth` and `/fee-policies`. Any refusal (4xx: `STEP_UP_REQUIRED`, a wrong field, a rule) gives the key back, so the console answers the second step and sends the same change again under the same key;
- a server error (5xx, also `RETRYABLE` when the database went away) keeps the key: the change may have been committed. The same key answers 409 `IDEMPOTENCY_CONFLICT` with `details.reason: IN_PROGRESS` until the claim lapses, 2 minutes after the request arrived, and the console says to reload and look first;
- one person's key is nobody else's, and a caller without a role still sees 404 before any of this.

Answers that are never kept, so these run again each time they are sent: `/v1/admin/mfa/*` and `/v1/admin/sessions*` (secrets and cookies), `reveal-pii` and `privacy-requests/{id}/actions` (a customer's data, shown once; every showing is its own audit row), `/v1/admin/support/*` (the customer's words; messages keep their own key in core), `/v1/admin/assistant/*` (nothing asked or answered is stored, §9a) and `refunds/preview` (changes nothing). The key and the work are not one transaction (admin services open their own): if the process dies between the change and storing the answer, or the outcome is unknown, the claim lapses after 2 minutes and a repeat runs again. For money that is safe because core refuses the repeat, under any key: a refund or a cancellation names the order version it was made for, a refund decision and a credit or fee decision find it already decided, a new fee or offer and an e-Transfer find the first one waiting (one per store, one Interac number once), an invitation names its version. Once a fee or offer has been decided, a repeat could at most ask again, and a second person decides.

Answers that name people are not stored either, only their status: `/v1/admin/staff*`, `/passkeys/{id}`, `/areas/*` (staff names and emails), `/growth/*` and `POST /privacy-requests` (customers' masked emails, notes about them). A repeat does nothing again and gets the same list as it is now, still with `Idempotent-Replayed: true`.

## 13. Launch-day runbook (pilot city)

1. T−7 d: all pilot stores LIVE-approved in staging with test orders; reviewer accounts rotated; on-call schedule set for the first 14 days (07:00–02:00 coverage).
2. T−1 d: production capabilities: GLOBAL `orders.new`, `payments.new_checkouts`, `channel.chatgpt`, `channel.claude`, `mcp.write_tools`, `mcp.guest_carts`, `delivery.merchant_drivers` ON; the pilot province OPEN at `/admin/areas` with its checklist ticked (§3.4); courier providers ON only if production access is granted. Everything else OFF.
3. T−1 d: Stripe live webhooks verified (test event), Apple Pay domains registered for every pilot store, Postmark/Twilio sender verification done, alert routing test page fired.
4. T 0: each pilot store places one real $5 order (staff card) end-to-end, then refunds it via `/m` (verifies capture + refund + statement line).
5. T+1 h, T+4 h, T+24 h: review funnel (06 §14), exceptions, missed orders, accept time; any P1 open > SLA ⇒ pause new stores' onboarding.
6. Rollback lever: capability OFF at the narrowest scope that stops the harm (store → city → channel → GLOBAL). Never redeploy to stop orders.

## 14. Requirements

| ID | Requirement | Acceptance criteria |
|---|---|---|
| ADM-001 | MFA enforced | Given an admin without passkey/TOTP, When signing in, Then forced enrolment before any page loads |
| ADM-002 | Role limits server-side | Given SUPPORT, When calling refund API for $60, Then 200 with the request waiting for approval; no money moves |
| ADM-003 | Two approvers > $100 | Given refund $120 requested by OPS, Then it executes only after a different person approves, one of the two being ADMIN |
| ADM-004 | LIVE checklist | Given a store with Stripe inactive, Then Approve button disabled with reason |
| ADM-005 | Fail-closed capabilities | Given no GLOBAL row for `delivery.uber_direct`, Then Uber Direct is never quoted |
| ADM-006 | Kill switch at narrow scope | Given GLOBAL `orders.new` ON and STORE row OFF for store S, Then S cannot create checkouts; other stores can |
| ADM-007 | OPS can only turn off | Given OPS role, When enabling a capability, Then 403 |
| ADM-008 | Capability change audit | Given any toggle, Then `audit_log` row with reason and an alert to ADMINs within 1 min |
| ADM-009 | Existing orders unaffected | Given `payments.new_checkouts` OFF, When a PLACED order is accepted, Then capture still runs |
| ADM-010 | Exception auto-close | Given `PAYMENT_UNKNOWN` and Stripe later returns `succeeded`, Then exception auto-resolves with system actor |
| ADM-011 | Fee increase notice | Given an increase with `effective_from` in 7 days, Then approval blocked "Merchants must be notified ≥ 14 days before" |
| ADM-012 | Reviewer isolation | Given a `review_mode` user, Then search returns only test stores; Given a live user, Then test stores never appear |
| ADM-013 | AI denylist | Given AI auto-actions ON, When the model proposes a refund, Then it is recorded as a suggestion only; no refund API call occurs (unit test on the action dispatcher) |
| ADM-014 | PII reveal logging | Given SUPPORT reveals a phone number, Then audit row with reason; reveal button absent for FINANCE |
| ADM-015 | Statement job | Given a month with 3 orders and 1 refund, Then CSV totals equal Σ of `payments.application_fee_cents` minus app-fee refunds to the cent |

## 15. Out of scope / later
Scheduled capability toggles (P1); masked phone bridging via Twilio Proxy (P1); full help-desk integration (Zendesk/Intercom) (P2 — build the in-house minimal console first); fraud scoring models (P2); multi-city ops roles (P2).

## 16. Schema deltas — merged into `01-domain-model.md` §3.3 (01 is authoritative where they differ)

```sql
CREATE TABLE platform_roles (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('SUPPORT','OPS','FINANCE','ADMIN')),
  mfa_enrolled_at timestamptz, granted_by uuid REFERENCES users(id), granted_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE TABLE order_exceptions (
  id uuid PRIMARY KEY, order_id uuid REFERENCES orders(id), store_id uuid REFERENCES stores(id),
  type text NOT NULL CHECK (type IN ('PAYMENT_UNKNOWN','PAYMENT_MISMATCH','CAPTURE_FAILED','POS_UNKNOWN','POS_FAILED','POS_PRICE_MISMATCH',
    'DELIVERY_NO_COURIER','DELIVERY_FAILED','DELIVERY_UNKNOWN','REFUND_UNKNOWN','DISPUTE_OPENED','LATE_ORDER','ALLERGY_REPORT')),
  severity text NOT NULL CHECK (severity IN ('P0','P1','P2','P3')),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED')),
  sla_due_at timestamptz NOT NULL, assigned_to uuid REFERENCES users(id),
  details jsonb NOT NULL DEFAULT '{}', resolution_code text, resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz, resolved_by_kind text, resolved_by_id text,
  version int NOT NULL DEFAULT 0
);
CREATE INDEX order_exceptions_open ON order_exceptions(severity, created_at) WHERE status <> 'RESOLVED';
CREATE TABLE reconciliation_items (
  id uuid PRIMARY KEY, run_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('APP_FEE_MISMATCH','MISSING_APP_FEE','ORPHAN_STRIPE_CHARGE','DELIVERY_COST_MISMATCH','DELIVERY_CHARGE_WITHOUT_ORDER','REFUND_UNMATCHED')),
  order_id uuid REFERENCES orders(id), external_ref text, expected_cents bigint, actual_cents bigint,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED')), resolution_code text, note text, evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now(), resolved_by uuid REFERENCES users(id)
);
CREATE TABLE approval_requests (               -- refunds > role limit, store LIVE co-sign, fee policies
  id uuid PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('REFUND','STORE_LIVE','FEE_POLICY')), target_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES users(id), approved_by uuid REFERENCES users(id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','EXPIRED')),
  reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
  CHECK (approved_by IS NULL OR approved_by <> requested_by)
);
CREATE TABLE ai_ops_runs (
  id uuid PRIMARY KEY, trigger text NOT NULL, model text NOT NULL, prompt_version text NOT NULL,
  input_refs jsonb NOT NULL, suggestion text, action text, action_status text, approved_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN review_mode_expires_at timestamptz;
```

## 17. The bell: a stored inbox (migration 0069)

The bell in the console's top bar reads a stored inbox, not the waiting queues. The side list's counts still come from the queues (§11) and are not touched by this section: a count says how much work waits now, a notice says that something happened.

**What a notice is.** A row of `staff_notices`: a kind, who it is for (a set of staff roles, or one person), what it points at (an id, or a short key such as a switch's key or a role), who caused it (staff only) and when. It holds no name, no email, no phone and no words written by a customer, a restaurant or staff. The list adds what the page needs to say it in the reader's language: the order's short code, the store's name, the exception's type, the case's category and whether it is urgent, read from the rows the notice points at at the moment of reading.

| Kind | Written when (same transaction as the event) | For | Leads to |
|---|---|---|---|
| `STORE_SUBMITTED` | An owner submits a store for review (08 §3) | OPS, ADMIN | `/admin/stores/{id}` |
| `EXCEPTION_OPENED` | An item joins the exceptions queue (§5), unless it stands behind a support case | SUPPORT, OPS, FINANCE, ADMIN | the order, or `/admin/exceptions` |
| `CASE_OPENED` | A customer's report becomes a case (§6) | SUPPORT, OPS, ADMIN | `/admin/support/{id}` |
| `CASE_REPLIED` | A customer answers on a case | SUPPORT, OPS, ADMIN | `/admin/support/{id}` |
| `SWITCH_ON` · `SWITCH_OFF` | A capability switch is changed (§3) | OPS, ADMIN | `/admin/switches` |
| `STAFF_GRANTED` · `STAFF_ROLE_CHANGED` · `STAFF_REVOKED` | A staff role is given, changed or taken away (§1) | ADMIN | `/admin/access` |
| `ROLE_YOURS` | A role is given to a person or changed | that person | `/admin/access` |
| `FEE_PROPOSED` | A fee change is proposed (§4) | FINANCE, ADMIN | `/admin/fees` |

- A writer gives each notice an event key; the same event announced twice (a retried effect, a second call) leaves one notice.
- The person who caused an event sees it in the list, already read. It never counts as unread for them.
- Not written yet: store review outcomes, fee decisions, places and area changes, growth proposals, refunds. They are on the audit log (§10) and in their own queues.

**Who reads what.** A person sees the notices addressed to their current role and the ones addressed to themselves. The database enforces it, not only the query: on these two tables even the admin services' login (`app_system`) sees only what is addressed to the person the transaction speaks for (`app.user_id`), by the role `platform_roles` holds for that person at that moment (`app_staff_role()`). A transaction that speaks for nobody, or for a person whose role was taken away, sees no rows. Read marks (`staff_notice_reads`) are each person's own. Nobody updates or deletes a notice; a restaurant's login (`app_rw`) may insert `STORE_SUBMITTED` for a store its owner owns and nothing else, and reads nothing.

**API** (behind the console gate of §1, like every `/v1/admin/*` route; all four roles):

| Method | Path | What |
|---|---|---|
| GET | `/v1/admin/notices?view=ALL\|UNREAD&before={cursor}` | 30 a page, newest first; `unread` is the caller's count, which stops at 100 (shown as "99+"); `next` is the cursor of the following page or null |
| POST | `/v1/admin/notices/read` `{ids}` or `{all: true, until}` | Marks the caller's own. An id that is not the caller's to see, or does not exist, answers 404 and marks nothing, not even the other ids. `until` is the time of the newest notice the person had on screen, so "mark all read" never swallows one that arrived since |

Marking read is not on the audit log (it changes nothing but the caller's own view) and needs no `Idempotency-Key` (marking twice is marking once).

**Page.** The bell shows the unread count, two tabs (All, Unread), "Mark all read", a dot on each unread row that marks that one, and "Show older". Each row is a link to its page. It reads the first page when the console opens, when the bell is opened, and every 60 seconds while the tab is visible; the timed read is marked `X-Maple-Background: 1`, so a tab left open does not keep an ADMIN session alive past its idle limit (§1).

**Retention.** The worker's `notices.sweep` (every 6 hours) deletes notices older than 30 days, read or not, with their read marks. Notices addressed to a person go with the person's account (`ON DELETE CASCADE`).

```sql
CREATE TABLE staff_notices (
  id uuid PRIMARY KEY, kind text NOT NULL,                     -- CHECK: the eleven kinds above
  roles text[] NOT NULL DEFAULT '{}',                          -- ⊆ {SUPPORT,OPS,FINANCE,ADMIN}; empty when addressed to one person
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,         -- the one person, or NULL (exactly one of roles / user_id)
  target_id uuid, target_key text,                             -- at least one; key ~ '^[A-Za-z0-9_.]{1,60}$'
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,       -- staff who caused it; never a customer or an owner
  event_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL                              -- whole milliseconds (the page cursor)
);
CREATE TABLE staff_notice_reads (
  notice_id uuid NOT NULL REFERENCES staff_notices(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL, PRIMARY KEY (notice_id, user_id)
);
```
