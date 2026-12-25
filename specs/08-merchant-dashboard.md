# 08 — Merchant Dashboard (`/m`): onboarding, live orders, menu, settings, finance

> Status: **Approved for build** · Owner: Merchant-experience lead · Supersedes V4.0 ch. 09, 26, 76, 118, V1.8 merchant ops, V2.7 ack deadline
> Read with: `02-catalog-and-pos.md`, `04-payments-stripe.md`, `05-fulfillment-delivery.md`, `07-consumer-web-ux.md` (shared design system)

## 1. Who and where

- **Users:** restaurant OWNER (signs up, money, legal), MANAGER (runs the shift), STAFF (counter/kitchen). Often non-native English speakers; UI in `en-CA`, `fr-CA`, `zh-Hans` from day 1.
- **Devices:** a counter tablet (iPad 10th gen / Samsung Tab A, landscape, often greasy fingers, noisy room) is the primary device; phones for owners on the go; desktop for menu editing and finance.
- **App:** route group `(merchant)` inside `apps/web`, installable **PWA** (`/m/manifest.webmanifest`, standalone, any orientation), Web Push (P1), Screen Wake Lock. Host alias `merchant.<domain>` → `/m`.
- **Design rules (tablet):** min touch target 56 px on the order board (44 px elsewhere), body text ≥ 18 px on the board, high-contrast status colours (also distinguishable without colour: icons + text), no hover-dependent UI, everything reachable with one hand.

## 2. Permissions

| Capability | STAFF | MANAGER | OWNER |
|---|---|---|---|
| See order board, accept/reject, accept with changes, mark ready, verify pickup code, print | ✓ | ✓ | ✓ |
| 86 items/options, busy mode, pause ≤ 60 min | ✓ | ✓ | ✓ |
| Pause rest of day / resume after manual pause | — | ✓ | ✓ |
| Menu edit & publish, hours, holiday overrides | — | ✓ | ✓ |
| Refunds on own orders | — | ≤ $50 per order | ≤ captured amount |
| Delivery settings, drivers | — | ✓ | ✓ |
| Invite STAFF | — | ✓ | ✓ |
| Invite MANAGER/OWNER, remove members | — | — | ✓ |
| Stripe payments onboarding, finance, statements, disputes | — | view only | ✓ |
| POS connect/disconnect, route switch request | — | — | ✓ |
| Merchant agreement, fee payer choice, store retire | — | — | ✓ |

Server enforces via `merchant_members.role` and `store_ids` (01) — UI hiding is cosmetic only. The database keeps both as well (01 §3.1, 0068). Money, payouts, agreement, POS and courier changes, what a till's taxes mean, inviting a MANAGER or OWNER, changing a role, removing an OWNER and setting up a store tablet require a **recent sign-in (≤ 10 min)**; otherwise sign in again with a new code.

## 3. Self-serve onboarding (target ≤ 15 min of owner time, excluding Stripe identity checks)

Progress bar with 9 steps; each step saves on "Continue"; owner can leave and resume (email link "Finish setting up {store} on Maple"). Opt-in only: no store is ever created by us without the owner going through this flow (no scraping, no pre-listing).

| # | Screen | Fields / actions | Validation & notes |
|---|---|---|---|
| 1 | Create account | Email or mobile → OTP; first/last name; preferred language | Same identity provider as consumers; marks user as merchant OWNER after step 2 |
| 2 | Your business | Legal name, operating name, business type (corporation / sole prop / partnership), CRA Business Number (optional now, required before LIVE), GST/HST number (`123456789RT0001` format check), QST number if QC, business contact email + phone | No GST/HST number → yellow notice: "Restaurants not registered for GST/HST can't go live yet. Our team will contact you." (capability `merchant.unregistered_allowed`) |
| 3 | Your store | Store name, address (Google Places autocomplete, Canada only), store phone (SMS/voice code verification), cuisine tags (≤ 5 from vocabulary), logo + cover photo (upload, rights checkbox "I own or have permission to use these photos"), short description (≤ 300 chars, sanitized live with inline warnings) | Timezone derived from address; `slug` proposed and editable; QC address → POS-required notice |
| 4 | Hours | Weekly grid with copy-to-days, split shifts, overnight; "Add holiday hours" | Must have ≥ 1 open window |
| 5 | Menu | Three cards: **Build it here** (editor), **Upload CSV** (template download), **Connect Square** (OAuth) · P1: **Snap your menu** (photo import) | Must publish ≥ 1 item; tax category required per item (default PREPARED_FOOD, drinks suggest BEVERAGE) |
| 6 | Get paid | Stripe embedded `account_onboarding` component; explanatory header: "Customers pay you directly through Stripe. Maple never holds your money. Card processing (about 2.9% + 30¢) is charged by Stripe." | Shows live status from `stripe_accounts.card_payments_status`; `notification_banner` component shown when requirements due |
| 7 | Pickup & delivery | Pickup on/off + pickup instructions (≤ 200 chars); prep time (default 15 min); accept timer (60–600 s, default 180); delivery: off / Maple couriers (Uber Direct/DoorDash Drive) / my own drivers / both; zones (radius slider 1–10 km on map, or draw polygon P1); own-driver delivery fee and ETA; min order | Explains delivery fees: "Customers pay the courier cost; tips go 100% to the courier." |
| 8 | Agreement | Plain-language summary card + full merchant terms (EN/FR): 0% commission; $1.00 Maple fee per order paid by the customer (or toggle: "I'll pay the $1 fee so my customers don't see it"); you set your prices and they must match in-store; refunds & disputes; data use (customer data only for fulfilment and support; no selling). Checkbox + typed name signature | Records `agreement_version`, `agreement_accepted_at/by`; fee payer creates the store `fee_policies` row |
| 9 | Test order & submit | "Send me a test order" → a `review_mode` order appears on this device's order board with sound, owner practices Accept → Ready → Verify code (1234). Then **Submit for review** | Store → `READY_FOR_REVIEW`; email "We're reviewing {store} — usually within 1 business day" |

After admin approval (09 §2) the owner gets email + SMS "You're live on Maple 🎉" (emoji allowed in transactional email subject only) and a **Go-live kit**: printable QR counter sign ("Order ahead on ChatGPT, Claude or maple.<domain>"), link to their store page, how-to video.

## 4. Live order board (`/m/orders`) — the most important screen

### 4.1 Start of shift
First open on a device shows **"Start taking orders"** full-screen button. Tapping it: unlocks audio (browsers block autoplay), requests notification permission, acquires Screen Wake Lock, subscribes to SSE. Device registered in `merchant_devices` (schema delta). If no device has an active session during open hours for 10 min, owner gets SMS "No device is receiving Maple orders at {store}."

### 4.2 Layout (landscape tablet)
- Top bar: store switcher (multi-store), status pill (`Open · taking orders` green / `Busy +20 min` amber / `Paused until 7:30 pm` red / `Offline — reconnecting` grey), Busy/Pause button, 86 shortcut, connection indicator.
- Columns: **New** (PLACED) · **Preparing** (ACCEPTED, PREPARING) · **Ready** (READY) · **Out for delivery** (OUT_FOR_DELIVERY, own drivers + couriers) — each card: short code (`K7P-2QX`, large mono), customer first name + last initial, PICKUP/DELIVERY badge, item count, promised time, age timer, channel icon (ChatGPT/Claude/Web).
- Completed today drawer (count + total), Missed orders drawer.

### 4.3 New-order alert
- Full-screen overlay over anything else, chime loop every 4 s (volume ignores in-app slider minimum of 60%), phone vibration pattern, document title flashing "🔔 NEW ORDER", Web Push if backgrounded.
- Content: big countdown ring to `accept_deadline_at`, items with options in kitchen language (names as on POS/menu), kitchen notes highlighted yellow, allergy notes (if present) red with ⚠ icon, total paid, fulfilment type and promised time.
- Buttons: **Accept** → prep time chips `10 · 15 · 20 · 30 · 45 min` (pre-selected = store default + busy extra) → confirm. **Reject** → reasons (`Too busy`, `Item unavailable`, `Closing soon`, `Can't deliver there`, `Other` + text). **Accept with changes** → item list with − / remove per line → preview "New total $X (customer will be notified)"; blocked if reduction > 50% of food subtotal (04 §6) with message "Too many changes — please reject instead."
- After action the overlay closes only when the server confirms (optimistic spinner ≤ 3 s; failure → "Couldn't reach Maple — retrying…" and the action is queued with its idempotency key).

### 4.4 Escalation timeline (per order, server-driven)
| T | Action |
|---|---|
| 0 s | SSE event + push to all store devices + chime |
| 60 s | Second push "Order K7P-2QX waiting — 2 min left", louder chime pattern |
| 90 s (P1) | Automated Twilio voice call to store phone: "You have a new Maple order waiting. Please check your tablet." (once per order, not between 23:00–07:00 store-local unless open) |
| `accept_timeout_seconds` (default 180) | Order `EXPIRED` → void authorization → customer notified; card moves to **Missed orders**; banner "You missed an order. The customer was not charged." |
| 3rd miss in a day | Store auto-paused 30 min (`pause_reason = 'MISSED_ORDERS'`), owner SMS; protects customers |

### 4.5 Order lifecycle actions
- Preparing column: **Mark ready** (one tap). Optional "Start preparing" (ACCEPTED → PREPARING) hidden unless enabled in settings.
- Pickup: Ready card shows **Verify code** → 4-digit keypad → match → `COMPLETED`. Wrong code: shake + "Code doesn't match"; after 5 wrong attempts in 15 min for the order → lock 5 min, show "Ask the customer to open their order page". Override **Hand over without code** (MANAGER+, reason required, logged) for customers whose phone died.
- Delivery (courier API): card shows courier name, vehicle, ETA to store, status; "Courier arrived" chip; if courier late > 10 min past ready → banner with "Contact support" and "Deliver ourselves" (switch to own driver if configured).
- Delivery (own drivers): **Assign driver** (list of active drivers) → driver gets SMS link to driver view (05 §5).
- Prep time adjust after accept: `+5 · +10 · +15 min` → customer notified with new ETA (max 2 adjustments, then support flag).
- Print: browser print of an 80 mm ticket layout (P0); Star CloudPRNT auto-print on accept (P1); ticket shows short code, name, items/options, notes, PICKUP/DELIVERY, "PAID — Maple".
- Cancel after accept: **Can't fulfil** (MANAGER+) → reason → order CANCELED by merchant → full refund + application-fee refund (04 §7.1) → customer notified. Counted in store reliability metric.

### 4.6 Real-time transport
SSE `GET /v1/merchant/stores/:id/events` (auth cookie, `Last-Event-ID` resume, heartbeat every 15 s). If no heartbeat for 30 s → reconnect with backoff (1, 2, 5, 10 s) and poll `GET /v1/merchant/orders?status=live` every 10 s meanwhile. Events: `order.placed`, `order.updated`, `order.canceled`, `delivery.updated`, `store.updated`.

### 4.7 Offline / poor network
- Offline banner (grey) within 5 s of losing heartbeat: "Offline — orders may be delayed. Reconnecting…".
- Actions taken offline are queued in IndexedDB with their idempotency keys and replayed in order on reconnect; conflicts (e.g. order already EXPIRED) shown as a toast "Order K7P-2QX expired before your action reached Maple."
- If **all** store devices are offline and an order is PLACED: SMS to store phone at T+30 s with "New Maple order K7P-2QX ($23.40, pickup 6:42 pm). Open your Maple tablet to accept." P1: two-way SMS "Reply 1 to accept with 15 min prep".

### 4.8 Kitchen ticket (80 mm, monospace, 42 chars/line)
```
MAPLE ORDER            K7P-2QX
PICKUP  ·  Ready 6:42 PM
Alex M.                ChatGPT
------------------------------------------
2  Brown Sugar Boba (L)
   - 50% sugar
   - Less ice
   - + Pudding
1  Popcorn Chicken
   NOTE: extra spicy please
!! ALLERGY NOTE: no peanuts (customer)
------------------------------------------
PAID — Maple (do not charge)     $23.40
Placed 6:24 PM   Accepted 6:25 PM
```
Allergy notes come from the customer's free-text kitchen note only when it matches allergy keywords (EN/FR/ZH list); they are printed prominently but the restaurant's own allergen procedures apply (disclaimer in merchant agreement). The ticket never prints the customer's phone or address (drivers get the address on the driver page, 05 §5).

## 5. Busy, pause, 86

- **Busy mode:** `+10 / +20 / +30 min` → `stores.busy_extra_minutes`; shown to customers as later ready time; auto-clears after 60 min unless renewed (prompt at 55 min).
- **Pause:** `15 min / 30 min / 1 hour / rest of day / until I resume` → `PAUSED` with `paused_until`; search hides the store; open orders continue. Resume button always visible on the top bar while paused.
- **Food-safety stop (EC-243):** red button on the order board, MANAGER+. Asks since when the food may be affected (last hour, 24 hours, 7 days) and what happened. The store becomes `SUSPENDED`/`FOOD_SAFETY` at once; orders not accepted yet are canceled and their holds released; accepting is refused; orders in the kitchen become a P0 item for our staff, and no food leaves: mark ready and hand over (code or override) are refused; canceling and refunding still work, and a held order never ends as "not collected". The restaurant can't lift it: two different staff do, each with a fresh sign-in (09 §2); a store that was paused before goes back to that pause. A pause is for being busy, a stop is for unsafe food.
- **No orders although live (EC-242, EC-245):** without a valid licence, or in a closed place, a red banner on every dashboard page says why, with a link to the licence form for the owner; the status pill says "Not taking orders". The owner gets one email each time it starts.
- **Sold out (86):** quick screen with search + toggles per item and per option (e.g. "Tapioca pearls"); default "until end of day", long-press for "until…" or "indefinitely". Bulk "Reset all at end of day" setting on by default.

## 6. Menu editor (`/m/menu`, desktop-first, works on tablet)

- Left: categories (drag to reorder, availability windows); middle: items (drag, duplicate, archive); right: item editor (name + translations, description, price, tax category with helper text, photo upload with rights checkbox, dietary tags, allergen checklist with explicit "None of these" vs "Not sure" choices, spice level, calories, max qty, modifier groups attach/reorder).
- Modifier group library: create once ("Sugar level", "Ice level", "Toppings"), attach to many items; min/max with plain-language preview ("Customer must choose 1").
- Draft banner: "You have unpublished changes (12)". **Preview** shows exactly what an agent card and the web menu will show. **Publish** runs validation (02 §7) and lists errors/warnings inline.
- POS-sourced stores: editor read-only for items/prices ("Managed in Square — changes sync automatically"); 86 and photos/translations still editable as overlays.

## 7. Settings

- **Store profile:** photos, description, cuisine tags, phone (re-verify on change), pickup instructions, social links (P1).
- **Hours & holidays:** weekly grid, overrides calendar, statutory-holiday prompts.
- **Ordering:** accept timer, auto-accept (POS stores only, OWNER), min/max order, prep time default, scheduled orders (P1).
- **Licence and insurance (EC-245):** the OWNER sends number, issuer and last valid day of the food licence, and of the insurance when own drivers deliver (also in the last onboarding step). Our staff check it; nobody checks their own. A new one replaces the old one when it is checked. Email 30, 7 and 0 days before the end, once each. No valid licence: `FOOD_PERMIT` blocks going live and no new orders come in.
- **Delivery:** mode, zones map, own-driver fee/ETA, drivers list (invite by phone, deactivate).
- **POS:** connection status, last sync, "Sync now", disconnect, request route switch.
- **Notifications:** store phone (voice escalation on/off), SMS recipients (≤ 3), email recipients, daily summary email on/off.
- **Team:** members list, invite (email/phone + role + stores), revoke.
- **Language:** dashboard language per user.

## 7a. Shared-device security

- A counter tablet is a **store device**: signed in once by a MANAGER+, then runs a device session scoped to that store with STAFF permissions only (30-day rolling, revocable from Settings → Devices; revoked automatically if `merchant_devices.revoked_at` set).
- Higher-role actions on a shared device (refund, cannot-fulfil, handover override, pause rest of day) prompt for the manager's 6-digit **staff PIN** (P1; P0: manager signs in on their own phone). PINs are hashed (Argon2id), 5 wrong tries → 15-min lock for that user.
- The device never stores customer phone/address; order data in IndexedDB (offline queue) is limited to ids, short codes and item names and is purged at shift end or after 24 h.
- Lost tablet: OWNER revokes the device; open SSE connections are closed server-side within 30 s.

## 8. Finance (`/m/finance`, OWNER)

- Today / 7 days / 30 days: orders, gross sales (food), customer-paid fees, delivery recoveries, refunds, net to you (from Stripe).
- Stripe embedded components: `payments` (transactions, refunds), `payouts`, `disputes_list` (our own list links to the printable order record, 04 §8), `notification_banner`.
- **Maple statement:** monthly CSV (P0) / PDF tax invoice (P1) — per order: date, short code, application fee components (service fee, delivery, tip pass-through, taxes), credits. Columns spec'd in `09-admin-ops.md` §7.
- Refund action on an order: select lines/amount → reason → confirm modal "Refund $8.50 to the customer's card. This comes from your Stripe balance." → status chip.

## 9. Notifications to merchants (templates, all three languages)

| Event | Channel | Example copy (en-CA) |
|---|---|---|
| New order (all devices offline) | SMS | "Maple: new order K7P-2QX ($23.40, pickup 6:42 pm). Open your Maple tablet to accept within 3 min." |
| Missed order | Push + email digest | "You missed order K7P-2QX. The customer wasn't charged. Tip: turn on voice-call alerts." |
| Auto-pause (missed orders) | SMS | "Maple paused {store} for 30 min after 3 missed orders. Resume anytime in the app." |
| Payments restricted | Email + banner | "Stripe needs more information to keep payments on. Update it in Maple → Finance." |
| POS disconnected | Email + SMS | "Your Square connection was disconnected. New orders are paused until you reconnect." |
| Dispute opened | Email | "A customer disputed order K7P-2QX ($31.20). Respond by {date} in Maple → Finance → Disputes." |
| Licence or insurance about to run out · refused | Email (owners) | "{store}: your food licence ends on {date}" · "We couldn't accept your food licence" with our note |
| Live but no orders: licence missing or place closed | Email (owners), once each time it starts | "{store} is not getting any orders: licence needed" |
| Food-safety stop lifted, checklist still red | Email (owners) | What is missing, in a list |
| Food-safety stop | Email (owners); our admins too when the restaurant started it | "Urgent: {store} is suspended over food safety" |
| Weekly summary | Email | Orders, sales, savings vs 25% commission ("You kept $412 you'd have paid in commission") |

## 10. API surface (merchant REST; cookie session, CSRF token, `Idempotency-Key` on every write)

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/v1/merchant/me` | any member | user, memberships, stores, role per store, `recent_auth_at` |
| POST | `/v1/merchant/onboarding/{step}` | OWNER | steps 2–9; each returns next step + completion % |
| GET | `/v1/merchant/orders?status=live\|today\|missed&store_id=` | STAFF+ | board snapshot (used for SSE resync) |
| GET | `/v1/merchant/stores/{id}/events` | STAFF+ | SSE (§4.6) |
| POST | `/v1/merchant/orders/{id}/accept` | STAFF+ | `{expected_version, prep_minutes}` |
| POST | `/v1/merchant/orders/{id}/accept-with-changes` | STAFF+ | `{expected_version, prep_minutes, removals:[{order_item_id, quantity}]}` |
| POST | `/v1/merchant/orders/{id}/reject` | STAFF+ | `{expected_version, reason, detail?}` |
| POST | `/v1/merchant/orders/{id}/ready` · `/preparing` | STAFF+ | |
| POST | `/v1/merchant/orders/{id}/adjust-prep` | STAFF+ | `{add_minutes: 5\|10\|15}` (max 2) |
| POST | `/v1/merchant/orders/{id}/verify-pickup` | STAFF+ | `{code}` → `VERIFIED \| WRONG_CODE \| LOCKED` |
| POST | `/v1/merchant/orders/{id}/handover-override` | MANAGER+ | `{reason}` |
| POST | `/v1/merchant/orders/{id}/cannot-fulfil` | MANAGER+ | `{reason}` → support-approved cancel |
| POST | `/v1/merchant/orders/{id}/assign-driver` | STAFF+ | `{driver_id}` (05 §5) |
| POST | `/v1/merchant/orders/{id}/refunds` | MANAGER+ | `{lines? , amount_cents?, reason}`; role limits (§2) |
| PUT | `/v1/merchant/stores/{id}/busy` · `/pause` · `/resume` | STAFF+ / MANAGER+ | §5 |
| GET/POST | `/v1/merchant/stores/{id}/stop` | STAFF+ / MANAGER+ | food-safety stop (§5): `{note, hours_back}`, counted on the server's clock |
| GET/POST | `/v1/merchant/stores/{id}/permits` | MANAGER+ / OWNER | licence and insurance (§7): `{kind, number, issuer, expires_on}` |
| POST | `/v1/merchant/devices` · `/devices/{id}/heartbeat` | STAFF+ | heartbeat every 15 s while board open |
| GET/POST/DELETE | `/v1/merchant/stores/{id}/members` · `/drivers` | MANAGER+ / OWNER | invites by email or phone |
| POST | `/v1/merchant/stripe/account-session` | OWNER (recent auth) | returns Stripe Connect embedded `client_secret` for the requested components |
| GET | `/v1/merchant/statements?month=YYYY-MM` | OWNER | signed download URL (10 min) |

Every order action: `SELECT … FOR UPDATE` on the order, check `expected_version`, transition via `domain/order-machine.ts`, write `order_events` + outbox in the same transaction; a stale version returns `409 ORDER_CHANGED` with the current order so the board re-renders.

## 11. Screen states

| Screen | Loading | Empty | Error / degraded |
|---|---|---|---|
| Order board | Column skeletons (≤ 300 ms before showing) | "No orders yet today. You're open and visible on ChatGPT, Claude and the web." + test-order button | Offline banner (§4.7); `PAUSED` red bar with Resume; Stripe restricted → red bar "Payments paused — update Stripe" (store auto-hidden from search) |
| Menu editor | Item list skeleton | Three-card start (build / CSV / connect POS) | Validation panel with jump-to-field links; POS-managed banner |
| Finance | Stripe component spinners | "Your first payout will appear here after your first order." | Stripe component error → "Couldn't load from Stripe. Retry" (never shows raw error) |
| Onboarding | Step skeleton | — | Inline field errors (plain language, FR/ZH translated), never lose typed data (draft autosave every 5 s) |

Destructive actions (reject, cannot fulfil, disconnect POS, remove member, retire store) use a confirm sheet whose primary button repeats the action ("Reject order K7P-2QX"), never "OK".

## 12. Accessibility, language, devices

- WCAG 2.2 AA (shared tokens from 07): contrast ≥ 4.5:1 on all board text; status never by colour alone; focus visible; full keyboard operation on desktop; `aria-live="assertive"` for new-order overlay, `polite` for status changes.
- Sound is not the only alert: overlay + vibration + title flash; setting "Flash screen on new order" for noisy/deaf-staff kitchens.
- Languages: `en-CA`, `fr-CA`, `zh-Hans` per user; kitchen ticket prints item names as the restaurant entered them (no machine translation); dates/times in store timezone with 12/24 h per locale.
- Supported: iPadOS 17+, Android 12+ Chrome, desktop Chrome/Edge/Safari/Firefox (last 2). PWA install prompt on first tablet sign-in. Screen Wake Lock fallback: "Keep this screen on" instructions if API unavailable.

## 13. Product analytics (no customer PII; store id + role only)

`merchant_onboarding_step_completed {step, seconds}`, `merchant_go_live`, `board_shift_started`, `order_alert_shown {latency_ms}`, `order_accepted {seconds_to_accept, prep_minutes}`, `order_rejected {reason}`, `order_expired`, `order_accepted_with_changes {removed_lines}`, `store_paused {duration, reason}`, `item_86 {kind}`, `menu_published {source, items, warnings}`, `pos_connected {provider}`, `refund_issued {role, amount_band}`. North-star for merchants: **acceptance rate** (accepted ÷ placed) ≥ 95% and median seconds-to-accept ≤ 60.

## 14. Requirements

| ID | Requirement | Acceptance criteria |
|---|---|---|
| MRC-001 | Onboarding ≤ 15 min | Given a new owner with menu CSV ready, When completing steps 1–9 (Stripe identity verification excluded), Then median completion time in usability tests ≤ 15 min (n ≥ 5) |
| MRC-002 | Opt-in only | Given any store record, Then it has `agreement_accepted_by` = an OWNER member; API rejects store creation by non-members |
| MRC-003 | Order alert reliability | Given an unlocked device with an active session, When an order is PLACED, Then the overlay + sound appear within 3 s (p95) |
| MRC-004 | Accept | Given PLACED order, When STAFF taps Accept with 20 min, Then `ACCEPTED`, `promised_ready_at = now + 20 min`, capture job enqueued, customer notified |
| MRC-005 | Reject | Given PLACED order, When Reject "Too busy", Then `REJECTED`, void enqueued, customer notified "not charged" |
| MRC-006 | Accept with changes | Given 3 lines, When STAFF removes 1 line ($6) and accepts, Then partial capture amount = original − $6 − its tax; customer notified with new total |
| MRC-007 | Changes cap | Given reduction > 50% of food subtotal, Then "Accept with changes" is disabled with explanation |
| MRC-008 | Expiry | Given no action by deadline, Then `EXPIRED`, void, Missed drawer +1, banner shown |
| MRC-009 | Missed-order auto-pause | Given 3 expiries in one store-local day, Then store PAUSED 30 min, owner SMS |
| MRC-010 | Voice escalation (P1) | Given setting on, no action by T+90 s, Then exactly one call placed to store phone |
| MRC-011 | Pickup code | Given READY pickup order, When correct code entered, Then COMPLETED; 5 wrong codes in 15 min → 5-min lock |
| MRC-012 | Offline queue | Given device offline, When STAFF marks ready, Then action queued and applied on reconnect with the same idempotency key (no duplicate events) |
| MRC-013 | All devices offline SMS | Given no store device heartbeat for 30 s and a PLACED order, Then SMS sent within 30 s of placement |
| MRC-014 | Busy mode | Given busy +20, Then new quotes' `estimated_ready_at` include +20 and it clears after 60 min unless renewed |
| MRC-015 | Permissions server-side | Given STAFF token, When calling publish menu API, Then 403 |
| MRC-016 | Recent auth for money | Given OWNER session older than 15 min, When opening Stripe onboarding or changing fee payer, Then OTP re-verification required |
| MRC-017 | No device receiving | Given store open and no active device session for 10 min, Then owner SMS |
| MRC-018 | Multi-store | Given OWNER of 3 stores, Then store switcher lists 3; order board can show "All stores" with store badge on cards |

## 15. Out of scope / later
Native tablet app (PWA first); two-way SMS accept (P1); kitchen display system mode with bump bar (P2); table-side QR ordering (P2); marketing tools/promotions (P2 — must never create ChatGPT-only prices); loyalty (P2); staff time tracking (never).

## 16. Schema deltas — merged into `01-domain-model.md` §3.3 (01 is authoritative where they differ)

```sql
CREATE TABLE merchant_devices (
  id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES stores(id), user_id uuid NOT NULL REFERENCES users(id),
  label text, push_subscription jsonb, last_heartbeat_at timestamptz, shift_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
ALTER TABLE stores ADD COLUMN voice_escalation_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE stores ADD COLUMN notify_sms_e164 text[] NOT NULL DEFAULT '{}' CHECK (cardinality(notify_sms_e164) <= 3);
ALTER TABLE stores ADD COLUMN busy_until timestamptz;            -- busy_extra_minutes auto-clear
ALTER TABLE orders ADD COLUMN prep_adjustments smallint NOT NULL DEFAULT 0 CHECK (prep_adjustments <= 2);
ALTER TABLE orders ADD COLUMN pickup_code_failures smallint NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN pickup_code_locked_until timestamptz;
-- pause reasons used by 02 / 05 / 08 / 09 (stores.pause_reason exists in 01 as free text)
ALTER TABLE stores ADD CONSTRAINT stores_pause_reason_ck CHECK (pause_reason IS NULL OR pause_reason IN
  ('MANUAL','MISSED_ORDERS','POS_DISCONNECTED','POS_STALE','ROUTE_SWITCH','PAYMENTS_RESTRICTED','ADMIN'));
-- shared-device manager PIN (P1)
ALTER TABLE merchant_members ADD COLUMN staff_pin_hash text;
ALTER TABLE merchant_members ADD COLUMN pin_failures smallint NOT NULL DEFAULT 0;
ALTER TABLE merchant_members ADD COLUMN pin_locked_until timestamptz;
```
