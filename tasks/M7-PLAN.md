# M7 plan — open delivery ordering (courier API, mock provider)

Stands in for plan mode (CLAUDE.md: payments 04, domain 01, MCP 06). Specs: 05 §3–4, 03 §2/§4/§5.2, 04 §3, 06 §5.7–5.9.
IDs: DLV-004, DLV-005, DLV-008, DLV-011, DLV-012, DLV-022, QUOTE-003/004/006, CHK-001..003, EC-062, EC-120, EC-121, EC-127, EC-129, EC-130.

## Scope
Courier delivery (`PLATFORM_COURIER_API`) end to end on the mock provider: options → quote → checkout address → pay →
order → dispatch (M6 engine). Merchant-driver zones stay unavailable until the driver flow exists (05 §5: driver link,
drop-off code, board actions) — reported as `STORE_PICKUP_ONLY`-style reason `NOT_AVAILABLE_YET`.

## Design
1. **Switches (fail closed).** A courier option exists only when: store `accepts_delivery`, a matching active
   `PLATFORM_COURIER_API` zone, a configured provider, and its capability ON (`delivery.mock` for the mock — new key,
   seeded ON only in dev; `delivery.uber_direct` / `delivery.doordash_drive` when real adapters land). Checked at
   options, quote, checkout and pay (`assertOrderable`).
2. **Delivery quotes.** `DeliveryAdapter.quote({pickup, dropoff point, orderValueCents, readyAt})` →
   `{externalQuoteId, feeCents, dropoffEta, expiresAt}`. Mock: deterministic by straight-line distance bands
   (0–5 km 689, 5–10 km 896, 10–15 km 1103, + 200 regulatory surcharge in ON/BC, EC-129), 15 min expiry; `failNext("NO_COURIER")`.
   Rows in `delivery_quotes` (mode, precision, address_hash = HMAC of the normalized address, never the address).
3. **Two precisions.**
   - EXACT: an address point (saved `address_id` for linked users, or the address typed on the checkout page).
     Zone check in PostGIS (`ST_DWithin`, same province, else `OUT_OF_ZONE`), then the provider quote.
   - ESTIMATE: postal code (FSA centroid) or no location at all (worst band inside the zone radius), from
     `delivery_price_bands` (seeded from 05 §3.3 public pricing). Never an option id.
4. **Customer fee.** Domain `customerDeliveryFee(providerFee, store.delivery_subsidy_cents, store.free_delivery_threshold_cents, subtotal)`
   → `{customerFeeCents, restaurantSubsidyCents}` (05 §3.4); `priceCart` already taxes it (DELIVERY) and puts fee + tax +
   tip + subsidy(+tax) into the application fee (04 §3). Golden tests.
5. **Quote kinds.** FINAL = EXACT delivery quote + encrypted `address_snapshot_enc`. PROVISIONAL = ESTIMATE delivery
   quote; priced with the **top** of the range (the agent says "about $X–Y"); never payable. Kind is derived from
   `delivery_quotes.precision` (no schema change). Expiry = min(15 min, delivery quote expiry, …) for FINAL; 30 min PROVISIONAL.
6. **Checkout address** `POST /v1/checkouts/{id}/address` (checkout cookie): `{line1, line2?, city, province, postal_code,
   notes?, leave_at_door, save?}` → strict Zod + sanitize (02) → geocoder port (`geocodeAddress`; mock in dev: FSA
   centroid + deterministic offset, quality RANGE_INTERPOLATED, flagged mock; no geocoder configured → `DELIVERY_UNAVAILABLE`)
   → APPROXIMATE/GEOMETRIC_CENTER → `ADDRESS_NOT_PRECISE` (map pin confirm is P1) → zone → provider quote → FINAL quote
   → checkout re-bound (same path as refresh: expire the Stripe session first, CHK-002). Saved to the account only for a
   linked user who ticks "Save". Address never in logs, URLs, errors or MCP output.
7. **Pay gate.** `/pay` refuses DELIVERY unless the bound quote is FINAL (`ADDRESS_REQUIRED`) and requires a contact
   phone (03 §5.2 step 2, enforced server-side now).
8. **Order.** `orders.delivery_mode` from the delivery quote. Dispatch reads drop-off from `quotes.address_snapshot_enc`
   (0008: "sole source"), phone from checkout contact.
9. **Price drift at dispatch (EC-121, one provider).** If the delivery quote expired → re-quote; new fee ≤ old + 100 →
   create, record `deliveries.platform_absorbed_cents`; else `DELIVERY_NO_COURIER` exception, no create, customer never
   charged more. Unexpired → create with the quote id.
10. **MCP.** `get_fulfillment_options`: address_id (linked, `addresses:read` not required — own address id only, 404
    otherwise) → EXACT options with `delivery_option_id`; postal_code → ESTIMATE range; none → `NEEDS_ADDRESS` + range.
    `quote_order` accepts `delivery_option_id` (must be this cart's, EXACT, unexpired → FINAL; else
    `DELIVERY_OPTION_EXPIRED`); DELIVERY without it → PROVISIONAL. No tool takes a street address (AGENTS §5).
11. **Web.** Checkout page: Address section for DELIVERY (fields, unit/buzzer, notes ≤ 280, leave at door, save
    checkbox for signed-in users), states loading / error / out of zone / not precise; Pay disabled until FINAL; delivery
    fee row shows range while PROVISIONAL. "Address changes after ordering go through support" (EC-127). i18n en/zh/fr.

## Not in M7 (logged)
Merchant-driver delivery; real Uber Direct / DoorDash adapters (sandbox keys, H-items); Google geocoder + map pin;
second-provider fallback (DLV-006/007/015); delivery notifications templates; DELIVERED → COMPLETED timer; webhooks.

## Verification
Domain golden tests; core unit; integration: options EXACT/ESTIMATE/out-of-zone/no couriers; PROVISIONAL → address →
FINAL → pay → order → dispatch → delivered; pay refused without address/phone; IDOR on address_id and delivery_option_id;
drift absorbed / too high; capability off → unavailable; MCP Inspector smoke; web tests + screenshots; security review.
