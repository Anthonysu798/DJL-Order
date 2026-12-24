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
                + (mode = PLATFORM_COURIER_API ? delivery_fee + delivery_tax + tip + restaurant_delivery_subsidy(+tax) : 0)
```
With `MERCHANT_DRIVERS`, the delivery fee and tip stay with the restaurant (it pays its own driver).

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

The order is created only from a re-retrieved PaymentIntent in `requires_capture` (never from the session's `payment_status`). In M3, refund events are not routed (pending refunds are polled) and `merchant.notify` / `customer.receipt` are added in M5.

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
| Courier fault (not delivered, damaged in transit, courier no-show) | Restaurant's account | Platform refunds the delivery part of its application fee and credits the restaurant the remaining food amount via **application-fee refund** up to the fee, then a statement credit (P1 automated; P0 manual via ops) — platform claims from the courier provider |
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
- Merchant monthly statement (P0 CSV, P1 PDF tax invoice): per order fee + tax, delivery recoveries, credits.

## 12. Test plan (minimum)

Sandbox scenarios (automated in CI with Stripe test cards and `stripe trigger` / CLI forwarding `stripe listen --forward-connect-to localhost:4000/v1/webhooks/stripe`):
1. Happy path: authorize → accept → capture → complete. 2. Reject → void. 3. Accept-timeout → void. 4. Customer cancel before accept → void. 5. Accept with removed item → partial capture amounts correct to the cent. 6. Duplicate webhook ×5 → one order. 7. `checkout.session.completed` lost, reconcile job creates order. 8. Capture network timeout → UNKNOWN → resolved without double capture. 9. Refund partial then full; over-refund rejected. 10. Dispute blocks refund. 11. 3DS-required card (`4000 0027 6000 3184`). 12. Declined card (`4000 0000 0000 9995`) → stays on page with message. 13. Amount mismatch (tampered) → no order, PI canceled. 14. Account becomes restricted → store auto-paused, open orders still capturable/refundable.
