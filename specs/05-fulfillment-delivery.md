# 05 — Fulfillment: pickup, courier-API delivery, merchant drivers, ETA, tracking

> Status: **Approved for build** · Owner: Fulfillment lead · Supersedes V4.0 ch. 11–13, 33, V1.5 dispatch guard, V1.8 task privacy, V1.9 handoff proof (simplified)
> Read with: `01-domain-model.md` §4.1/§4.5 (order + delivery state machines), `00-architecture.md` ADR-004 (rent the fleet) and §6 (`DeliveryAdapter`), `04-payments-stripe.md` §3/§7.1 (delivery money, refund matrix), `11-edge-cases.md` §G

## 1. Strategy (why we can "beat Uber" without a fleet)

- **We do not build a courier network in v1** (ADR-004; own couriers are P3 and city-gated by Ontario DPWRA / BC app-worker rules). We rent Uber's and DoorDash's fleets through **Uber Direct** and **DoorDash Drive** behind one `DeliveryAdapter`, and support the restaurant's **own drivers**.
- **Pickup first.** Pickup has zero delivery cost, no courier labour exposure and is where the 0%-commission saving is most visible. Every surface defaults to the cheaper option the user asked for and never hides pickup.
- **No markup on delivery.** Customer delivery fee = provider's price (incl. any regulatory surcharge) − restaurant subsidy. Our only revenue is the flat $1.00 service fee. Tips go 100% to the courier.
- Bites (US) does the same thing: its deliveries run on the restaurant's existing DoorDash/Uber DaaS through Stream, plus pickup. Our difference is Canada, French, Quebec SRM, and honest all-in pricing.

| Mode (`orders.fulfillment_type` / `orders.delivery_mode`) | Who moves the food | Phase |
|---|---|---|
| `PICKUP` | Customer | **P0** |
| `DELIVERY` + `PLATFORM_COURIER_API` | Uber Direct or DoorDash Drive courier, booked by us on our platform account | **P0 build / sandbox; production when provider approves** (DoorDash Drive Canada needs demo + review, ~5–10 business days; Uber Direct sandbox → pilot → rollout) |
| `DELIVERY` + `MERCHANT_DRIVERS` | Restaurant's own staff | **P0** (simple driver link) |
| Own courier network | — | P3, out of scope |

Launch rule: if neither courier provider has production access on launch day, launch **pickup + merchant drivers only**. Never scrape delivery sites or book through consumer accounts.

## 2. Pickup flow (P0)

1. Quote shows `ready_at_estimate = now + prep_time_minutes + busy_extra_minutes` (rounded up to 5 min) and the store's pickup instructions.
2. On accept: `promised_ready_at = accepted_at + chosen prep minutes`. Customer notified ("Pho Linh accepted your order. Ready around 6:42 pm.").
3. `orders.pickup_code` = 4 digits from a CSPRNG (not derived from order id/phone), generated at placement, shown from ACCEPTED onward only to the order's owner: own order page (signed in or order cookie), receipt email, and `get_order_status` / `order-tracker` for the owning user (06 §5.10). Never shown to other users, never in SMS lock-screen previews, never logged.
4. Merchant marks **Ready** → customer notified ("Your order is ready. Show code 4821 at the counter.").
5. At the counter: staff enters the code (08 §4.5) → `COMPLETED`, `picked_up_at` set. Attempts: 5 wrong per 15 min → 5-min lock. Override "Hand over without code" (MANAGER+, reason, audited) for dead phones / non-smartphone users — the accessible manual path.
6. No-show: `READY` + 60 min → auto `COMPLETED` (01 §4); food is the customer's responsibility; no refund by default; merchant may refund voluntarily.
7. Customer arrives early: page says "Not ready yet — about 6 min left"; code is shown anyway (staff decide).

Pickup name on the ticket: `customer_name_for_pickup` (first name + last initial).

## 3. Delivery eligibility and options

### 3.1 Zones
- `delivery_zones` per store (01): `RADIUS` (straight-line, 500–15,000 m; **UI caps courier zones at 10 km**, merchant-driver zones at 8 km by default) or `POLYGON` (P1 editor). Each zone has a `mode`.
- Straight-line distance is only an **eligibility pre-filter**; the price for courier delivery is the provider's quote (provider computes road distance). Merchant-driver fee is the flat `merchant_delivery_fee_cents` of the matching zone — so **no routing API is needed in P0**.
- Cross-province delivery is blocked (03 §4, `OUT_OF_ZONE`). Address must be in Canada with a postal code consistent with the province (01 CHECK).

### 3.2 Address quality
Geocode via the Google Geocoding API v4 (Places autocomplete later). The street number Google returns must be the one typed, else the address is approximate. `ROOFTOP` or `RANGE_INTERPOLATED` → accepted. `GEOMETRIC_CENTER`/`APPROXIMATE` → the checkout page asks the customer to confirm the pin on a map before an EXACT delivery quote is made. Unit/buzzer are prompted for multi-unit building types (Places `subpremise` missing on an apartment `place type`). Any address change ⇒ new delivery quote ⇒ new FINAL quote (03).

### 3.3 Options returned by `get_fulfillment_options` / web checkout
**Whose courier (M11).** `chooseCourier` (`core/couriers`) picks one account per store, before anything is priced: the restaurant's own connected account first (Uber Direct, then DoorDash Drive), DJL Order's account only when the restaurant has none, and only while that company's capability is on. DJL Order has no account in production, so without a connected one there is no courier option. A quote is good only on the account it came from. Quotes send street and city to the company, exactly as the booking will. The chat server holds no keys: it answers with the ESTIMATE range, and the checkout page gets the exact price.

Algorithm (`core/fulfillment/options.ts`):
1. Pickup option if `accepts_pickup`.
2. If `accepts_delivery` and an address/postal code is known: find matching zones by mode.
3. `MERCHANT_DRIVERS` zone match (and `delivery.merchant_drivers` ON) → option `"Delivery by {store}"`, fee = zone fee, ETA = `ready_estimate + merchant_delivery_eta_minutes`.
4. `PLATFORM_COURIER_API` zone match → quote **all enabled providers in parallel** (`delivery.uber_direct`, `delivery.doordash_drive`, circuit closed), per-provider timeout 2.5 s:
   - Discard failures/timeouts (log), discard quotes with dropoff ETA > 75 min.
   - Choose **one** provider: lowest `customer_fee_cents`; if a provider is ≤ $0.50 more but ≥ 10 min faster, choose it; tie → higher 30-day reliability score (§9.3).
   - Option label `"Courier delivery"` (we don't brand it Uber/DoorDash in the UI; the tracking page names the provider for transparency once dispatched).
5. Return at most **2 delivery options** (store's own drivers + courier). No "priority" upsells.
6. Reasons when unavailable: `OUT_OF_ZONE`, `NO_COURIERS` (all providers declined/failed), `STORE_PICKUP_ONLY`, `NEEDS_ADDRESS`.

**ESTIMATE precision** (postal code only, no address — chat rule in 06 §5.7): FSA centroid → straight-line distance → fee range from the provider price table (`delivery_price_bands`, maintained from our last 30 days of real quotes per city + distance band; seeded from public pricing: ~C$6.89 / 8.96 / 11.03 for 0–5 / 5–10 / 10–15 km plus C$2 regulatory surcharge in ON/BC — refresh weekly). Output `customer_fee_range_cents` and `eta_min_range`; the quote is PROVISIONAL and finalized on the checkout page.

### 3.4 Customer fee
```
provider_fee            = provider quote fee incl. surcharges (pre-tax)                 -- delivery_quotes.fee_cents
restaurant_subsidy      = min(provider_fee, stores.delivery_subsidy_cents)
                          or provider_fee if subtotal ≥ stores.free_delivery_threshold_cents
customer_delivery_fee   = provider_fee − restaurant_subsidy                             -- delivery_quotes.customer_fee_cents
```
The subsidy is paid by the restaurant through the application fee (04 §3.1). The platform never funds a subsidy except price-drift absorption (§4.3). Merchant drivers: `customer_delivery_fee = zone fee` (restaurant keeps it).

### 3.5 Quote lifetime
Provider quote expiries differ (DoorDash Drive quotes must be accepted within ~5 min; Uber Direct quotes ~15 min — confirm both in sandbox). We store `delivery_quotes.expires_at` = provider expiry; the order quote's expiry = min(…) (03 QUOTE-003). Because the restaurant accepts up to `accept_timeout_seconds` after payment, **the provider quote will often have expired at dispatch** — handled by §4.3, never by charging the customer more.

## 4. Courier-API dispatch (`PLATFORM_COURIER_API`)

### 4.1 When
Dispatch is created by outbox topic `delivery.create` **only after `payment.capture` succeeded** (i.e. restaurant accepted and money is captured). Never before acceptance (a rejected order must not have a courier on the way), never for `payment_status ≠ CAPTURED`.

Requested pickup time: `pickup_ready_at = promised_ready_at` (Uber Direct `pickup_ready_dt`; DoorDash Drive `pickup_time`). The provider schedules the courier to arrive around that time. When prep is adjusted (+5/+10/+15, 08 §4.5) → `DeliveryAdapter.update` (P1; P0: cancel+recreate only if no courier assigned yet, else just notify support).

### 4.2 Request content (data minimization)
| Field | Value |
|---|---|
| external id | effect key `mpl-{order_id}-{attempt}` (= `deliveries.external_delivery_id`; DoorDash `external_delivery_id`, Uber `external_id`) |
| pickup | store name, `address_line1`, store phone (business line), pickup instructions, `pickup_business/store` ids where the provider supports multi-store (DoorDash Business/Store objects; Uber Direct Organizations: one sub-organization per store) |
| dropoff | line1, unit, city, province, postal code, lat/lng, first name + last initial, customer phone (required by providers for contact; providers mask it), buzzer + drop-off notes (sanitized, ≤ 280 chars), contactless flag |
| manifest | item names + quantities (no prices beyond the provider-required order value), `reference = orders.short_code` |
| order value | `subtotal_cents` (provider insurance/limits) |
| tip | `tip_cents` → provider tip field (100% to courier) |
| undeliverable action | `dispose` / discard where supported, else `return` (food returned is waste and costs a return fee); if `leave_at_door` chosen → leave at door |
| verification | P0 none for regular orders (provider photo for contactless); P1 dropoff PIN for orders > $100 where provider supports it |
Never send: email, order history, allergens text beyond the kitchen ticket, Maple user id.

### 4.3 Price drift at dispatch (EC-121)
1. If the original provider quote is unexpired → accept/create with that `quote_id`.
2. Else re-quote the same provider. New fee ≤ original + $1.00 → create; the difference is **absorbed by the platform** (`deliveries.platform_absorbed_cents`, reported in finance).
3. Else quote the other enabled provider; ≤ original + $1.00 → create with it.
4. Else: open exception `DELIVERY_NO_COURIER` (09 §4) and notify merchant: "Courier price changed. Deliver yourself or let support decide." Ops options: absorb (≤ $5 with OPS role, else ADMIN), merchant self-delivers (switch `delivery_mode`, the restaurant keeps the customer's delivery fee), or cancel with full refund + application-fee refund (platform fault).
The customer is **never** charged more after payment.

**On the restaurant's own account** the restaurant pays the difference: up to $1.00 books and is recorded in `restaurant_extra_cents`. More books nothing; the attempt ends as `FAILED`/`PRICE_DRIFT` with `price_rise_cents`, and the board asks: book anyway (MANAGER+, shows the rise, `POST /v1/merchant/orders/{id}/book-courier`) or send the restaurant's own driver, while the customer is offered to collect or cancel as in §6.1. A yes covers the rise that was on the screen; if the price went up again, the board asks again. DoorDash fixes its price only at booking, so there the check is repeated right after: a difference over $1.00 (or over what was agreed) opens `DELIVERY_PRICE` for staff, and the courier still comes.

### 4.4 Exactly-once dispatch ("dispatch guard")
- One active delivery per order: `deliveries_one_active` partial unique index (01) + `SELECT … FOR UPDATE` on the order row inside the outbox handler.
- Create with `external_delivery_id = effectKey`. Timeout/5xx → `deliveries.status = UNKNOWN` → `lookup` by external id at 5 s, 15 s, 45 s, 2 min, 5 min (DoorDash: `GET /drive/v2/deliveries/{external_delivery_id}`; Uber Direct: confirm lookup-by-`external_id` during build, else rely on provider-side duplicate-`external_id` rejection). Found → adopt. Proven absent → retry **same** key. Unknown after 5 min → exception `DELIVERY_UNKNOWN`.
- Every `get` and `cancel` passes `{ providerDeliveryId, requestedAt }`. `requested_at` is written right before a booking goes out; "not there" is believed only two minutes after it.
- **Right before the booking goes out** the order row is locked and checked once more (`aboutToSend`): asking for a price took seconds in which the order can be canceled, the kitchen stopped or the restaurant's account disconnected. Any of them books nothing (EC-243, EC-260).
- **Never dispatch a second provider while any attempt is UNKNOWN or non-terminal.** Re-dispatch creates `attempt + 1` with a new effect key only after the previous attempt is terminal (CANCELED/FAILED/RETURNED) and the cancel is confirmed by the provider.

### 4.5 Status mapping (provider → `deliveries.status` → order)

| Uber Direct `status` / event | DoorDash Drive webhook `event_name` | `deliveries.status` | Order effect |
|---|---|---|---|
| `pending` | `DELIVERY_CREATED` | REQUESTED | — |
| `pickup` (courier assigned, en route) | `DASHER_CONFIRMED` | ASSIGNED | courier name/vehicle shown |
| courier at store (`courier_update` proximity) | `DASHER_CONFIRMED_PICKUP_ARRIVAL` | AT_PICKUP | merchant board "Courier arrived" |
| `pickup_complete` / `dropoff` | `DASHER_PICKED_UP` | PICKED_UP | `OUT_FOR_DELIVERY` (allowed from ACCEPTED/PREPARING, sets `ready_at` implicitly — EC-126) |
| courier near dropoff | `DASHER_CONFIRMED_DROPOFF_ARRIVAL` | AT_DROPOFF | push "Your courier is arriving" |
| `delivered` | `DASHER_DROPPED_OFF` | DELIVERED | `DELIVERED`; `COMPLETED` +30 min |
| `canceled` | `DELIVERY_CANCELLED` | CANCELED | before pickup → re-dispatch (§6.2); after pickup → `DELIVERY_FAILED` |
| `returned` | `DELIVERY_RETURNED` (`DELIVERY_RETURN_INITIALIZED` = still PICKED_UP + flag) | RETURNED | `DELIVERY_FAILED` + exception |
| — | — | FAILED (provider error after create) | re-dispatch or exception |

Exact event names must be verified against each provider's sandbox before build sign-off (DLV-020). Updates are monotonic (01 §4.5); duplicates deduped by `(delivery_id, provider_event_id)`; webhook signatures verified (Uber: HMAC-SHA256 signature header with our webhook secret; DoorDash: auth header configured in the Developer Portal — reject if missing) — `inbound_webhooks.signature_valid`.

**Webhook payload redaction:** before persisting `inbound_webhooks.payload`, drop dropoff address, customer name/phone, signatures and photo URLs (store a SHA-256 of the raw body for audit). Courier location is copied to `deliveries.courier_location` (latest point only) and not kept in `delivery_events.data`.

### 4.6 Reconciliation poller
Every 60 s (EC-125), for each delivery still under way: `get()` from provider and apply. Webhooks are an optimization; polling is the guarantee.

**Calls from courier companies (M11).** `POST /v1/webhooks/couriers/{courier account id}`. Each account has its own secret, sealed with its keys: Uber's signing key (HMAC-SHA256 of the raw body), or for DoorDash a password we make, which DoorDash sends back as the `Authorization` header (its body is not signed). Checked in this order: signature, age (5 minutes), the company's customer id and test/live mode against the account, 240 calls a minute per account, then once per event id (`inbound_webhooks`, prefixed with our account id). Only ids are stored. The status in the call is never applied: `delivery.refresh` reads the delivery again on that account, once for all events of the same five seconds. Every refusal answers 401 with the same body.

### 4.7 A store stopped for food safety (EC-243)

- `delivery.create` looks at the stop right before booking: no courier is asked, and staff get a `SAFETY_STOP` item (not `DELIVERY_NO_COURIER`, so the customer is never offered to collect food from a stopped kitchen). An attempt whose outcome is unknown is still looked up under its own id; if the provider never had it, it ends as `FAILED`/`SAFETY_STOP`.
- Assigning an own driver, and the driver's "Picked up", are refused with `reason: SAFETY_STOP`. Food already picked up is delivered. A courier company's own pickup is recorded as fact and opens or keeps the `SAFETY_STOP` item.
- Before the stop can be lifted, staff decide about each held order: refund it, or close its item so it carries on. After the lift DJL Order asks for a courier again for those that lost theirs (`store.resume_orders`). The hour to collect a pickup starts at the lift, and the time stopped is added to the promise before anyone hears "running late".

### 4.8 The restaurant's own courier account (M11, EC-260, EC-261)

- **Connect** (Settings → Couriers): OWNER, sign-in at most 10 minutes old. The keys are tried with one harmless read (Uber: the account's delivery list, one entry; DoorDash: a delivery that can't exist) before anything is stored, outside any transaction, at most 10 tries an hour. Stored with AES-256-GCM under `CREDENTIALS_KEY_HEX` (never the PII key), bound to row, store and company; answers show the state and the last four characters of the customer id.
- **Disconnect**: offers and bookings stop at once. If a courier is on the road, the keys stay sealed until the last such delivery has ended, at most 24 hours after it was requested, because without them nobody could follow or call off a courier who has the food. A job erases them within a minute after that. Nothing on the road: erased in the same transaction.
- **Refused by the company** (account closed or blocked, keys changed, no payment method): the account becomes `SUSPENDED`, courier delivery is hidden, the owner gets one email; "Check again" puts it back. A refused key is asked once more before that. Deliveries already booked carry on.
- An order priced on the restaurant's account is never booked on DJL Order's, or the other way round. If the restaurant connected another account since, that one is asked for a price under the §4.3 rules.
- **Who pays when it goes wrong**: 04 §7.1. Waiting, cancellation and return fees are on the courier company's bill to the restaurant.
- **Shown to the restaurant:** the board names the company that bills it and what a price rise cost on top (`own_bill`), staff see the same on the order, and the monthly CSV has `courier_billed_to` (RESTAURANT or DJL_ORDER) and `courier_extra`; the Finance page says per month how many deliveries are on its own courier bill.
- **Search** offers courier delivery by the same rule as the quote: a connected company whose switch is on for the province, the city and the store.
- Not built: accounts under a parent account of DJL Order (`setup = PARTNER`); Uber has to agree to that first.

## 5. Merchant drivers (`MERCHANT_DRIVERS`, P0)

- **Drivers** (`store_drivers`): invited by MANAGER/OWNER by name + mobile; driver confirms by SMS code; can be deactivated anytime (history kept). Drivers are the restaurant's staff — not our workers; the merchant agreement states the restaurant employs/pays them and passes tips through 100%.
- **Insurance (EC-245):** own-driver delivery is offered only while the store has a checked `DRIVER_INSURANCE` permit that has not run out (`store_permit_valid`, its last day in the store's time zone counts). Without it pickup and courier delivery stay, and orders already placed are still delivered. Permits: 08 §7.
- **Assign:** on an ACCEPTED/READY delivery order, staff taps **Assign driver** (08 §4.5) → `deliveries` row (`provider='MERCHANT'`, `driver_id`, status `ASSIGNED`) → SMS to the driver with a **single-assignment link** `https://merchant.<domain>/d/{token}`. Token: 32 random bytes, stored as SHA-256 hash, valid until the delivery is terminal + 1 h, revoked on reassignment. No app install, no password.
- **Driver page** (mobile-first, big buttons, readable while parked; no actions require typing except the code):
  - Before pickup: store, order short code, items count, customer first name + initial, drop-off area (neighbourhood + postal FSA).
  - Full address, unit, buzzer, notes and "Call customer" are revealed after **Picked up** (`Cache-Control: no-store`; logged view).
  - Buttons: **Picked up** → order `OUT_FOR_DELIVERY` · **Open in Maps** (Google/Apple Maps deep link with lat/lng) · **Delivered** → enter the customer's 4-digit **drop-off code** (shown on the customer's tracking page) → `DELIVERED` · or, if the customer chose leave-at-door, **Left at door** (+ photo P1) · **Problem** → `Customer not answering` / `Wrong address` / `Can't find building` / `Accident or safety issue` → support case + merchant alert.
  - "Call customer": P0 shows the number to the assigned driver only after pickup (merchant is the merchant of record and needs it); P1 Twilio masked relay.
  - Optional location sharing: while the page is open and the driver tapped "Share my location", posts `{lat,lng,accuracy_m,seq}` every 15 s → `deliveries.courier_location`; stale after 60 s; stops at `DELIVERED`. Never required.
- Drop-off code: `orders.dropoff_code` (4 digits, CSPRNG) created when a MERCHANT delivery is assigned; 5 wrong attempts → driver must call the customer or mark "Problem"; override **Delivered without code** requires a reason and is flagged for review (disputes on such orders are the restaurant's responsibility per 04 §7.1).
- Merchant-driver deliveries have no provider cost; the restaurant keeps the delivery fee and the tip (04 §3.1).

## 6. Exceptions in flight

### 6.1 No courier assigned
- Provider still REQUESTED at `promised_ready_at + 10 min` → if the other provider is enabled: cancel current attempt (confirmed), dispatch attempt+1 with the other provider (automatic once per order). Customer: "Finding a courier — new estimate 7:25 pm."
- Still unassigned at `promised_ready_at + 20 min` → exception `DELIVERY_NO_COURIER` (09) and the customer is offered **"Pick up instead (delivery fee refunded)"** or **"Cancel for a full refund"** on the tracking page; merchant may tap "Deliver ourselves" if it has drivers.

### 6.2 Courier cancels after assignment (EC-122)
New attempt automatically (same provider first, then other). Customer told "Your courier changed — finding a new one." Total delay > 20 min vs promise → offer cancel with full refund (platform-funded when attribution = COURIER/PLATFORM).

### 6.3 Food not ready when courier arrives
Wait time tracked from AT_PICKUP. Merchant board flashes "Courier waiting 6 min". Provider wait charges (if billed) are **absorbed by the platform in v1** and recorded on the store scorecard; after 3 waits > 10 min in a week the dashboard suggests raising default prep time.

### 6.4 Undeliverable (EC-123)
Provider contacts customer via its relay; after the provider's wait, food is disposed (or left at door if chosen). Outcome `FAILED/RETURNED` → order `DELIVERY_FAILED` → support resolves with attribution (§7.3). Customer-fault (unreachable, wrong address entered) → no refund by default; support may goodwill-credit (platform-funded, ≤ $10, OPS).

### 6.5 Damaged/missing items on delivery
Customer reports via `report_order_issue` or tracking page → support case → refund per 04 §7.1 (`MISSING_ITEM` → restaurant fault unless courier evidence says tampering; spills/damage in transit → courier fault → platform claims from provider).

### 6.6 Customer cancellation after acceptance
Not self-serve once the restaurant accepted (06 `cancel_order` returns `CANCEL_NOT_ALLOWED` + support handoff). Support may cancel: before courier pickup → cancel delivery (provider cancellation fee, if any, borne by platform in v1), refund per matrix (food already prepared → no food refund by default); after pickup → not cancelable.

## 7. ETA, promise, lateness

### 7.1 Times recorded
`accepted_at, promised_ready_at, ready_at, picked_up_at, delivered_at, promised_dropoff_at` on orders; provider `pickup_eta`, `dropoff_eta` on deliveries. All UTC from server clock or verified provider events.

### 7.2 Promise
- Pickup: `promised_ready_at = accepted_at + prep minutes`. Shown as a time ("~6:42 pm").
- Delivery: `promised_dropoff_at = promised_ready_at + provider (pickup→dropoff) duration from the dispatched quote` (merchant drivers: `+ merchant_delivery_eta_minutes`). Shown as a **10-minute window** ending at `promised_dropoff_at` ("7:05–7:15 pm").
- Promise fields are **immutable after acceptance** except via the merchant prep adjustment (max 2, 08 §4.5) which records `order_events` `PROMISE_AMENDED` with old/new; metrics report both original and amended promise. Live ETA (`deliveries.dropoff_eta`) may move freely; the UI shows "Running about 8 min late" when live ETA > promise + 5 min.

### 7.3 Classification and attribution
- `ON_TIME` if completed (pickup: `ready_at`; delivery: `delivered_at`) ≤ promise + 5 min; `LATE` otherwise; `UNKNOWN` if timestamps missing. Canceled orders excluded.
- **Attribution** (suggested by rules, confirmable by support; stored in `orders.late_attribution`):
  - `MERCHANT`: `ready_at` (or courier AT_PICKUP→PICKED_UP wait) > promised_ready_at + 5 min and courier was on time.
  - `COURIER`: courier arrived at store > 10 min after `promised_ready_at`, or pickup→dropoff > 1.5 × quoted duration.
  - `PLATFORM`: dispatch created > 2 min after capture, re-dispatch caused by our error, wrong quote/ETA math.
  - `CUSTOMER`: address change/unreachable.
  - `EXTERNAL`: provider-reported weather/road incidents, declared city-wide events.
  - `UNKNOWN`: insufficient evidence — never forced. A single GPS point or a review never decides fault.
- Uses: refund responsibility (04 §7.1), store scorecard, provider reliability score. We never rate or penalize individual couriers (we do not manage them).

### 7.4 Proactive late handling
Live ETA > promise + 15 min → automatic message ("Sorry — your order is running about 18 minutes late…") and, if attribution suggests COURIER/PLATFORM at completion, an automatic $5 platform credit toward next order (P1; P0 manual by support).

## 8. Provider health

- On a restaurant's own account one refusal concerns that restaurant only (§4.8); the rules below are about the company as a whole.
- Circuit breaker per provider (Redis): open after 5 failures (timeouts/5xx) in 2 min on quote or create; while open, provider skipped; half-open probe (quote for a test address) every 60 s; closes after 2 successes.
- Circuit open > 15 min → system writes capability `delivery.<provider>` OFF (GLOBAL, `actor_kind='system'`) + P2 alert; **a human re-enables** (fail-closed, EC-128).
- Both providers unavailable → courier delivery options disappear (`NO_COURIERS`), pickup and merchant drivers unaffected; in-flight deliveries continue via polling.

## 9. Tracking & notifications

### 9.1 Customer tracking page `/o/{order_id}`
`StatusStepper` + `MapCard` (07): store pin, drop-off pin (customer's own), courier pin from `deliveries.courier_location` when fresh (< 60 s; else "Last updated 2 min ago", **never animate fake movement**), live ETA, courier first name + vehicle, "Contact courier" = provider relay link only, provider tracking link ("Track on Uber" / "Track on DoorDash") for transparency. Transport: SSE `GET /v1/orders/:id/stream`, fallback polling 15 s with ETag. Post-completion: map removed, only times + receipt.

### 9.2 In chat (`get_order_status`)
Returns stage, times, ETA window, short code, pickup code (owner only), and the tracking page URL. Model-visible content **never includes courier coordinates, courier phone, or the street address** (06 privacy rules); the `order-tracker` widget's map is a server-rendered static map image behind a signed URL valid 5 min, regenerated on refresh.

### 9.3 Notifications (customer, all EN/FR/ZH; channels per 07 §push/email/SMS prefs)
| Event | Copy (en-CA) |
|---|---|
| Accepted | "{store} accepted your order. Ready around {time}." / delivery: "Arriving {window}." |
| Ready (pickup) | "Your order is ready. Show code {code} at the counter." (code only in push/email to the owner, never SMS preview text if lock-screen privacy setting is on) |
| Courier assigned | "{courier_first_name} is picking up your order." |
| Out for delivery | "Your order is on the way. Arriving {window}." |
| Arriving | "Your courier is almost there." |
| Delivered | "Delivered. Enjoy! Something wrong? Tap to tell us." |
| Late | §7.4 |
| Delivery failed | "We couldn't complete your delivery. Our team is on it — we'll update you within 15 minutes." |

Provider reliability score (30 days, per city): `0.5 × on-time rate + 0.3 × (1 − courier-cancel rate) + 0.2 × (1 − failed rate)`; minimum 20 deliveries, else neutral 0.5.

## 10. Requirements

| ID | Requirement | Acceptance criteria |
|---|---|---|
| DLV-001 | Pickup code privacy | Given an ACCEPTED pickup order, When `get_order_status` is called by the owner, Then `pickup_code` is present; When called by any other identity, Then 404 `ORDER_NOT_FOUND`; logs and analytics contain no code |
| DLV-002 | Pickup completion | Given READY order, When staff enters correct code, Then COMPLETED and `picked_up_at` set |
| DLV-003 | Pickup no-show | Given READY for 60 min, Then auto COMPLETED, no refund |
| DLV-004 | Out-of-zone | Given address 11 km from a 10 km courier zone, Then `reason_if_unavailable='OUT_OF_ZONE'` and pickup still offered |
| DLV-005 | Estimate without address | Given postal code only, Then delivery option has `precision='ESTIMATE'`, a fee range and no `delivery_option_id` |
| DLV-006 | Provider choice | Given Uber $8.10/40 min and DoorDash $7.90/41 min, Then DoorDash chosen; Given Uber $8.30/28 min and DoorDash $7.90/41 min, Then Uber chosen (≤ $0.50 more, ≥ 10 min faster) |
| DLV-007 | Parallel quote timeout | Given one provider times out at 2.5 s, Then the other provider's option is returned within 3 s total |
| DLV-008 | No dispatch before capture | Given PLACED order not accepted, Then no `delivery.create` outbox row exists; Given capture FAILED, Then no delivery is created |
| DLV-009 | Exactly-once create | Given create times out but the provider created it, When the worker runs, Then lookup adopts it and the provider has exactly one delivery for the order |
| DLV-010 | No second provider while unknown | Given attempt 1 UNKNOWN, When ops clicks re-dispatch, Then 409 `DELIVERY_OUTCOME_UNKNOWN` |
| DLV-011 | Price drift absorbed | Given quote $6.99 expired and new quote $7.80, Then delivery created, customer charge unchanged, `platform_absorbed_cents = 81` |
| DLV-012 | Price drift too high | Given both providers > original + $1.00, Then exception `DELIVERY_NO_COURIER`, merchant notified, customer not charged more |
| DLV-013 | Status mapping & monotonicity | Given events PICKED_UP then late ASSIGNED, Then status stays PICKED_UP and order is OUT_FOR_DELIVERY |
| DLV-014 | Courier cancel → re-dispatch | Given ASSIGNED then provider CANCELED before pickup, Then attempt 2 is created with key `mpl-{order_id}-2` after cancel confirmation and the customer is notified |
| DLV-015 | No courier auto-switch | Given REQUESTED at promised_ready_at + 10 min and other provider enabled, Then attempt 1 canceled and attempt 2 created with the other provider (once) |
| DLV-016 | Merchant driver link | Given assignment, Then the driver receives an SMS link; the full address is not in the page HTML before "Picked up"; the token stops working 1 h after DELIVERED or on reassignment |
| DLV-017 | Drop-off code | Given MERCHANT delivery, When the driver enters the correct code, Then DELIVERED; 5 wrong codes → code entry locked, "Problem" flow shown |
| DLV-018 | Webhook redaction | Given a provider webhook with dropoff address and phone, Then the stored `inbound_webhooks.payload` contains neither |
| DLV-019 | Circuit → capability | Given provider failures keep the circuit open 15 min, Then `delivery.<provider>` is OFF with `actor_kind='system'` and an alert fired; it does not turn back on automatically |
| DLV-020 | Sandbox verification | Given Uber Direct and DoorDash Drive sandboxes, Then a recorded test covers create → assigned → picked up → delivered, courier cancel, and return for each provider, and the status table in §4.5 is updated to the observed event names |
| DLV-021 | Lateness attribution | Given ready_at 12 min after promise and courier on time, Then suggested attribution MERCHANT; Given missing timestamps, Then UNKNOWN |
| DLV-022 | Tip pass-through | Given $3.00 tip on a courier-API order, Then the provider request tip = 300 and the statement shows `courier_tip = 3.00` |
| DLV-024 | Own account first | Given a store with a connected account, Then quotes and bookings use it, `billed_to = RESTAURANT` and the application fee is the service fee + tax; Given none and no platform account, Then no courier option |
| DLV-025 | Book anyway | Given a rise of $1.50, Then no courier is booked and the board shows it; When a MANAGER agrees to $1.50, Then one courier is booked and `restaurant_extra_cents = 150`; STAFF → 403 |
| DLV-026 | Webhook is a nudge | Given a genuine webhook saying "delivered" while the provider says "assigned", Then the delivery is ASSIGNED |
| DLV-023 | Location staleness | Given last courier location 75 s old, Then tracking shows "Last updated" and no moving pin |

## 11. Out of scope / later
Own courier network, courier app, dispatch algorithm, batching (P3; V4.0 ch. 11–12 retained only as reference); scheduled delivery (P1); customer address change after ordering (support only); alcohol delivery (never in v1; AGCO licence changes July 2026 noted); dropoff PIN for high-value orders (P1); masked phone relay for merchant drivers (P1); delivery photo for merchant drivers (P1); routing-API road distance pricing for merchant drivers (P2); Skip white-label DaaS and Shipday as additional providers (P2 — adapter-ready).

## 12. Schema deltas — merged into `01-domain-model.md` §3.3 (01 is authoritative where they differ)

```sql
-- restaurant-funded delivery subsidy
ALTER TABLE stores ADD COLUMN delivery_subsidy_cents bigint NOT NULL DEFAULT 0 CHECK (delivery_subsidy_cents BETWEEN 0 AND 2000);
ALTER TABLE stores ADD COLUMN free_delivery_threshold_cents bigint CHECK (free_delivery_threshold_cents IS NULL OR free_delivery_threshold_cents >= 1000);

-- merchant drivers
CREATE TABLE store_drivers (
  id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES stores(id),
  display_name text NOT NULL CHECK (char_length(display_name) <= 40),
  phone_e164_enc bytea NOT NULL, phone_hash bytea NOT NULL,
  status text NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACTIVE','DEACTIVATED')),
  invited_by uuid NOT NULL REFERENCES users(id), verified_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, phone_hash)
);
ALTER TABLE deliveries ADD COLUMN driver_id uuid REFERENCES store_drivers(id);
ALTER TABLE deliveries ADD CONSTRAINT deliveries_driver_ck CHECK ((provider = 'MERCHANT') = (driver_id IS NOT NULL));
ALTER TABLE deliveries ADD COLUMN driver_token_hash bytea;
ALTER TABLE deliveries ADD COLUMN driver_token_expires_at timestamptz;

-- dispatch economics and timing
ALTER TABLE deliveries ADD COLUMN delivery_quote_id uuid REFERENCES delivery_quotes(id);
ALTER TABLE deliveries ADD COLUMN platform_absorbed_cents bigint NOT NULL DEFAULT 0 CHECK (platform_absorbed_cents >= 0);
ALTER TABLE deliveries ADD COLUMN pickup_ready_at timestamptz;
ALTER TABLE deliveries ADD COLUMN assigned_at timestamptz, ADD COLUMN arrived_pickup_at timestamptz,
                       ADD COLUMN picked_up_at timestamptz, ADD COLUMN delivered_at timestamptz;
ALTER TABLE deliveries ADD COLUMN cancel_reason text CHECK (cancel_reason IN
  ('COURIER_CANCELED','NO_COURIER','PROVIDER_ERROR','ORDER_CANCELED','SWITCH_PROVIDER','SWITCH_TO_MERCHANT','OTHER'));

-- delivery quotes bound to an address and mode
ALTER TABLE delivery_quotes ADD COLUMN mode text NOT NULL DEFAULT 'PLATFORM_COURIER_API' CHECK (mode IN ('PLATFORM_COURIER_API','MERCHANT_DRIVERS'));
ALTER TABLE delivery_quotes ADD COLUMN precision text NOT NULL DEFAULT 'EXACT' CHECK (precision IN ('EXACT','ESTIMATE'));
ALTER TABLE delivery_quotes ADD COLUMN address_hash bytea;            -- HMAC of normalized address; NULL for ESTIMATE
ALTER TABLE delivery_quotes ADD COLUMN pickup_to_dropoff_seconds int;

-- drop-off code and lateness
ALTER TABLE orders ADD COLUMN dropoff_code text CHECK (dropoff_code ~ '^[0-9]{4}$');
ALTER TABLE orders ADD COLUMN dropoff_code_failures smallint NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN late_attribution text CHECK (late_attribution IN ('MERCHANT','COURIER','PLATFORM','CUSTOMER','EXTERNAL','UNKNOWN'));
ALTER TABLE orders ADD COLUMN late_minutes int;

-- estimate table for postal-code-only fee ranges
CREATE TABLE delivery_price_bands (
  city text NOT NULL, min_km numeric(4,1) NOT NULL, max_km numeric(4,1) NOT NULL,
  low_cents bigint NOT NULL, high_cents bigint NOT NULL, sample_size int NOT NULL DEFAULT 0,
  refreshed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (city, min_km)
);
```

`quotes.address_snapshot_enc` (01) JSON shape, encrypted: `{line1, line2, buzzer, city, province, postal_code, lat, lng, notes, leave_at_door, recipient_first_name, recipient_last_initial, phone_e164}` — the only source for provider dropoff fields and the merchant driver page.
