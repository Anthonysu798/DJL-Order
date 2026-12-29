# 04 — Payments: Stripe Connect (direct charges), fees, capture, refunds, disputes

> Status: **Approved for build** · Owner: Payments lead · Supersedes V4.0 ch. 19–23, 102–103, 122–123, 134–137, V2.8, V3.9
> Read the Stripe skill / current Stripe docs before coding. Pin `apiVersion` (currently `2026-09-30.endive` — confirm latest at build time). Use a `StripeClient` instance, **restricted API keys** (`rk_…`) per service, separate **sandboxes** for local, CI and staging.

## 1. Model in one paragraph

Each restaurant (merchant) has its own Stripe connected account and is the **merchant of record**. The customer pays the restaurant directly (a *direct charge* created on the connected account). Our platform earns money only through `application_fee_amount` on that charge. Food money never touches our bank account. The restaurant pays card processing on its own charges. We hold the courier-API account (Uber Direct / DoorDash Drive), so the delivery cost and the courier tip are also recovered through the application fee and paid out by us to the courier provider.

## 2. Connected account setup (Accounts v2)

```ts
// POST /v2/core/accounts  (via StripeClient)
{
  contact_email: merchant.contact_email,
  display_name: merchant.operating_name,
  identity: { country: 'ca', entity_type: 'company' },          // or 'individual' for sole proprietors
  configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
  dashboard: 'full',
  defaults: {
    currency: 'cad',
    responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' },
    locales: ['en-CA'] // or fr-CA
  },
  metadata: { merchant_id }
}
```
- Onboarding: **embedded** `account_onboarding` component inside the merchant dashboard (`/m/onboarding/payments`). Also mount `notification_banner` (required, keeps accounts healthy) and `account_management`; `payments`, `payouts`, `disputes_list` components on `/m/finance`.
- Readiness check before a store can go LIVE and before **every** checkout creation (cached 60 s, invalidated by account webhooks): `configuration.merchant.capabilities.card_payments.status === 'active'`. Never use v1 `charges_enabled`.
- Apple Pay: register our checkout domain on **each** connected account (Payment Method Domains API with the `Stripe-Account` header) right after the account is created; store `apple_pay_domain_registered`. The worker retries hourly until success.
- Existing Stripe users (restaurants that already have Stripe) — P1: connect via OAuth instead of creating a new account.

## 3. Price & fee formula (all integers, cents)

```
food_subtotal   = Σ lines (unit_price + Σ option_delta×option_qty) × qty
food_tax        = Σ per-line tax (see 03-cart §4)
service_fee     = fee_policy.amount if payer = CUSTOMER else 0                    (default 100)
service_fee_tax = tax(service_fee)                                                 (HST/GST/QST by store province)
delivery_fee    = customer-facing delivery fee (pass-through of courier quote, minus restaurant-funded subsidy)
delivery_tax    = tax(delivery_fee)
tip             = customer tip (delivery orders only; 0 for pickup in v1)
total           = food_subtotal − discount + food_tax + service_fee + service_fee_tax + delivery_fee + delivery_tax + tip
```

**Application fee (what the platform keeps from the charge):**
```
application_fee = (payer = CUSTOMER ? service_fee + service_fee_tax : 0)
                + (payer = MERCHANT ? fee_policy.amount + tax(fee_policy.amount) : 0)
                + (mode = PLATFORM_COURIER_API and billed_to = PLATFORM ? delivery_fee + delivery_tax + tip + restaurant_delivery_subsidy(+tax) : 0)
```
With `MERCHANT_DRIVERS`, the delivery fee and tip stay with the restaurant (it pays its own driver).

**`billed_to`** says whose account the courier company bills (M11). `RESTAURANT` = the restaurant connected its own Uber Direct or DoorDash Drive account: delivery fee, its tax and the tip stay in the restaurant's charge, the restaurant pays the courier company, and our fee is only the service fee and its tax. A delivery subsidy the restaurant chose is then simply its own cost and never part of our fee. It is fixed when the order is priced: `quotes.body.delivery.billed_to = "RESTAURANT"` (left out otherwise, so older hashes don't change), copied from `delivery_quotes.billed_to`. Connecting or disconnecting an account later changes no order that exists; orders and quotes from before M11 are `PLATFORM`.

### 3.1 Tax treatment ("Model A" — **requires sign-off by a Canadian CPA before go-live**)
- The restaurant is the supplier to the customer of food, the service-fee line and the delivery line; it collects and remits sales tax on all of them (its receipt shows its GST/HST/QST number).
- The platform supplies *technology and delivery-arrangement services to the restaurant* and charges the restaurant GST/HST (+QST in Quebec) on those services; the restaurant claims input tax credits. Net effect for the restaurant: tax-neutral.
- The platform issues the restaurant a **monthly tax invoice** listing every application fee (with tax) — generated from `orders`/`payments` (P0 CSV, P1 PDF).
- Tips: not taxable; passed 100% to the courier provider's tip field.
- Small suppliers: a restaurant without a GST/HST number cannot charge tax. Flag at onboarding; the CPA must confirm whether the platform must collect under the GST/HST *distribution platform operator* rules for such vendors. Until confirmed, **unregistered vendors cannot go LIVE** (capability `merchant.unregistered_allowed = false`).

### 3.2 Worked example (Toronto, ON, HST 13%, delivery via courier API)

| Line | Amount |
|---|---|
| Food (2 mains) | $40.00 |
| HST on food | $5.20 |
| Service fee | $1.00 |
| HST on service fee | $0.13 |
| Delivery fee | $6.99 |
| HST on delivery | $0.91 |
| Tip (courier) | $3.00 |
| **Customer pays** | **$57.23** |
| Stripe processing (illustrative 2.9% + $0.30) | −$1.96 (paid by restaurant) |
| Application fee to platform | $12.03 = 1.13 + 7.90 + 3.00 |
| Restaurant net | $43.24 = 40.00 + 5.20 − 1.96 |

The restaurant keeps the full menu price minus processing (~4.9% here) versus ~$12 (30%) on a typical marketplace. The platform's gross margin on this order = $1.00 (the courier cost, tax and tip pass through). This math lives in `packages/domain/pricing.ts` with these exact numbers as a unit test.

### 3.3 The same order on the restaurant's own courier account

Order of §3.2. The customer pays the same $57.23; only who keeps and who pays the courier money changes.

| | DJL Order's account (`PLATFORM`) | Restaurant's account (`RESTAURANT`) |
|---|---|---|
| Customer pays | $57.23 | $57.23 |
| Our application fee | $12.03 = 1.13 + 7.90 + 3.00 | **$1.13** = 1.00 + 0.13 |
| Stripe processing (illustrative), paid by the restaurant | −$1.96 | −$1.96 |
| Reaches the restaurant's Stripe balance | $43.24 | $54.14 = 57.23 − 1.13 − 1.96 |
| Courier company's bill: fee 6.99 + HST 0.91 + tip 3.00 | $10.90, paid by DJL Order | $10.90, paid by the restaurant |
| **Restaurant keeps** | **$43.24** | **$43.24** = 54.14 − 10.90 |
| Left for DJL Order, before its own tax | $1.00 + 0.13 HST | $1.00 + 0.13 HST |

What happens to that order next, on the restaurant's account:

| Event | Customer | Our fee | Restaurant |
|---|---|---|---|
| One $20.00 main removed at acceptance (§6) | charged $34.63 = 57.23 − 20.00 − 2.60 | $1.13, unchanged | keeps delivery, tax and tip as before |
| Courier price rises by $0.80 before booking | nothing more | $1.13 | pays the courier company $0.80 more (`restaurant_extra_cents = 80`) |
| Courier loses the food, full refund | gets $57.23 | we give back $1.13 and nothing more | bears the rest, claims it from the courier company |
| No courier, customer collects it | gets $10.90 = 6.99 + 0.91 + 3.00 | stays $1.13: that money was never in our fee | gives back what it kept for the courier; no courier bill |
| Canceled after acceptance | gets $57.23 | we give back $1.13 | refunds from its balance |

Golden tests: `priceCart.test.ts`, `acceptWithChanges.test.ts`, `refundPolicy.test.ts`; end to end: `ownCourierMoney.int.test.ts`.

### 3.4 A DJL credit (M11 §4.3)

A credit is a discount DJL Order pays for. The restaurant is always made whole: full price less its fee.

With the full total `T`, the full fee `F` and the credit `C`: the card pays `T − C`, our fee in the charge is `max(0, F − C)`, and we owe the restaurant `max(0, C − F)`.

| $25.00 of food, Ontario, pickup | Without | With $5.00 |
|---|---|---|
| Customer pays | $29.38 | $24.38 |
| Our fee | $1.13 | $0.00 |
| Restaurant gets, before card fees | $28.25 | $24.38, and we owe it $3.87 |

- **Stripe lines** can't be negative, so the credit comes off every charge line in proportion; the lines still add up to the total.
- **No fee is left out of the request.** Stripe asks for "a positive value less than the charge amount" (https://docs.stripe.com/connect/direct-charges.md?platform=web&ui=elements). Left out at capture, Stripe keeps the authorized fee, so we never lower a fee that was sent to nothing: a repayment leaves one cent.
- **Set aside** (`RESERVE`) in the transaction that starts the payment, on the page and from a chat alike. Too little left → `QUOTE_MISMATCH` with `reason: CREDIT_CHANGED`, and the page offers the new price (EC-251). A payment that ends without an order gives it back by a trigger on `checkouts`.
- **Spent and owed** only in the transaction that writes the capture (EC-252). Rejected, expired, canceled, voided or failed → given back, nothing owed (EC-266).
- **Repaid** by a smaller fee: the worker decides right before the capture, `min(owed, fee − 1¢)`, writes `REPAID` and puts the fee into the queued request, so a retry sends the same one. Every capture carries its fee.
- **Dishes removed at accept:** priced again in full, then the credit, never so far that less than $1.00 is charged; the rest goes back (EC-253).
- `payments.application_fee_cents` is the lowered fee, so `finance.daily` compares Stripe with what was really taken.

Tax on a price that somebody else partly pays is on the accountant's list (§3.1).

## 4. Checkout Session (on the connected account)

Created by `core.checkout.startPayment(checkoutId)` when the user opens the checkout page and taps **Pay** (lazy creation keeps abandoned links cheap).

```ts
stripe.checkout.sessions.create({
  mode: 'payment',
  ui_mode: 'elements',                   // was 'custom' (renamed by Stripe); our page renders Express Checkout Element + Payment Element
  currency: 'cad',
  line_items: quote.lines.map(toPriceData) // food lines, then 'Service fee', 'Delivery', 'HST 13%', 'Courier tip' — must sum to quote.total_cents
  payment_intent_data: {
    capture_method: 'manual',            // ADR-007: authorize now, capture when restaurant accepts
    application_fee_amount: applicationFee,
    statement_descriptor_suffix: store.short_descriptor,   // ≤ 22 chars incl. prefix
    metadata: { checkout_id, quote_id, store_id, env },
  },
  customer_email: user?.email,           // guests enter email on our page before Pay
  phone_number_collection: { enabled: !user?.hasVerifiedPhone },
  expires_at: nowPlus(30, 'minutes'),    // Stripe minimum; we expire earlier via API when the quote expires
  metadata: { checkout_id, quote_id },
  integration_identifier: 'maple_checkout_' + random8Letters(),
  // NEVER pass payment_method_types — use dynamic payment methods from the Dashboard
}, { stripeAccount: store.stripe_account_id, idempotencyKey: `cs:${checkout.id}:${checkout.payment_attempt}` });
// payment_attempt (migration 0016) moves only when a new attempt starts; version moves on every write (DECISIONS-LOG)
```
- Before creating: re-check store LIVE + open, account readiness, quote unexpired and hash-matching, cart LOCKED to this quote, capability `orders.new` on for store/city/channel.
- Card-not-present 3DS: `payment_method_options.card.request_three_d_secure: 'automatic'`.
- Quote expiry while the page is open: page shows a countdown; at expiry it calls `POST /v1/checkouts/:id/refresh` → server re-quotes; if total unchanged, silently swaps; if changed, shows "Price updated" diff and requires a new tap. Server expires the old Stripe session (`checkout.sessions.expire`) **before** creating a new one; if expiry fails because the session already completed, treat as paid (webhook path wins).

## 5. Webhooks → order creation

Two event destinations, each with its own signing secret (DECISIONS-LOG 2026-12-20):
- `POST /v1/webhooks/stripe`: snapshot events from **connected accounts** (`event.account` identifies the restaurant), verified with `constructEvent`.
- `POST /v1/webhooks/stripe-v2`: **thin** v2 account events for our own account, verified with `parseEventNotification`; the worker re-reads the account.

The order is created only from a re-retrieved PaymentIntent in `requires_capture` (never from the session's `payment_status`). Refund events (`refund.updated`, `refund.failed`) make the worker read this restaurant's open refunds again; a refund is sent once and never again, because Stripe forgets its key after a day (https://docs.stripe.com/api/idempotent_requests). A sweep every 6 h covers a lost event. `account.application.deauthorized` pauses the restaurant once its account no longer answers; a dispute whose payment we don't know goes to staff after two minutes. A hold that arrives after closing time makes no order and is released and `merchant.notify` / `customer.receipt` are added in M5.

Processing contract (applies to every provider webhook in the system):
1. Verify signature on the **raw body** (`constructEvent`), tolerance 5 min. Reject → 400.
2. Insert into `inbound_webhooks (provider, provider_event_id)`; on conflict → 200 (duplicate). The worker then compares type, account, object id and livemode of the two, never the raw bytes (a resend has other counters); a difference opens `WEBHOOK_CONFLICT` and the second event is not processed.
3. Respond 200 within 2 s; enqueue processing job.
4. Processor **re-retrieves** the object from Stripe (events can be stale/out of order) and acts on its current state.

| Event | Action |
|---|---|
| `checkout.session.completed` | Retrieve PaymentIntent. If `status = requires_capture` and `amount = quote.total`, `currency = cad`, account = store's account, metadata.checkout_id matches → **create order** (one transaction: order + items + payment(AUTHORIZED) + cart CONVERTED + checkout COMPLETED + order_events + outbox[`merchant.notify`, `pos.submit` if POS, `order.deadline_timer`, `customer.receipt`]). Mismatch → do not create order; cancel PI; open exception `PAYMENT_MISMATCH`. |
| `payment_intent.amount_capturable_updated` | Same as above if not yet processed (whichever arrives first wins; the other is a no-op). |
| `payment_intent.succeeded` | Mark payment CAPTURED (if capture job's response was lost). |
| `payment_intent.canceled` | Mark VOIDED; if order still PLACED → cancel order (reason from our records). |
| `payment_intent.payment_failed` | Checkout stays AWAITING_PAYMENT; page shows the error; no order. |
| `checkout.session.expired` | Checkout EXPIRED; cart back to OPEN (revision+1). |
| `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed` | Update `refunds` row by `stripe_refund_id`; recompute order refund_status. |
| `charge.dispute.created/updated/closed` | Upsert `disputes`; open exception; notify merchant + ops; **block** new refunds on that payment. |
| `payout.created`, `payout.updated`, `payout.paid`, `payout.failed`, `payout.canceled` (connected accounts) | Re-read the payout with the restaurant's account → upsert `merchant_payouts` (§11). Handled by `core/payouts`. |
| v2 account events (requirements / capability status updates) | Re-fetch account; update `stripe_accounts`; if `card_payments` not active → auto-pause store (`PAUSED`, reason `PAYMENTS_RESTRICTED`) and notify owner. |

Safety net: job `reconcile.checkouts` every 2 min retrieves sessions for checkouts `AWAITING_PAYMENT` older than 2 min and applies the same logic (covers missed webhooks).

## 6. Capture, partial capture, void

- **Capture** (outbox `payment.capture`, effect key `capture:{order_id}`) is enqueued by `order.accepted`. Call `paymentIntents.capture(pi, { amount_to_capture?, application_fee_amount? }, { stripeAccount, idempotencyKey })`.
- **Accept with changes** (restaurant is out of an item): merchant removes lines at acceptance → server recomputes food subtotal, tax, totals (service fee and delivery unchanged) → partial capture with new `amount_to_capture` and unchanged `application_fee_amount` → customer notified with the new total and "You were only charged $X". Allowed only if the reduction ≤ 50% of food subtotal; otherwise the merchant must reject (or call the customer).
- Capture failure (`CAPTURE_FAILED`): immediately show **"STOP — payment failed, do not prepare"** on the merchant tablet + SMS, cancel the order (reason `PAYMENT_FAILED`), notify the customer to reorder. Exception logged.
- Capture outcome unknown (timeout/5xx): status `UNKNOWN` → retrieve PI every 30 s up to 10 min → resolve; never call capture with a different idempotency key.
- **Void** (outbox `payment.void`, key `void:{order_id}`) on REJECTED / EXPIRED / CANCELED-before-accept: `paymentIntents.cancel`. Customer message: "You were not charged. The temporary hold disappears within a few days depending on your bank."
- Authorization expiry: `payments.capture_before`; any order still un-captured 24 h before it → alert (should never happen in ASAP flow; relevant for P1 scheduled orders, which must be created ≤ 5 days ahead).

## 7. Refunds

### 7.1 Who pays for what (refund responsibility matrix)

| Cause | Refund to customer from | Platform contribution |
|---|---|---|
| Restaurant fault (missing/wrong item, quality, very late prep) | Restaurant's account (direct-charge refund) | none (application fee kept) |
| Courier fault, courier billed to **DJL Order** | Restaurant's account | Platform refunds the delivery part of its application fee and credits the restaurant the remaining food amount via **application-fee refund** up to the fee, then a statement credit (P1 automated; P0 manual via ops) — platform claims from the courier provider |
| Courier fault, courier billed to **the restaurant** (§3.3) | Restaurant's account | At most our own fee, by application-fee refund; no statement credit. The courier company's contract is with the restaurant, which claims from it; the refund screen shows the company and the delivery number |
| No courier found, customer collects the order | Restaurant's account: delivery fee, its tax, tip | Billed to DJL Order: all of it from our fee. Billed to the restaurant: none, that money was never in our fee |
| Platform fault (bug, wrong price shown) | Restaurant's account | Platform credits the restaurant 100% |
| Customer fault (wrong address, not reachable, no-show at pickup) | No refund by default; goodwill ≤ $10 allowed by support | none |
| Order canceled after acceptance by restaurant (e.g., kitchen issue) | Full refund from restaurant's account | Application fee refunded in full (`applicationFees.createRefund`) |

### 7.2 Flow
1. Request created by customer (`report_order_issue`/web), merchant (`/m/orders/:id → Refund`), or support. Allocation computed by `domain/refunds.ts` (food lines selected + their tax; or full).
2. Approval: **auto-approve** if all: amount ≤ $15 or ≤ 30% of food subtotal (lower), customer has < 2 refunds in 90 days, order completed < 48 h ago, no dispute on the payment. Merchant-initiated refunds on its own orders are approved by the merchant. Everything else → support queue; > $100 needs a second approver (admin).
3. Reserve: lock `payments` row; check `pending + succeeded + new ≤ captured`.
4. Outbox `payment.refund` with effect key `refund:{refund_id}` → `refunds.create({ payment_intent, amount, metadata }, { stripeAccount, idempotencyKey })`. Platform contribution → separate `applicationFees.createRefund(fee, { amount })` with key `appfee-refund:{refund_id}`.
5. Webhook/poll confirms → `SUCCEEDED`; order refund_status recomputed; customer notified ("Refund of $X to Visa ••4242, 5–10 business days").
6. Unknown outcome → retrieve refunds list for the PI by metadata `refund_id` before any retry.

Never: refund in cash/credit outside Stripe; refund a disputed payment; refund more than captured; refund before capture (void instead).

### 7.3 Refunds of an order with a DJL credit (M11 §4.3, EC-254, EC-265)

- Only money the card paid goes back. A dish is worth its share of it: value × captured ÷ (captured + credit).
- **A refund the restaurant bears costs it the dish's full price,** as without a credit: the cash plus the credit's part. The credit's part comes off what we owe it and can take that below zero, when our fee had covered some of the credit; its next credits settle it. When DJL Order bears the refund, the restaurant keeps what it is owed.

| $25.00 of food, pickup, $5.00 credit, refunded in full | Without a credit | With it |
|---|---|---|
| Restaurant's own fault | −$1.13, our fee | cash 0, we owed $3.87, less $5.00 = **−$1.13** |
| Canceled after acceptance, our fee goes back | $0.00 | cash 0, $3.87 − $5.00 + $1.13 = **$0.00** |

- **A fee we return** goes back the way it was paid: first the cash we took, then the part that was a repayment (owed again), then the part the credit covered (owed from now on). Fixed when the refund is created (`allocation.repaid_undone_cents`, `allocation.fee_covered_cents`), written when the money went back.
- **Every dish refunded, one by one:** the last one carries the cents that rounding left behind, and the credit goes back as for a full refund. The service fee stays refundable.
- **Full refund:** the credit returns once, and only what was really taken. An order paid with a returned credit and refunded in full again ends it, with a `CREDIT_REPEAT` case. Nothing returns to a deleted account or to somebody whose earning was stopped.
- **Lost dispute:** like a refund the restaurant bears, but the credit ends: the bank gave the customer their money.
- Property tests: `packages/domain/src/pricing/credit.test.ts`; on Postgres: `creditMoney.int.test.ts`.

## 8. Disputes (chargebacks)

The restaurant is liable (merchant of record). Platform responsibilities: alert merchant (email + dashboard banner) within 1 h, show the dispute on `/m/finance` (our list, and Stripe's `disputes_list` component for answering it), and offer an **order record** to print or save as a PDF (`/m/finance/disputes/{order}`, managers and up): receipt with the price breakdown, name given for the order, order timeline (order_events) with whether the pickup or delivery code was given, and how many updates went to the customer. It leaves out the customer's phone, email and address, the codes, and the texts of the updates; IP country and device are not stored. Platform never accepts/contests on the merchant's behalf without explicit merchant action in v1. Our own chargeback-rate monitor: if a store's dispute rate > 0.5% over 30 days → ops review.

## 9. Saved payment methods & one-tap reorder (P1)

- Phase 1 (P0): rely on **Link** and Apple Pay / Google Pay — already one-tap on every restaurant without us storing anything.
- Phase 2 (built, OFF by default): one Customer per person on the platform account, cards saved with a SetupIntent that our server creates and confirms in one call from the form's one-time ConfirmationToken (`usage: on_session`, cards only; the page never gets a client secret, https://docs.stripe.com/payments/finalize-payments-on-the-server?type=setup) and explicit consent, **copied** to the restaurant's connected account for each payment. The tap happens in the chat card (`06` §5.9b).
  - Consent: `consent_records` purpose `SAVED_PAYMENT_IN_CHAT` with the version of the text shown; the box is separate from saving the card and unticked. Turned off or removed in Account → Payment methods, effective on the next request.
  - Flow: tap → `saved_payment_attempts` row and outbox `payment.saved_charge` in one transaction → the worker copies the card (`paymentMethods.create({customer, payment_method}, {stripeAccount})`) and creates a PaymentIntent there with `confirm`, `capture_method: manual`, our `application_fee_amount`, `error_on_requires_action: true`, cards only. Both calls use keys made from the attempt, so a repeat can't charge twice.
  - `error_on_requires_action`: there is no page to show a bank check on, so Stripe fails the attempt and the customer pays on our page. `off_session` stays unset: the customer is there, and has just tapped.
  - The order is still made only by the authorization handler in §5, from a re-read PaymentIntent whose id is on the attempt.
  - No answer: the attempt is `UNKNOWN` and `saved_pay.settle` asks again every minute with the same keys. After 10 minutes staff get a `PAYMENT_UNKNOWN` case, and a hold found from then on is released instead of becoming an order nobody is waiting for. After 23 hours nothing is sent again (Stripe forgets keys after 24).
  - A webhook never decides which payment is ours: until the worker has written the PaymentIntent on the attempt, the event waits; a different PaymentIntent is a stray and is released.
  - Limits: `06` §5.9b. "Checked in the last 30 days" means the whole card was typed on our page again; Stripe can check a code only together with a payment.
  - Docs: https://docs.stripe.com/connect/direct-charges-multiple-accounts · https://docs.stripe.com/payments/save-and-reuse · https://docs.stripe.com/payments/mobile/save-card-without-authentication
- Phase 3 (P2): in-chat native checkout via host-approved commerce protocols (delegated/shared payment tokens). Requires partner approval; same `Checkout` aggregate.

## 10. Fraud & limits

- Max order $500 (store-configurable down), max 5 checkout sessions per user per hour, max 3 failed payments per card fingerprint per hour (block 24 h).
- New account + delivery + total > $150 → require 3DS (`request_three_d_secure: 'any'`).
- Velocity alerts: > 3 orders to the same address from different accounts in 1 h; > 20% refund rate per user.
- Stripe Radar runs on connected accounts; we add our pre-checks above.

## 11. Platform finance (P0 reports, P1 ledger)

- Daily job `finance.daily`: for each connected account, list application fees for the day (Stripe `application_fees.list`) and match to `payments.application_fee_cents`; list delivery provider charges and match to `deliveries.cost_cents`; differences → `reconciliation_items` queue.
- Reports (admin `/admin/finance`): GMV, orders, application fees, delivery costs vs recoveries, tips passed through, refunds by responsibility, platform credits, net contribution per order (`fee − platform-funded refunds − SMS/voice − maps − support minutes × rate`).
- **Payouts to restaurants (M11 §4.9):** Stripe pays each restaurant from its own account; we only report. The event says "look", the payout is read again, so events in any order end in the same row; a status never moves back (`pending → in_transit → paid → failed/canceled`; Stripe can turn paid into failed days later). Kept: amount, status, arrival day, failure code. Never the bank account, its name or its last digits. Failed → one email to the owners with a link to Stripe's payouts page (EC-263); a failed debit (negative amount) reads differently; the first payout that arrives → one email; other paid ones only on the page. `payouts.recheck` (every 6 h) reads payouts again that should have arrived. Each is looked at once a day, the longest unseen first, so one that can never be read blocks nobody. Finance (OWNER): the list, the next arrival, and "usually 7 to 14 days" until the first has arrived (https://docs.stripe.com/payouts). The event destination for connected accounts must include the five events, and `STRIPE_RK_WORKER` needs Payouts: read.
- Merchant monthly statement (P0 CSV, P1 PDF tax invoice): per order fee + tax, delivery recoveries, credits.

## 12. Test plan (minimum)

Sandbox scenarios (automated in CI with Stripe test cards and `stripe trigger` / CLI forwarding `stripe listen --forward-connect-to localhost:4000/v1/webhooks/stripe`):
1. Happy path: authorize → accept → capture → complete. 2. Reject → void. 3. Accept-timeout → void. 4. Customer cancel before accept → void. 5. Accept with removed item → partial capture amounts correct to the cent. 6. Duplicate webhook ×5 → one order. 7. `checkout.session.completed` lost, reconcile job creates order. 8. Capture network timeout → UNKNOWN → resolved without double capture. 9. Refund partial then full; over-refund rejected. 10. Dispute blocks refund. 11. 3DS-required card (`4000 0027 6000 3184`). 12. Declined card (`4000 0000 0000 9995`) → stays on page with message. 13. Amount mismatch (tampered) → no order, PI canceled. 14. Account becomes restricted → store auto-paused, open orders still capturable/refundable.
