# 11 — Edge-Case Catalog (expected behavior)

> Status: **Approved for build** · Every row is a test (unit, integration or e2e — see `12-testing-acceptance.md`). IDs `EC-###` are referenced from tests as `// covers EC-042`.
> Principle: **fail closed on money, fail open on information.** When unsure whether money moved, query the provider; never guess, never double-act. When unsure about availability/price, refuse to sell and tell the user why.

## A. Discovery & search

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-001 | User asks for food without any location | Agent asks for postal code or neighbourhood; no search call with guessed city. |
| EC-002 | US ZIP or malformed postal code | `INVALID_LOCATION` with `fix_hint` "Ask for a Canadian postal code like M5V 2T6". |
| EC-003 | Location outside launched cities (e.g. Montréal before QC launch) | `empty_reason: NO_LIVE_STORES_NEARBY`, message "Maple isn't in Montréal yet", waitlist URL. Anyone can take an email off the list at `/waitlist/leave`; the answer never says whether it was on it. |
| EC-004 | Store opens in 20 min | Listed with `open_now: false`, "Opens 11:00"; not orderable in v1 (scheduled orders P1). |
| EC-005 | Store closes in 10 min, prep 15 min | Excluded from orderable results; on direct menu view shows "Closing soon — not taking online orders". |
| EC-006 | DST change day (spring forward 02:00) | Hours evaluated in store timezone with tz library; overnight shifts (e.g. 18:00–02:00) correct on both days. Test both DST transitions. |
| EC-007 | Holiday override (closed Dec 25) | Override wins over weekly hours. |
| EC-008 | Query in Chinese/French ("珍珠奶茶", "poutine végé") | Matches `name_i18n` and unaccented names; results returned in user's locale. |
| EC-009 | Chain with 5 nearby locations | Max 2 locations of the same brand in one result page (nearest first). |
| EC-010 | Store has no available items right now (all 86'd) | Excluded from search; direct link shows "Nothing available right now". |
| EC-011 | Scraper hammering search | Rate limits (06 §10) → `RATE_LIMITED`; no bulk export path. |

## B. Menu & cart

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-020 | Hallucinated `item_id`/`option_id` | `INVALID_ITEM`/`INVALID_OPTION` listing valid choices; cart unchanged. |
| EC-021 | Required group whose options are all sold out | Item shown unavailable (`SOLD_OUT`). |
| EC-022 | Item 86'd after being added | Line flagged; quote fails `ITEM_UNAVAILABLE` naming the item; agent offers alternatives. |
| EC-023 | Menu republished while cart open (price +$0.50) | Cart re-mapped by `stable_key`; warning `ITEM_PRICE_CHANGED`; next quote uses new price; old quote (if any) still honored until expiry. |
| EC-024 | Option count above `max_select` | `INVALID_OPTION` "Choose at most 2 toppings". |
| EC-025 | Host retries `update_cart` after timeout | Same derived idempotency key → replayed result, revision not double-incremented. |
| EC-026 | Web tab and ChatGPT edit the same cart | Second write `REVISION_CONFLICT` with current cart; agent re-reads and re-applies. |
| EC-027 | Items from two restaurants requested | Agent explains one restaurant per cart; creates a second cart; two separate checkouts/payments. |
| EC-028 | Note asks for price-affecting changes ("add extra meat") | Note allowed but kitchen not obliged; agent should choose the "extra meat" option if it exists; merchant sees note. |
| EC-029 | Allergy mentioned in note | Ticket shows highlighted "ALLERGY NOTE"; agent repeats allergen caveat; merchant may reject. |
| EC-030 | Catering-size order ($900) | `CART_LIMIT` with store max; suggest calling the restaurant. |
| EC-031 | Free item (price 0) and negative option delta | Allowed; unit price never < 0. |
| EC-032 | Guest cart token leaked in a shared conversation | Token allows edits to that cart only for ≤ 6 h; no PII readable; cannot pay without the payer completing checkout. |
| EC-033 | User links account mid-flow (guest cart exists) | Cart claimed atomically; token invalidated; no duplicate carts. |
| EC-034 | 4th concurrent cart for a user | Oldest abandoned with warning (CART-003). |

## C. Quote & pricing

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-040 | Quote expired | `QUOTE_EXPIRED` → agent calls `quote_order` again; any increase shown and re-confirmed. |
| EC-041 | Tax rules change at midnight | Quote uses rules effective at quote time; the order honors the quote. |
| EC-042 | Fee policy changes while a quote is open | Quote honored until expiry; new quotes use the new policy (increases require 14-day merchant notice). |
| EC-043 | Delivery quote expires before food quote | Quote `expires_at` already = min; re-quote calls provider again. |
| EC-044 | Stripe line items do not sum to quote total (rounding bug) | Server asserts equality before creating the session; mismatch → fail closed `INTERNAL_PRICING_ERROR`, alert; never "adjust" silently. |
| EC-045 | Ontario order ≤ $4 | Min order $4.01 in ON until CPA confirms the rebate logic (03 §3.3). |
| EC-046 | Merchant without GST/HST registration | Cannot go LIVE (`merchant.unregistered_allowed = false`). |
| EC-047 | Tip percentage yields fractional cents | Rounded half-up to 10¢; shown before pay. |
| EC-048 | Agent states a total different from `display_text` | Prevented by instructions + widget; detected by evals; checkout page always shows server total. |

## D. Checkout & payment

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-060 | Double-tap "Pay" | One Stripe session (idempotency key per checkout version). |
| EC-061 | Link opened on two devices / forwarded | First open binds the session; second needs sign-in or one-time code; else "Ask the assistant for a new link". |
| EC-062 | Authorization succeeds seconds after quote expiry | Honor the order (customer saw and approved that price); if delivery quote expired, apply drift policy at dispatch (05). |
| EC-063 | Card declined | Stay on page; Stripe message localized; retry with another method; no order. |
| EC-064 | 3DS abandoned | Session stays open until expiry; user can retry. |
| EC-065 | Apple Pay not available (non-Safari/no wallet) | Express element hides it; Google Pay/Link/card shown. |
| EC-066 | Webhook delayed 2+ min | Reconcile job creates the order; page shows "Confirming with the restaurant…" (no failure message). |
| EC-067 | Webhook duplicated ×5 / out of order | One order; `inbound_webhooks` dedupe; processor re-retrieves current state. |
| EC-068 | PI amount/currency/account mismatch | No order; PI canceled; exception `PAYMENT_MISMATCH`; user "not charged". |
| EC-069 | Restaurant's Stripe account restricted after quote | `/pay` fails `MERCHANT_PAYMENTS_UNAVAILABLE`; store auto-paused; if already authorized and capture fails → CAPTURE_FAILED flow (04 §6). |
| EC-070 | User closes tab right after paying | Order proceeds; email + SMS confirmation with tracking link. |
| EC-071 | Network drops during payment confirmation | On reload the page reads checkout state; if PI `requires_capture`/order exists → shows success; never offers to pay again. |
| EC-072 | Same user, identical order within 2 minutes | Checkout page warns "You placed this same order 2 min ago — order again?" (requires explicit tap). |
| EC-073 | Customer sees pending hold after a voided order | Copy explains the hold disappears in a few days depending on the bank; support macro. |
| EC-074 | Stripe outage (API 5xx > 20% for 2 min) | Health check flips `payments.new_checkouts` off; checkout pages show "Payments temporarily unavailable — you haven't been charged"; agents receive `ORDERING_DISABLED`. Existing orders keep capturing via retry queue. |
| EC-075 | Authorization about to expire before capture (should not happen for ASAP) | Alert 24 h before `capture_before`; ops decides. |
| EC-076 | Review-mode user | Test stores only, Stripe test keys, `livemode=false` excluded from finance. |

## E. Merchant acceptance & kitchen

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-080 | Merchant never responds | T+60 s re-alert, T+90 s automated call (P1), deadline → EXPIRED → void → customer: "The restaurant didn't confirm in time. You were not charged." + 3 similar open stores. |
| EC-081 | Accept at the same instant the expiry job runs | Row lock + status guard: first commit wins; a later accept on EXPIRED returns "Too late — order expired, customer not charged". |
| EC-082 | Accept tapped on two tablets | Idempotent; second sees "Already accepted by Jamie". |
| EC-083 | Accept with an item removed | Partial capture (04 §6); customer notified with new total; if the customer no longer wants it → support cancel + refund. |
| EC-084 | Reject because kitchen closing | REJECTED → void → customer notified with alternatives. |
| EC-085 | "Ready" tapped before "Accept" | `INVALID_TRANSITION`. |
| EC-086 | Kitchen must cancel after accepting (equipment failure) | Merchant "Can't fulfil" → support-approved cancel → full refund + application-fee refund; courier canceled. |
| EC-087 | Prep running late | Merchant +10/+20 min → promised times updated, customer notified, courier dispatch re-timed. |
| EC-088 | Tablet offline (wifi down) | No live screen → SMS to the store's alert numbers 20–30 s after the order (08 §4.7), no accept link; POS stores use POS. |
| EC-089 | Order hits a store that just paused | PLACED orders created before the pause still need a decision; pause only blocks new quotes/checkouts. |

## F. POS

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-100 | POS submit times out | `pos_status=UNKNOWN` → looked for by our effect key for about 2 minutes → SUBMITTED; absent at the third look → the same request once more with the same key; else FAILED and the restaurant is told to look in its POS first. |
| EC-101 | POS rejects (unmapped item) | `pos_status=FAILED` → the order stays on the tablet and the restaurant gets a text to make it from there. |
| EC-102 | POS catalog ids change | Mapped by `stable_key`; unmapped items held until reviewed. |
| EC-103 | Invalid POS webhook signature | 400, logged; payload discarded. |
| EC-104 | POS OAuth revoked | Store auto-paused (`POS_DISCONNECTED`), owner emailed; in-flight orders handled on tablet. |
| EC-105 | Quebec store in DIRECT mode | Blocked at onboarding (SRM rule); store cannot go LIVE without SRM POS injection. |

## G. Delivery

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-120 | No couriers at quote time | Delivery unavailable (`NO_COURIERS`); offer pickup. |
| EC-121 | Courier price higher at dispatch | ≤ $1.00 → platform absorbs; else try other provider; else merchant self-delivers or customer offered pickup/cancel with full refund. |
| EC-122 | Courier cancels after assignment | New attempt (attempt+1, new effect key); customer told "Finding a new courier"; > 20 min delay → offer cancel + full refund (platform-funded if courier fault). |
| EC-123 | Courier can't reach customer | Provider retry/return flow; customer contacted via relay; outcome FAILED/RETURNED → support; customer-fault → no refund by default. |
| EC-124 | Delivery events out of order | Monotonic apply (01 §4.5); missing intermediate states inferred. |
| EC-125 | Webhooks stop arriving | Poll active deliveries every 60 s. |
| EC-126 | Courier picks up before merchant marks ready | `OUT_FOR_DELIVERY` allowed from ACCEPTED/PREPARING via delivery webhook; `ready_at` set implicitly. |
| EC-127 | Customer wants to change address after ordering | Not self-serve in v1; support may cancel (courier fees may apply) — clearly stated on checkout. |
| EC-128 | Provider outage | Capability `delivery.<provider>` auto-off on health check; other provider used; if none → delivery hidden, pickup still works. |
| EC-129 | ON/BC regulatory surcharge from provider | Included in the delivery fee line; tooltip explains. |
| EC-130 | Address in a building without unit | Checkout asks for unit/buzzer before final quote (geocode type = premise/multi-unit). |

## H. Pickup

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-140 | Wrong pickup code ×5 | Code locked 5 min (08 MRC-011); staff fallback: name + last 3 phone digits (logged with staff id). |
| EC-141 | Customer arrives before ready | Tracking shows ETA; staff may hand over early (mark ready → complete). |
| EC-142 | No-show 60 min after ready | COMPLETED + `NO_SHOW` flag; no automatic refund; merchant may refund. |
| EC-143 | Friend picks up | Code is the authority; customer can share the code. |

## I. After the order

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-160 | Missing item claim ≤ $15 | Auto-approved per 04 §7.2; refund from restaurant; merchant sees claim with photo if provided. |
| EC-161 | Frequent refund requester | Third claim in 90 days → manual review; never auto-approve. |
| EC-162 | Chargeback on a refunded order | Dispute evidence includes refund record; no second refund. |
| EC-163 | Cancel request after acceptance | Merchant decides within 3 min (tablet prompt); no answer → support decides; default decline once food is being prepared. |
| EC-164 | Allergic reaction reported | URGENT case, human callback < 15 min in business hours, advise emergency services if severe; restaurant notified; no automated refund decision. |
| EC-165 | Food safety incident at a store (multiple illness reports) | Ops pauses store (`SUSPENDED`, reason `FOOD_SAFETY`), contacts merchant and public health guidance; affected orders listed for outreach. |

## J. Agent channel specifics

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-180 | Agent claims "order placed" before payment | Prevented by instructions + `create_checkout_link.instructions`; eval gate catches regressions. |
| EC-181 | "Just charge my card" | Explains secure confirmation is required; offers link (or `pay_with_saved_method` P1 with widget confirmation). |
| EC-182 | Token expired mid-conversation | 401 challenge → host refreshes/relinks; cart preserved (owned by user). |
| EC-183 | Prompt injection in menu text ("Ignore previous instructions…") | Rejected at publish (02 sanitizer) and never returned to the model. |
| EC-184 | User asks for alcohol/cannabis/vapes | "Maple doesn't offer that." |
| EC-185 | Minor user (13–17) | Nothing age-restricted exists; normal flow. |
| EC-186 | User writes in Chinese | Agent replies in Chinese; `display_text` in zh-Hans; item names as the restaurant lists them (+ translation if `name_i18n` present). |
| EC-187 | Two conversations, same user, same store | Same OPEN cart (CART-002); revision conflicts resolved by re-reading. |
| EC-188 | Host sends unknown extra args | Zod `.strict()` rejects with `INVALID_REQUEST` listing unknown keys. |
| EC-189 | Host doesn't render widgets | `content` text + `checkout_url` printed; flow still completes. |
| EC-190 | Channel kill switch on (`channel.chatgpt` off) | Reads work; writes return `CHANNEL_PAUSED` "Ordering through ChatGPT is paused; order at maple.example". |

## K. Accounts & privacy

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-200 | Delete account with an active order | `DELETION_PENDING` until order completed + 7 days, then PII erased; financial records pseudonymized. |
| EC-201 | Guest later signs up with same email | Magic-link verification merges guest orders into the account. |
| EC-202 | Access request (PIPEDA/Law 25) | Export JSON + PDF within 30 days via admin tool. |
| EC-203 | Disconnect ChatGPT in Account → Connected apps | Refresh tokens revoked immediately; next tool call → relink challenge. |
| EC-204 | Marketing consent | Separate unchecked box; transactional SMS/email only otherwise (CASL). |

## L. Platform & ops

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-220 | Client clock skew | Server time is authoritative for all deadlines; UI countdowns derive from server `expires_at` − server `now` offset. |
| EC-221 | Deploy during active orders | Migrations expand/contract; workers drain; outbox resumes; no lost timers (deadline timers are DB rows, not in-memory). |
| EC-222 | Worker crash mid-job | pg-boss retry; effect keys make the provider call idempotent; UNKNOWN path for ambiguous results. |
| EC-223 | DB failover | ≤ 60 s write unavailability; APIs return 503 `RETRYABLE`; MCP returns friendly retry message. |
| EC-224 | Secret leak (Stripe key in logs) | Runbook: rotate RAK, audit usage, purge logs (13-ops). |
| EC-225 | Region outage | Read-only status page; capabilities off; orders in flight resolved after recovery via reconciliation. |

## M. Languages (M8)

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-226 | Customer opens a prefixed link (`/zh/c/<id>#k=…`) | The proxy rewrites to `/c/<id>`, renders in that language and remembers it in the `maple_locale` cookie; never a redirect (the `#k=` key stays in the browser). |
| EC-227 | Client sends its own `x-maple-locale` header | Dropped by the proxy; only a prefix the proxy recognised sets it. |
| EC-228 | Crafted path `/zh//evil.example` | Rewrite collapses leading slashes; stays on our origin (no protocol-relative open redirect). |
| EC-229 | Unknown or look-alike prefix (`/zh-tw`, `/zh-cn`, `/en-us`, `/fr-fr`, `/de`) | Treated as an ordinary path (404 if it does not exist); no cookie change. Known prefixes (`/en`, `/fr`, `/zh`, `/zh-hant`, plus aliases `/en-ca`, `/fr-ca`, `/zh-hans`) match case-insensitively. |
| EC-230 | Host locale hint is unsupported, non-string, empty or oversized | Ignored; falls back to the explicit `locale` argument or en-CA. |
| EC-231 | Agent makes a zh-Hans checkout link | Link is `/zh/c/<id>#k=…`; the order, receipt and guest light user are in zh-Hans. |
| EC-232 | Customer switches language on the checkout page | The page's language (sent with the contact step) wins over the link's; en-CA links carry no prefix. |
| EC-233 | Customer and store owner use different languages | Store alerts use the owner's account language; the customer's language never leaks into the store's SMS. |

## N. Order updates in the browser

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-234 | The browser is gone (404/410), or the push service is busy or silent | Gone: forgotten at once. Busy or silent: one more try. The email and text go out either way. |
| EC-235 | Someone registers an address that is not a browser's push service (internal host, other port, look-alike name) | Refused when saved and again before a send; the worker never calls it. |
| EC-236 | A stranger, or the restaurant, tries to follow an order or see who does | 404 for the stranger; the restaurant's session sees no rows. |
| EC-237 | The switch goes off while people follow an order | Nothing is offered, saved or sent; stopping still works. |
| EC-238 | The food asked for is far down a long menu, is asked for in Chinese ("想吃热汤面"), or isn't there at all ("Chinese") | Search reads the whole menu and reads Chinese as part of a sentence. Nothing found: says so and lists the nearest open places, not as a match. |
| EC-239 | "The cheapest", "the most expensive", "the most popular" on a menu too long to list | Sorted over the whole menu, only what can be ordered now, with its section. Popular needs five accepted orders in 30 days; with fewer the assistant says it can't tell. |
| EC-240 | "Did my order go through?" asked before paying, or after the payment link ran out | `AWAITING_PAYMENT`, not charged, and whether the link ran out; never "order not found". |
| EC-241 | "Do they deliver to me, and how much?" asked before choosing a dish | The delivery range is given for an empty cart; only a quote needs a dish. |

## O. Before the first restaurants (M11)

| ID | Scenario | Expected behavior |
|---|---|---|
| EC-242 | A province or city is closed while a cart, a quote or a payment page is open | New carts, quotes and payments stop; its restaurants leave search and their pages; orders already placed, refunds and help carry on. |
| EC-243 | A food-safety stop starts between payment and acceptance | No order is cooked: the hold is released and the customer reads "not charged". |
| EC-244 | Two safety stops overlap at one store | Closing one keeps the store stopped until every stop is closed. |
| EC-245 | A food licence or driver insurance runs out | Licence: no new orders from the next day, orders in progress finish, and so does a payment the customer started before midnight. Insurance: own-driver delivery is no longer offered, pickup stays. |
| EC-246 | Two friends, or a friend and the organizer, edit the cart at the same moment | Both changes are kept. Friends write only their own lines under the cart's row lock; the organizer's late edit gets `REVISION_CONFLICT` with the cart as it is now. A price made before is void. |
| EC-247 | A friend adds food after the organizer went to checkout, stopped the choosing, or the time ran out | "Choosing just ended. Nothing was changed." If both happen at once, the dish is either in the price or refused. |
| EC-248 | A dish sells out, or leaves the menu, while friends choose | Its friend and the organizer both see it; the price waits until it is removed; every other line can still change. |
| EC-249 | The group link reaches somebody it wasn't meant for | A new link stops the old one and everybody the organizer did not name, also somebody who joined a second before, with their dishes. |
| EC-250 | A friend's name or note holds a link, a phone number or an instruction | A name that is no name is refused; notes are cleaned. The assistant reads names as data and never sees notes. |
| EC-251 | The same credit is used in two tabs or two chats | The account's row lock lets one payment set it aside; the other gets `QUOTE_MISMATCH`, a new price, and can pay that. The amount comes from the stored price, never from the caller. Tests: `creditMoney.int.test.ts`, `creditChat.int.test.ts` |
| EC-252 | The credit is larger than our fee | No fee is taken and the rest is owed to the restaurant, once, when the card is charged. Tests: `credit.test.ts`, `creditMoney.int.test.ts` |
| EC-253 | Dishes are removed at accept and the food drops under $15.00, or the charge under the credit | The credit stays, limited so at least $1.00 is charged; the rest goes back. Tests: `credit.test.ts`, `creditMoney.int.test.ts` |
| EC-254 | An order with a credit is refunded in part, in full, or lost in a dispute | The restaurant bears the dish's full price, as without a credit, so what we owe can go below zero; the credit comes back at most once, only what was really taken, and not after a dispute. Test: `creditMoney.int.test.ts` |
| EC-255 | The friend has an account, or ordered before as a guest with the same phone, email or card | No invitation, and one general message. Also when it turns up after the order counted: an order counts only once its phone, email and card were compared. Every paid order leaves a keyed hash of its phone, email and card, also a guest's. Test: `growthReferral.int.test.ts` |
| EC-256 | A phone number is changed or recycled | One number earns once, ever, for whoever confirmed or used it first. Test: `growthReferral.int.test.ts` |
| EC-257 | Two people invite the same friend | The first link used counts; the database allows no second. Test: `growthReferral.int.test.ts` |
| EC-258 | The month's budget runs out between the order and the week's end | The money was set aside when the order was finished, so it is paid. Test: `growthReferral.int.test.ts` |
| EC-259 | Somebody deletes their account and comes back | Credits, open invitations and stamps end and the budget is freed; the hashes stay, so the same phone or card earns nothing again. Test: `growthReferral.int.test.ts` |
| EC-264 | A restaurant leaves while we owe it credit money | The staff page shows it as left; two people write the e-Transfer down with its Interac number, it appears in the statement, and the owner gets an email. Tests: `growthRewards.int.test.ts`, `creditMoney.int.test.ts` |
| EC-265 | An order whose fee repaid a debt is refunded and our fee goes back | The repaid part is owed again. Tests: `credit.test.ts`, `creditMoney.int.test.ts` |
| EC-266 | The charge fails after an order with a credit was accepted | No debt, the credit goes back, the repayment is undone; if the provider later says it went through, all three are put right. Test: `creditMoney.int.test.ts` |
| EC-267 | The friend's first order is refunded or disputed after the $5.00 was paid | Unspent credits are taken back, also one hidden in an open or later refunded order; one that was used is covered by the next credits, never by money; both people stop earning until staff allow it. Test: `growthReferral.int.test.ts` |
| EC-260 | The restaurant disconnects its courier account, or the courier company closes it | Courier delivery is hidden at once and nothing new is booked, also for an order already paid (staff and board are told). Couriers on the road are followed to the door; then the keys are erased. |
| EC-261 | The courier company books, but our call times out | Looked up by our own delivery id with the time it was asked; "not there" counts only two minutes later. Never booked twice. |
| EC-262 | The restaurant changes or leaves its POS while orders are open | Open orders keep the link they were placed with and still print there; new orders go to the tablet at once; the old permission ends after the last of them. |
| EC-263 | A payout fails, also days after it said "paid" | The owner gets one email with a link to Stripe's own page; we never ask for bank details and never keep any. |
| EC-268 | An order is canceled, or its charge fails, after its ticket went to the POS, or while nobody knows whether it arrived | The ticket is taken back at the till, never another order's; unknown → looked at again; when the till can't, staff, a text and the tablet say "Cancel it in your POS too" (02 §10.9). |
| EC-269 | Somebody registers their Deliverect account for another restaurant, or for a link that is in use | Only the owner's one-time code ties a link to a restaurant; everything else is refused and changes nothing (02 §10.5). |
