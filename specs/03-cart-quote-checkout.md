# 03 — Cart, Pricing, Tax, Quote and Checkout

> Status: **Approved for build** · Owner: Commerce lead · Supersedes V4.0 ch. 13–14, 18, 104, 115, V1.7, V2.5
> Pure logic lives in `packages/domain/{cart,pricing,tax,quote}.ts` (no I/O, injected clock). Use cases in `packages/core/{cart,quote,checkout}.ts`. Requirement IDs: `CART-###`, `QUOTE-###`, `TAX-###`, `CHK-###`.

## 1. Cart

| ID | Requirement | Acceptance |
|---|---|---|
| CART-001 | A cart belongs to exactly one store and (once claimed) one user. | Given a cart at store A, when an item from store B is added, then `CART_STORE_MISMATCH` and the cart is unchanged. |
| CART-002 | One OPEN cart per user per store; `create_cart` returns the existing OPEN cart. | Calling `create_cart(storeA)` twice returns the same `cart_id`. |
| CART-003 | A user may have OPEN carts at ≤ 3 stores; creating a 4th abandons the least recently updated. | 4th cart → oldest becomes `ABANDONED`; agent receives `warnings[CART_REPLACED]`. |
| CART-004 | Mutations are atomic batches of operations with `expected_revision`; success increments `revision` by exactly 1. | Batch with one invalid op → whole batch rejected, revision unchanged. |
| CART-005 | Stale revision → `409 REVISION_CONFLICT` with the current cart in `details`. | Two agents/tabs editing → second gets conflict, re-reads, re-applies. |
| CART-006 | Identical lines (same item, same options with same quantities, same instructions, same `for_person`) merge by summing quantity (capped by `max_qty_per_order`). | Adding "Latte (oat)" twice → one line qty 2. |
| CART-007 | Option validation: option ∈ item's groups; per group `min ≤ count ≤ max`; per option qty ≤ `max_per_option`; option available now. `min` is enforced at quote time (agent may add then complete). | Quote with missing required group → `REQUIRED_OPTIONS_MISSING` listing line + group. |
| CART-008 | Availability: item/option must be available (not 86'd, category window open) at add time and again at quote and at checkout. | Item 86'd between add and quote → quote fails `ITEM_UNAVAILABLE`, cart line flagged. |
| CART-009 | Cart pins `menu_version_id`. On a new menu publish, OPEN carts are re-mapped by `stable_key`: price changes → `ITEM_PRICE_CHANGED` warning and new price; removed items → line flagged `ITEM_REMOVED_UNAVAILABLE` (kept for display, excluded from quote until removed). | Publish new version with price +$0.50 → `get_cart.menu_changed_since_added = true`, warning present. |
| CART-010 | Expiry: guest carts 2 h idle / 6 h max; user carts 7 days sliding. Expired carts → `EXPIRED` and cannot be revived (new cart). | Job `carts.expire` runs every 5 min. |
| CART-011 | Cart is `LOCKED` while a checkout is OPEN/AWAITING_PAYMENT. Unlock (edit) allowed only if the Stripe session is expired/never created; then checkout → `ABANDONED`, cart → OPEN, revision+1. | Edit while Stripe PI is `requires_capture` → impossible (order exists). |
| CART-012 | Guest cart claim: when a guest cart's checkout is completed or a linked token appears, the cart's `user_id` is set in the same transaction that invalidates `guest_token_hash`. | After claim, the old cart token can only read order status for 24 h. |
| CART-013 | Limits: ≤ 50 lines, ≤ 99 qty per line, subtotal ≤ store `max_order_cents` (default $500). | Exceed → `CART_LIMIT` with which limit. |
| CART-014 | Kitchen note ≤ 200 chars; per-line instructions ≤ 140 chars; both pass the content filter (no phone numbers/URLs/profanity). | Note with URL → stripped and `warnings[NOTE_SANITIZED]`. |
| CART-016 | Cutlery and napkins are asked for, never assumed (S7): `carts.cutlery`, off by default. The answer is outside the revision, the quote and its hash, can change until the order is placed (also at checkout), and is copied to the order. | Change it with a quote and a payment form open → same quote, same session; the order and the ticket carry the last answer. |
| CART-015 | Group order (switch `cart.group`): the organizer, who holds the cart, shares `/g/{cart_id}#k=<key>` and pays for everything; up to 19 friends join with a first name and change **only their own lines** (`cart_items.group_member_id`). `for_person` is the friend's name, set by the server. A friend's key opens nothing but the group: not the cart, a quote, the checkout, the order, an address, a contact, or the notes of others. Friends send no revision; the cart row is locked and only their own lines are written. Choosing ends at checkout, at `closes_at` (≤ 5 h 30 after the start) or when the organizer stops it; the cart lives 30 minutes longer to pay, at most 6 h after the start. A new link removes everybody the organizer did not keep, with their lines. The checks for places, stops, licences and pauses are the ordinary ones, also when starting, joining and adding. Starting again while a group runs changes nothing; once its choosing is over it starts afresh, without the old friends and their dishes. Signing in, or opening carts at other restaurants, never ends a cart with a group (0064): a guest's cart at the same restaurant stays the guest's until the group is over. Without the api's system login no group is offered or started. | EC-246…250. A quote made before a friend's edit → `QUOTE_MISMATCH` at checkout. A wrong key, a closed group (joining) and a removed person all → the same 404. |

## 2. Pricing engine (`domain/pricing.ts`)

```ts
priceCart(input: {
  lines: CartLine[]; menu: MenuSnapshot; feePolicy: FeePolicy; taxRules: TaxRules; province: Province;
  fulfillment: 'PICKUP'|'DELIVERY'; delivery?: { customerFeeCents: number; mode: DeliveryMode };
  tip?: { percent?: number; amountCents?: number }; discountCents?: number;
}): PricedQuote   // throws typed DomainError on any invalid input
```
Steps (order matters; every intermediate value is an integer):
1. For each line: `unit = item.price_cents + Σ(option.price_delta_cents × option.qty)`; `line_subtotal = unit × qty`. Negative option deltas allowed but `unit ≥ 0`.
2. `subtotal = Σ line_subtotal`.
3. `discount` (P1 promo engine; v1 always 0) allocated pro-rata across lines (largest-remainder method) so tax is computed on discounted line amounts.
4. Per-line tax via `tax.ts` (§3) → `food_tax = Σ line_tax`.
5. `service_fee = feePolicy.payer === 'CUSTOMER' ? feePolicy.amount_cents : 0`; `service_fee_tax = tax(service_fee, 'SERVICE_FEE')`.
6. `delivery_fee` (customer-facing) and `delivery_tax = tax(delivery_fee, 'DELIVERY')`.
7. Tip (delivery only): percent of `subtotal − discount` (pre-tax), **rounded half-up to the nearest 10 cents**; or explicit amount; cap $200 and ≤ 100% of subtotal.
8. `tax_cents = food_tax + service_fee_tax + delivery_tax`; `total = subtotal − discount + tax_cents + service_fee + delivery_fee + tip`.
9. Application fee per `04-payments-stripe.md` §3.
   9a. **DJL credit** (M11 §4.3), after everything else: signed in, `growth.spend` on, food ≥ $15.00, one credit use per order, at most $5.00, and at least $1.00 left to pay. Tax, tip and fees stay on the full price. `total_cents` is what the card pays; the body gets `credit_cents` and `credit_owed_cents` only when there is a credit, so every other hash stays as it was. Money rules: 04 §3.4.
10. Return `lines[]` with `line_tax`, `tax_breakdown[]` grouped by tax type (`GST`, `HST`, `QST`, `PST`) with `rate_bp` and `base_cents`.

Golden tests (must exist, exact cents): the §3.2 example in 04 (total 5723, app fee 1203); bubble tea pickup example in 06 §1 (1398 + 100 + 195 = 1693, HST on 1498 = 194.74 → per-line rounding yields 195 — document the per-line method that produces it); Ontario ≤ $4 rule (§3.3); Quebec order with GST+QST; zero-fee policy; merchant-pays-fee policy (customer total excludes fee; app fee includes it); a $5.00 credit on $25.00 of food in Ontario, pickup: pays $24.38, fee $0.00, owed $3.87 (`credit.test.ts`).

## 3. Tax engine (`domain/tax.ts`)

Versioned rule sets (`tax_rules_version`, e.g. `CA-2026.12.1`) stored as code + data (`packages/domain/tax/rules/*.json`), reviewed by a CPA, changed only by PR. **Never hard-code 13% anywhere else.**

### 3.1 Rates (effective 2026-12; CPA to confirm before each province launch)

| Province | Rule set | Prepared food / beverages | Service fee | Delivery fee | Launch |
|---|---|---|---|---|---|
| ON | HST 13% | 13% (≤ $4 rule §3.3) | 13% | 13% | **P0 (pilot: Toronto)** |
| QC | GST 5% + QST 9.975% (computed separately, each rounded) | 5% + 9.975% | 5% + 9.975% | 5% + 9.975% | P2 (needs SRM POS, French, Law 25 PIA) |
| BC | GST 5% (+ PST 7% only where applicable; restaurant food generally PST-exempt — **verify**, soft drinks/alcohol differ) | 5% | 5% | 5% | P2 |
| AB, SK, MB, territories | GST 5% (+ PST where applicable — verify) | 5% | 5% | 5% | later |
| NS | HST 14% (since 2025-04-01) | 14% | 14% | 14% | later |
| NB, NL, PE | HST 15% | 15% | 15% | 15% | later |

The rate is chosen by the **store's** province for pickup and the **delivery destination** province for delivery (place-of-supply; normally the same). Cross-province deliveries are blocked in v1 (`OUT_OF_ZONE`).

### 3.2 Tax categories (`menu_items.tax_category`)
`PREPARED_FOOD` (default for restaurants), `BEVERAGE` (non-alcoholic; taxed as prepared food in ON), `ZERO_RATED_GROCERY` (e.g., some packaged bakery items sold in qualifying quantities — merchant must justify; admin-review flag), `EXEMPT`, and blocked categories `ALCOHOL`, `CANNABIS`, `TOBACCO` (cannot be published in v1). For POS-connected stores, map the POS item tax setting to a category on import; if the POS tax rate disagrees with our rule set for that category → item held (`TAX_MISMATCH`) until the merchant/ops resolves. Never let the LLM infer tax.

### 3.3 Ontario ≤ $4.00 prepared-food rule
Ontario provides a point-of-sale rebate of the provincial part (8%) of HST on prepared food and beverages when the **total price of food and beverages sold together is $4.00 or less** (only 5% GST applies). Implementation: if province = ON and `Σ(PREPARED_FOOD|BEVERAGE line amounts after discount) ≤ 400`, those lines use 5%. Service and delivery fees still 13%. (CPA to confirm interaction with platform fees; until confirmed, min order for ON stores is $4.01 → rule never triggers. Config `ON_MIN_ORDER_CENTS = 401`.)

### 3.4 Rounding
Per line, half-up to the cent, per tax type (QST computed on the same base as GST, not on GST-inclusive amount). Documented with examples in `tax.test.ts`. Receipts show tax per type.

## 4. Quote (`domain/quote.ts`, table `quotes`)

| ID | Requirement |
|---|---|
| QUOTE-001 | A quote is created only from a valid cart revision; it is **immutable**; it stores every input version (cart revision, menu version, fee policy id, tax rules version, delivery quote id) and every output amount. |
| QUOTE-002 | `hash = SHA-256(JCS(canonical quote body))` (RFC 8785 canonical JSON). Clients/agents must echo `quote_hash` to create a checkout; mismatch → `QUOTE_MISMATCH`. |
| QUOTE-003 | `expires_at = min(created_at + 15 min, delivery_quote.expires_at, store.closes_at − prep_time)`; for PROVISIONAL quotes, 30 min (finalized on the page). |
| QUOTE-004 | Preconditions: store LIVE, open (or scheduled time valid — P1), not paused; capability `orders.new` on for store/city/channel; all lines available; required options complete; subtotal ≥ min order; delivery address in zone (FINAL); merchant's Stripe readiness active. Each failure has a distinct error code (`STORE_CLOSED`, `STORE_PAUSED`, `ORDERING_DISABLED`, `ITEM_UNAVAILABLE`, `REQUIRED_OPTIONS_MISSING`, `BELOW_MINIMUM`, `OUT_OF_ZONE`, `MERCHANT_PAYMENTS_UNAVAILABLE`). |
| QUOTE-005 | `display_text` and line labels rendered server-side in the user's locale; agents show it verbatim. |
| QUOTE-006 | A new quote for the same cart revision with identical inputs returns the existing unexpired quote (idempotent); different inputs (tip, delivery option) → new quote. |
| QUOTE-007 | Re-quote diff: `diffQuotes(old, new)` returns changed lines/amounts for the "Price updated" UI. Any increase requires an explicit new user confirmation; decreases are applied with a notice. |
| QUOTE-008 | Rate limit 20 quotes/min/cart; delivery-provider quote calls are cached per (cart revision, address, provider) for 60 s. |

## 5. Checkout (link → page → payment)

### 5.1 Link
`create_checkout_link` (MCP) / `POST /v1/checkouts` (web) creates `checkouts` row (status OPEN, `expires_at = quote.expires_at + 15 min` grace for PROVISIONAL finalization, max 45 min) and a **one-time link key** (32 random bytes, base64url) stored as HMAC. URL: `https://www.<domain>/c/{checkout_id}#k={key}`.
- First open: page JS reads the fragment, `POST /v1/checkouts/{id}/session {key}` → server verifies HMAC, marks `link_token_used_at`, sets an httpOnly, Secure, SameSite=Lax cookie `maple_chk_{id}` (30 min) for `/v1/checkouts/{id}` and `/c/{id}`, and the fragment is gone. The page then loads again, drawn by the server (07 §6).
- Second open of the same link on another device: allowed only if the user signs in as the cart owner (linked carts) or enters the one-time code sent to the guest's email/phone (if already captured); otherwise "This link was already opened. Ask the assistant for a new link."
- A checkout UUID alone never authorizes anything.

### 5.2 Page flow (server responsibilities; UI in `07-consumer-web-ux.md`)
1. `GET /v1/checkouts/{id}` → review projection: store, lines, quote amounts, quote kind, expiry, fulfillment, whether contact/address are needed, `livemode`. No PSP secrets.
2. Contact (guests): email (required, receipt + account), phone (required for delivery and recommended for pickup; E.164; no OTP on first order), first name + last initial (pickup name). Creates/links a **light account** (passwordless) by verified email later via magic link in the receipt.
3. Address (DELIVERY with PROVISIONAL quote, or user wants a different address): Places autocomplete (session tokens), unit, buzzer, drop-off notes, "leave at door" toggle → `POST /v1/checkouts/{id}/address` → geocode (quality ≥ RANGE_INTERPOLATED else ask to confirm pin on map) → zone check → delivery adapters quote → new FINAL quote → checkout bound to it (old quote SUPERSEDED). Address saved to account only with an explicit checkbox ("Save for next time", default on for linked users, off for guests).
4. Tip (delivery): chips None / 10% / 15% / 18% / 20% / Custom; default **None**; "100% goes to your courier". Changing tip → new quote (fast path, no provider call).
5. Pay: `POST /v1/checkouts/{id}/pay` → re-validate everything (§4 QUOTE-004 + quote unexpired + hash) → create Stripe Checkout Session (04 §4) → return `client_secret` for the custom UI. Button label always the all-in total: "Pay $16.93".
6. After authorization: page polls `GET /v1/checkouts/{id}` (or SSE) until `order_id` appears (webhook creates order; p95 < 3 s; after 15 s show "Payment received — confirming with the restaurant…" and keep polling up to 2 min, then show support link; never show a failure for a payment that might have succeeded). A checkout that was closed meanwhile (EC-243) can't become an order: the review carries `not_taken`, and the page stops waiting and says that nothing was charged and the restaurant can't take the order now, also after a reload.
7. Redirect to `/o/{order_id}` (tracking) with a signed order-view cookie for guests; show "Return to ChatGPT/Claude" hint based on `carts.channel`.

### 5.3 Checkout requirements

| ID | Requirement | Acceptance |
|---|---|---|
| CHK-001 | Creating a checkout never charges. | No Stripe objects created until `/pay`. |
| CHK-002 | One checkout per cart; a new quote supersedes the unpaid checkout only after its Stripe session (if any) is expired successfully. | Race test: pay + supersede concurrently → exactly one outcome; never two PaymentIntents. |
| CHK-003 | `/pay` is idempotent per checkout version; double-click → same session. | Two rapid POSTs → one session. |
| CHK-004 | Quote expiry during the page: countdown visible in the last 5 min; at expiry the Pay button is disabled and replaced by "Refresh price"; refresh produces a diff (QUOTE-007). | — |
| CHK-005 | Store closes/pauses while on page → `/pay` fails `STORE_PAUSED`; page shows "Chatime just paused online orders. Your card was not charged." with alternatives. | — |
| CHK-006 | Payment authorized but order creation fails validation (amount mismatch) → PI canceled, user sees "We couldn't confirm your order. You were not charged." + support code. | Test 13 in 04 §12. |
| CHK-007 | Guest email/phone stored encrypted; marketing consent is a separate unchecked checkbox (CASL). | Default unchecked; consent text + timestamp stored. |
| CHK-008 | Fraud gates (04 §10) run before session creation. | — |
| CHK-010 | Before Pay the page names the seller: legal name, store address and phone, with the cancel and refund rules and links to the terms (S6). `checkout_seller` answers only to the holder of the cart. The review stays readable when the restaurant left the site since (`cart_store`); paying then answers `STORE_PAUSED`. | Another guest → 404. Store SUSPENDED or RETIRED → 200, no payment. |
| CHK-011 | Tapping Pay, on the page or in a chat, stores `checkouts.terms_version` (`TERMS_VERSION`, next to the legal text); the order copies it and the receipt links to that text (`/legal/terms?v=…`). `packages/i18n/src/messages/termsVersion.ts` is the one list of versions: an older one shows its own words, or says it is older when they are gone; an unknown one shows the current text. | Text changed while the form was open → the new tap's version is kept. |
| CHK-009 | `livemode=false` checkouts (review mode) show a persistent "Test order — no real charge" banner. | — |

## 6. REST surface (this domain)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/v1/carts` | user/guest | body `{store_id, fulfillment?}`; returns cart (+ `cart_token` for guest) |
| GET | `/v1/carts/{id}` | owner | |
| PATCH | `/v1/carts/{id}` | owner | `{expected_revision, operations[]?, cutlery?}` (same as MCP `update_cart`; at least one of the two) |
| POST | `/v1/carts/{id}/fulfillment-options` | owner | `{address_id? , postal_code?}` |
| GET, POST, PATCH | `/v1/carts/{id}/group` | owner | read; start `{organizer_name, limit_cents?, closes_in_minutes?}` → `join_url` once; change or `{closed: true}` |
| POST | `/v1/carts/{id}/group/link` | owner | `{keep: member_id[]}` → new `join_url`; everybody else leaves |
| DELETE | `/v1/carts/{id}/group/people/{member_id}` | owner | the friend and their lines leave |
| POST | `/v1/groups/{id}/look`, `/join` | link key | who invites; join `{key, name}` → httpOnly cookie for `/v1/groups/{id}`, 24 h |
| GET, PATCH, PUT | `/v1/groups/{id}`, `/lines`, `/done` | friend's cookie | the group as this friend sees it; own lines; "I'm done" |
| POST | `/v1/carts/{id}/quotes` | owner | `{expected_revision, fulfillment, delivery_option_id?, tip?}` |
| POST | `/v1/checkouts` | owner | `{quote_id, quote_hash}` → `{checkout_id, checkout_url}` |
| POST | `/v1/checkouts/{id}/session` | link key | exchanges one-time key for cookie |
| GET | `/v1/checkouts/{id}` | checkout cookie / owner | review projection |
| POST | `/v1/checkouts/{id}/contact` | checkout cookie | guest contact |
| POST | `/v1/checkouts/{id}/address` | checkout cookie | finalize delivery quote |
| POST | `/v1/checkouts/{id}/tip` | checkout cookie | new quote with tip |
| POST | `/v1/checkouts/{id}/cutlery` | checkout cookie | `{cutlery}`; no new quote (CART-016) |
| POST | `/v1/checkouts/{id}/refresh` | checkout cookie | re-quote after expiry |
| POST | `/v1/checkouts/{id}/pay` | checkout cookie | creates Stripe session, returns client secret |
| POST | `/v1/checkouts/{id}/abandon` | checkout cookie | "Edit order" → unlock cart if allowed |

`details.reason` = `SAFETY_STOP`, `PERMIT` or `AREA_CLOSED` is written to the server log and left out of every answer except on merchant, staff and driver routes.

All writes require `Idempotency-Key`. Errors use the envelope in 00 §5.

## 7. Out of scope / later
Promo codes & restaurant-funded discounts (P1), scheduled orders (P1), pickup tipping (P1), loyalty (P2), gift cards (never in v1 — stored-value raises RPAA/escheat issues), split payments (P2), alcohol (P3, licensing).
