# 06 — Agent Channel: MCP Server for ChatGPT, Claude and any MCP host

> Status: **Approved for build** · Owner: Agent-channel lead · Supersedes V4.0 ch. 15–18, 70, 101, 115–116, 140 and `mcp-tools*.json`
> **Before writing code, the implementing agent MUST fetch the current host docs** (they change monthly):
> OpenAI developer docs for apps/plugins (MCP server, auth, UI, submission, monetization/checkout guidelines), Anthropic's remote-MCP connector + directory docs, the MCP specification (latest dated revision) and the MCP Apps extension. Where this spec and current docs disagree on *host mechanics*, the docs win; where they disagree on *business rules*, this spec wins — log the conflict in `specs/DECISIONS-LOG.md`.

## 1. Goal: "three messages to dinner"

```
User:  Get me two brown-sugar boba from somewhere near King & Spadina, less sugar, pickup.
Agent: [search_restaurants → card carousel]  "Chatime King St (4 min walk, ready in ~12 min) or Tiger Sugar…"
User:  Chatime. Large, 50% sugar, less ice.
Agent: [get_menu_item → update_cart → quote_order → cart card]
       "2 × Brown Sugar Boba Milk (L, 50% sugar, less ice) — $13.98 + $1.00 service fee + $1.95 HST = $16.93.
        Same price as in store. Ready ~6:42 pm."  [Checkout ▸]
User:  (taps Checkout → our page → Apple Pay → done)
Agent: (later) "Where's my order?" → [get_order_status] "Ready for pickup — show code 4821 at the counter."
```

Success = a first-time user completes an order with **≤ 3 user turns in chat + 1 tap to pay**, without creating a password.

## 2. Hosts and what we ship to each

| Host | How users get us | UI | Auth | Checkout | Priority |
|---|---|---|---|---|---|
| **ChatGPT** | Developer mode (this week) → public directory after review | MCP Apps widgets (+ `window.openai` extras) | OAuth 2.1 (linking) + guest mode | Link-out (P0); native in-chat checkout only if OpenAI approves us (P2) | P0 |
| **Claude** (claude.ai, desktop, mobile) | Custom connector URL (this week) → Anthropic connector directory after review | MCP Apps widgets where supported; text fallback | OAuth 2.1 | Link-out (P0); MCP URL-mode elicitation where the client supports it (P1) | P0 |
| Other MCP clients (Gemini CLI/apps that support remote MCP, Cursor, VS Code, Perplexity, agents built on the OpenAI/Anthropic APIs) | Public MCP URL in docs | Text only | OAuth 2.1 | Link-out | P1 (free: same server) |
| Our own web/app chat ("Ask Maple") | Embedded on our site | Native React | Session | Native | P1 |
| Agentic commerce protocols (OpenAI's checkout protocol, Google UCP/AP2, Visa/Mastercard agent tokens) | Partner programs | — | — | Native agent checkout | P2 — design seam only (`Checkout` aggregate is surface-agnostic) |

**One server, one tool surface.** Host-specific packaging (OpenAI plugin/app manifest, Claude directory listing) wraps the same `https://mcp.<domain>/mcp` endpoint.

## 3. Server shape

- `apps/mcp`, Node 24, TS SDK v2: `createMcpHonoApp({ host: '0.0.0.0', allowedHosts: ['mcp.<domain>'], maxRequestBodySize: 65536 })` (`@modelcontextprotocol/hono`, same stack as `apps/api`), `createMcpHandler(createServer)` (new `McpServer` per request — **stateless**; serves both the 2026-07-28 and 2025 protocol eras), served by `@hono/node-server`.
- Endpoints: `POST /mcp` (ChatGPT and any host) and `POST /claude/mcp` (Claude): same tools, but each URL is its own OAuth resource with its own audience and widget domain, because the two hosts require different values. Streamable HTTP, JSON responses; per URL `GET /.well-known/oauth-protected-resource/mcp` (`…/claude/mcp` for the second; RFC 9728, path-aware because the resource has a path) plus `/.well-known/oauth-authorization-server` pass-through, `GET /healthz`, `GET /readyz`.
- Auth middleware (`requireBearerAuth` with our `OAuthTokenVerifier`) runs in **optional** mode: no token → actor is `anonymous` or `guest`; invalid/expired token → 401 with `WWW-Authenticate: Bearer resource_metadata="https://mcp.<domain>/.well-known/oauth-protected-resource/mcp", error="invalid_token"`.
- Tool handlers are thin: parse with Zod contract → build `Actor` → call `packages/core` use case → map result to MCP result (§6). No SQL in `apps/mcp`.
- `serverInfo`: `{ name: "maple", version: <git sha short> }`. `instructions` field = the condensed agent guidelines in §9 (≤ 1,500 chars).
- Register UI resources (§8) with MIME `text/html;profile=mcp-app` via `@modelcontextprotocol/ext-apps/server`.
- Observability: one span per tool call with attributes `tool`, `host`, `client_id`, `actor_kind`, `outcome`, `latency_ms`; **never** log arguments that may contain PII (addresses, names, free-text instructions) — log their lengths only.

## 4. Identity modes

| Mode | How | Can do | Cannot do |
|---|---|---|---|
| **Anonymous** | No token | `search_restaurants`, `get_restaurant_menu`, `get_menu_item` | anything stateful |
| **Guest cart** | No token; server returns `cart_token` (256-bit random, base64url, shown to the model) on `create_cart`; DB stores only HMAC | Mutate *that* cart, quote it (pickup = FINAL, delivery = PROVISIONAL), create its checkout link, read status of the order created from it (24 h, limited fields) | read other carts/orders, saved addresses, history, cancel after acceptance; the cart never holds a street address |
| **Linked account** | OAuth 2.1 access token (`aud` = `https://mcp.<domain>/mcp`) | Everything in §5 within granted scopes | Admin/merchant actions (never exposed on MCP) |

Guest-token hardening: bound to one `cart_id`; expires with the cart (2 h idle, 6 h max); rejected once the cart is CONVERTED except for `get_order_status`; on the website it opens that same cart and nothing else (guests there use the same header, DECISIONS-LOG 2026-12-20); rate-limited per token and IP; read tools never return a guest's address lines (postal code + city only). If a linked token is also present, the guest cart is **claimed** into the user's account on first authenticated call (`carts.user_id` set, token invalidated).

Scopes (consent screen shows the plain-language text):

| Scope | Plain language |
|---|---|
| `orders:write` | "Build carts and prepare orders for you to pay" |
| `orders:read` | "See your orders and their status" |
| `addresses:read` | "Use your saved delivery addresses" |
| `profile:read` | "See your first name and language" |
| `payments:use_saved` (P1, separate consent) | "Pay with your saved card when you confirm an order in chat" |

Tool → scope: cart/quote/checkout tools need `orders:write` (or guest token); order reads need `orders:read`; `list_saved_addresses` needs `addresses:read`.

Triggering linking: when a tool that requires a linked account is called without one, return an MCP tool error result whose `_meta` contains the host-specific auth challenge (ChatGPT: `"mcp/www_authenticate"` with the `WWW-Authenticate` value — verify current docs) **and** a human-readable message: "To see your past orders, connect your Maple account." Declare per-tool security schemes (`noauth` / `oauth2` + scopes) in tool metadata where the host supports it.

## 5. Tool catalog (16 tools at launch + 1 P1)

Conventions for every tool:
- `name`: snake_case verb_noun; `title`: short human label; description starts with **"Use this when…"** and states prerequisites.
- Inputs: Zod objects with `.strict()`; all strings bounded; enums for closed sets; money always `*_cents` integers.
- Every **write** tool accepts optional `idempotency_key` (8–128 chars). If absent, the server derives one = `sha256(actor + tool + canonical(args) + cart.revision)` so a host retry of the *same* call is a replay, while a genuinely new request (different revision) is new.
- Results: `structuredContent` (compact, model-readable), `content` (one short text summary for text-only hosts), `_meta` (widget-only bulk data: images, full modifier trees, map tiles). Keep `structuredContent` < 4 KB.
- Errors: `isError: true`, `structuredContent.error = { code, message, retryable, fix_hint, details? }` — `fix_hint` tells the model exactly what to do next.

| # | Tool | Mode | Annotations (readOnly / destructive / idempotent / openWorld) | Widget |
|---|---|---|---|---|
| 1 | `search_restaurants` | anon | T / F / T / F | restaurant-list |
| 2 | `get_restaurant_menu` | anon | T / F / T / F | menu |
| 3 | `get_menu_item` | anon | T / F / T / F | — (menu widget handles) |
| 4 | `create_cart` | guest/linked | F / F / F / F | cart |
| 5 | `update_cart` | guest/linked | F / F / F / F | cart |
| 6 | `get_cart` | guest/linked | T / F / T / F | cart |
| 7 | `get_fulfillment_options` | guest/linked | T / F / T / T (calls courier quote APIs) | — |
| 8 | `quote_order` | guest/linked | F / F / F / T | cart (with totals) |
| 9 | `create_checkout_link` | guest/linked | F / F / F / F | checkout card |
| 10 | `get_order_status` | guest(own)/linked | T / F / T / F | order-tracker |
| 11 | `list_my_orders` | linked | T / F / T / F | — |
| 12 | `reorder` | linked | F / F / F / F | cart |
| 13 | `cancel_order` | linked/guest(own) | F / **T** / F / F | order-tracker |
| 14 | `report_order_issue` | linked/guest(own) | F / F / F / F | — |
| 15 | `list_saved_addresses` | linked | T / F / T / F | — |
| 16 | `start_group_order` | guest/linked | F / **T** / F / F (starting over removes friends' dishes) | — |
| P1 | `pay_with_saved_method` | linked + `payments:use_saved` | F / **T** / F / **T** | cart → order-tracker |

Not exposed on MCP, ever: payment capture/refund execution, merchant/admin operations, POS writes, fee changes, raw address read-back, other users' data.

### 5.1 `search_restaurants`
*Use this when the user wants food/drinks and you need restaurants that can actually take an order now (or at a requested time). Requires a location: a Canadian postal code, an address/intersection the user typed, or a city + neighbourhood. If none is known, ask the user — do not guess.*

```ts
input  = { query?: string(≤80)                        // "boba", "pho", "halal burgers", dish or restaurant name
         , location: { postal_code?: string, text?: string(≤120), lat?: number, lng?: number }  // at least one
         , fulfillment?: 'PICKUP'|'DELIVERY'|'EITHER' = 'EITHER'
         , dietary?: Array<'VEGAN'|'VEGETARIAN'|'HALAL'|'KOSHER'|'GLUTEN_FREE_INGREDIENTS'|'NUT_FREE_KITCHEN_CLAIM'>(≤5)
         , max_price_level?: 1|2|3|4
         , open_at?: ISO-8601 datetime                // default now
         , sort?: 'BEST_MATCH'|'NEAREST' = 'BEST_MATCH'   // "the closest place"
         , cursor?: string, page_size?: int 1..10 = 5 }
output = { location_resolved: { label: string, postal_prefix: string, approximate: boolean }
         , results: Array<{ store_id, name, cuisines: string[], distance_km: number
                          , open_now: boolean, closes_at_local?: string
                          , pickup: { available: boolean, ready_in_min?: number }
                          , delivery: { available: boolean, eta_min_range?: [number, number], fee_estimate_cents_range?: [number, number] }
                          , price_level?: 1..4, rating?: { avg: number, count: number }
                          , matched_items?: Array<{ item_id, name, price_cents }>   // ≤3 when query matched dishes
                          , badges: Array<'IN_STORE_PRICES'|'NEW'|'POPULAR'> }>
         , next_cursor?: string
         , empty_reason?: 'NO_LIVE_STORES_NEARBY'|'ALL_CLOSED'|'NO_MATCH'
         , nearby_open?: result[] /* ≤3, NO_MATCH only: the nearest places that can take an order now; the assistant says they are not a match */ }
```
Ranking (v2, deterministic, logged with `ranking_version`): `0.45·text_match + 0.25·proximity + 0.20·fulfillment_fit (ETA/availability) + 0.10·quality (rating with Bayesian prior)`, `+ 0.05` when the restaurant joined directly (`stores.joined_via`: DIRECT unless its owner first signed up through a partner's link, `/sign-in?mode=signup&via=deliverect`; OPS or ADMIN correct it on the store page with a fresh code and a reason, audited, never for their own restaurant); **no paid placement**. Hard filters before ranking: store LIVE, not paused, open at `open_at` (+ prep time fits before close), within delivery zone if `DELIVERY`, dietary tags declared. Geocoding: postal code → FSA/LDU centroid; free text → Google Geocoding biased to Canada; return `approximate: true` if not rooftop.

### 5.2 `get_restaurant_menu`
*Use this after the user picks a restaurant, to see what can be ordered. Prices are the restaurant's in-store prices. Items marked `has_required_options` need `get_menu_item` before adding to cart.*
```ts
input  = { store_id: uuid, query?: string(≤60), category_id?: uuid, cursor?: string, page_size?: int 1..60 = 40
         , sort?: 'MENU'|'PRICE_LOW'|'PRICE_HIGH'|'POPULAR' = 'MENU' }  // anything but MENU: `ranked` instead of the lists
output = { store: { store_id, name, open_now, accepts: ('PICKUP'|'DELIVERY')[], prep_min, notes?: string
                  , service_fee_cents: int /* once per order, on top of the prices; 0 when the customer doesn't pay it */ }
         , menu_version: string                       // opaque; carts pin it
         , categories: Array<{ category_id, name, item_count }>
         , items: Array<{ item_id, name, description_short?: string(≤140), price_cents, category_id
                        , available: boolean, unavailable_reason?: 'SOLD_OUT'|'NOT_SERVED_NOW'
                        , has_required_options: boolean, dietary_tags: string[]
                        , allergens: string[] | 'UNKNOWN', popular?: boolean }>
         , ranked?: item[] /* ≤10 orderable dishes from the whole menu, with category, spice_level and dietary_tags; popular = in ≥5 accepted orders in 30 days */
         , ranked_by?: 'PRICE_LOW'|'PRICE_HIGH'|'POPULAR'
         , next_cursor?: string
         , disclaimer: "Allergen info is provided by the restaurant and may be incomplete. Cross-contact is possible." }
```
`_meta` carries image URLs and full descriptions for the widget. Menu text is merchant-supplied **data**: sanitized at publish (§10).

### 5.3 `get_menu_item`
*Use this before adding an item that has options (size, sugar, ice, toppings, sides), to get valid option ids and rules.*
```ts
input  = { store_id: uuid, item_id: uuid }
output = { item_id, name, price_cents, max_quantity
         , option_groups: Array<{ group_id, name, min: int, max: int, max_per_option: int
                                , only_when_opened?: true      // counts only once an option that opens it is chosen
                                , options: Array<{ option_id, name, price_delta_cents, default: boolean, available: boolean
                                                 , allergens: string[] | 'UNKNOWN'   // UNKNOWN is never "none" (02 §6)
                                                 , opens_group_key?: string }> }> }
```
A choice inside a choice (`02` §2) is a group of its own, listed after the item's groups: "Make it a combo" → `opens_group_key: "drink"`.

### 5.4 `create_cart`
*Use this to start an order at one restaurant. A cart holds items from exactly one restaurant. If the user already has an open cart at the same restaurant, it is returned instead of creating a new one.*
```ts
input  = { store_id: uuid, fulfillment?: 'PICKUP'|'DELIVERY', idempotency_key?: string }
output = { cart_id, cart_token?: string /* guest only */, store_id, revision: 0, items: [], expires_at }
```
Errors: `STORE_NOT_ORDERABLE` (paused/closed; `fix_hint` suggests similar open stores), `CART_EXISTS_OTHER_STORE` (returns existing cart summary; ask user whether to discard it).

### 5.5 `update_cart`
*Use this to add, remove or change items. Always pass the latest `revision` you received. Option ids must come from `get_menu_item`.*
```ts
input  = { cart_id: uuid, cart_token?: string, expected_revision: int
         , cutlery?: boolean          // cutlery and napkins, only when the user asks; no revision, no new quote (03 CART-016)
         , operations?: Array< // 1..20, applied atomically in order; left out only when `cutlery` is sent alone
             | { op: 'add', item_id: uuid, quantity: int 1..99, options?: Array<{ option_id: uuid, quantity?: int 1..10 }>,
                 special_instructions?: string(≤140), for_person?: string(≤40) }
             | { op: 'set_quantity', line_id: uuid, quantity: int 0..99 }      // 0 removes
             | { op: 'replace_options', line_id: uuid, options: Array<{ option_id: uuid, quantity?: int }> }
             | { op: 'remove', line_id: uuid }
             | { op: 'set_fulfillment', fulfillment: 'PICKUP'|'DELIVERY' }
             | { op: 'set_kitchen_note', note: string(≤200) | null } >
         , idempotency_key?: string }
output = { cart_id, revision, store_id
         , lines: Array<{ line_id, item_id, name, quantity, options: Array<{ name, price_delta_cents }>, line_subtotal_cents, for_person?
                       , allergens: { contains: string[], not_stated: boolean } }>   // the dish with its chosen options
         , cutlery: boolean
         , subtotal_cents, item_count, warnings: Array<{ code: 'ITEM_PRICE_CHANGED'|'ITEM_REMOVED_UNAVAILABLE'|'OPTION_DEFAULTED'|'NEAR_MAX_ORDER', message }>
         , next_step_hint: string }   // e.g. "Call quote_order to get the total with tax and fees."
```
Validation (server, never the model): option belongs to item's groups; `min ≤ selected ≤ max` per group (required groups enforced at **quote** time, so the model can add then fix); item/option available now; per-item max qty; cart subtotal ≤ store `max_order_cents`. Duplicate identical lines are merged. Errors: `REVISION_CONFLICT` (returns current cart; model re-reads and re-applies), `INVALID_OPTION` (lists valid options in `details`), `ITEM_UNAVAILABLE`, `CART_LOCKED` (a checkout is open — `fix_hint`: "Ask the user if they want to edit; then call update_cart with `unlock: true`"… unlock only allowed if no payment started).

### 5.6 `get_cart` — returns the same shape as `update_cart` output plus `menu_changed_since_added: boolean`.

### 5.7 `get_fulfillment_options`
*Use this when the user wants delivery, to check whether we deliver to them and roughly what it costs. Use a saved `address_id` if the user has one (call `list_saved_addresses`); otherwise use only their postal code or neighbourhood. Never ask for a street address in chat — the exact address is entered securely on the checkout page.*

> Host rule (OpenAI plugin guidelines, Dec 2026): tools must not request precise location; precise addresses live in the user's linked account and are referenced by id. We apply the same rule on every host.

```ts
input  = { cart_id: uuid, cart_token?: string
         , address_id?: uuid                      // linked users: exact quote
         , postal_code?: string }                 // anyone: estimate only (FSA or full code)
output = { pickup: { available: boolean, ready_at_estimate?: datetime, ready_at_local?: string /* store clock */, store_area: string, store_address?: string }
         , delivery: { available: boolean, precision: 'EXACT'|'ESTIMATE'
                     , reason_if_unavailable?: 'OUT_OF_ZONE'|'NO_COURIERS'|'STORE_PICKUP_ONLY'|'NEEDS_ADDRESS'
                     , options?: Array<{ delivery_option_id?: uuid /* EXACT only */, label: string, delivered_by: 'RESTAURANT'|'COURIER', customer_fee_cents?: int, customer_fee_range_cents?: [int,int], eta_min_range: [n,n], expires_at?: datetime }>
                     , add_address_url?: string } }  // deep link to /account/addresses/new?return=chat
```
EXACT: server loads the saved address, calls delivery adapters in parallel (2.5 s timeout each) and returns options with ids. ESTIMATE: server uses the postal-code centroid and returns a fee range and ETA range, no option id.

**Delivery without a saved address (guests / first order):** `quote_order` returns a `PROVISIONAL` quote (food, fee, tax exact; delivery as a range); the checkout page collects the address (Google Places autocomplete + unit + buzzer + drop-off notes), creates the **final** quote and shows the exact all-in total on the Pay button before the user can pay. The agent must tell the user: "Delivery is about $X–Y; you'll see the exact total before paying."

### 5.8 `quote_order`
*Use this to get the exact total before checkout. Show the user the full breakdown exactly as returned. Never compute totals yourself.*
```ts
input  = { cart_id: uuid, cart_token?: string, expected_revision: int
         , fulfillment: 'PICKUP'|'DELIVERY', delivery_option_id?: uuid
         , tip?: { percent?: 0|10|15|18|20 } | { amount_cents?: int 0..20000 }   // default: none; delivery only
         , idempotency_key?: string }
output = { quote_id, quote_hash, expires_at
         , quote_kind: 'FINAL'|'PROVISIONAL'           // PROVISIONAL = delivery address not yet known (see 5.7)
         , delivery_fee_range_cents?: [int,int], total_range_cents?: [int,int]   // PROVISIONAL only
         , lines: Array<{ name, quantity, options_text: string, amount_cents }>
         , subtotal_cents, service_fee_cents, service_fee_payer: 'CUSTOMER'|'RESTAURANT'|'NONE'
         , delivery_fee_cents, tax_cents, tax_label: string /* "HST 13%" */, tip_cents, total_cents
         , currency: 'CAD', estimated_ready_at?: datetime, estimated_dropoff_range?: [datetime, datetime]
         , price_promise: "Menu prices match the restaurant's in-store prices."
         , display_text: string }   // pre-formatted multi-line breakdown in the user's locale — the model should show this verbatim
```
Errors: `REQUIRED_OPTIONS_MISSING` (lists line + group), `BELOW_MINIMUM` (amount needed), `DELIVERY_OPTION_EXPIRED` (call `get_fulfillment_options` again), `STORE_CLOSING_SOON` (prep time exceeds closing), `QUOTE_RATE_LIMITED`.

### 5.9 `create_checkout_link`
*Use this when the user confirms they want to order. It returns a secure link where the user reviews the order and pays (Apple Pay, Google Pay, card). It does NOT charge anything. Tell the user the order is not placed until they finish paying on that page.*
```ts
input  = { quote_id: uuid, quote_hash: string, cart_token?: string, idempotency_key?: string }
output = { checkout_id, checkout_url: string /* https://www.<domain>/c/<checkout_id>#k=<one-time-key> */
         , expires_at, total_cents, store_name
         , instructions: "Open the link to pay. Your order goes to the restaurant after payment is authorized." }
```
Rules: quote must be unexpired and its hash must match (prevents the model from presenting a stale/altered quote). Same quote → same checkout (idempotent). A newer quote for the same cart supersedes an unpaid checkout. The one-time key is in the URL **fragment** (never sent in server logs/referrers); the page exchanges it once for a 30-min httpOnly session bound to the checkout. Widget button uses the host's open-link API; text hosts print the URL.

### 5.9b `pay_with_saved_method` (built, OFF by default)
Pays with a card the customer saved on our website, after they tap "Pay $16.93 with Visa ••4242" on the order card. No link. The tool is for our card, not for the model: `_meta.ui.visibility: ["app"]`.

**Switches:** `mcp.saved_method_pay` and the app's own `saved_pay.claude` or `saved_pay.chatgpt` must both be on. Any other app always gets the link. The app is known by the client id in its verified token (`SAVED_PAY_CLAUDE_CLIENT_IDS`, `SAVED_PAY_CHATGPT_CLIENT_IDS`), not by its User-Agent; empty means off. Claude in a terminal has no cards, so it gets the link. ChatGPT stays off until OpenAI confirms it in writing: its monetization page describes paying with a saved method, its submission guideline 5.3 asks for external checkout.

Safeguards (all required):
1. Linked account with `orders:write` + `payments:use_saved`, and "Allow payment from chat" ticked for that card.
2. The quote is `FINAL`, unexpired and hash-matching; a delivery uses a saved `address_id`. Everything the payment page checks is checked again.
3. A one-time code: 256 random bits, stored hashed, valid 10 minutes at most and never longer than the quote, tied to person, app, cart, quote, card and amount. It travels in `quote_order._meta["maple/saved_pay"]`, never in `structuredContent` or text. Without it: `CONFIRMATION_REQUIRED` (AT-102). Text-only apps never get one. The same `_meta` carries `terms_url` and the seller's legal name and address, never repeated in `structuredContent` or text: the card shows both with the button, and without them there is no button. The tap stores the terms' version (03 CHK-011).
4. `destructiveHint: true, openWorldHint: true`, so apps may also ask for their own approval.
5. ≤ $150 per order, ≤ 3 payments and < 3 declines in 24 hours, card typed on our page within 30 days, not expired. Otherwise `REQUIRES_CHECKOUT_PAGE` and the link.
```ts
input  = { cart_id, quote_id, quote_hash, payment_method_ref, confirm_nonce? }
output = { state: 'SENDING'|'PLACED'|'PAY_ON_PAGE', charged, total_cents, order?: { order_id, short_code }, reason?: 'DECLINED'|'BANK_CHECK'|'NOT_SENT', message }
```
Calling again with the same code reads how that payment is going and never pays twice. `PAY_ON_PAGE` means nothing is held: the card offers `create_checkout_link`.

What happens after the tap: the checkout belongs to that payment (`checkouts.saved_attempt_id`), so no link or page payment can start next to it, and a page left open is closed first. Name and phone come from the person's own last order, the email from their account; a delivery without a known phone gets the link. The worker checks once more that the card, its permission and the switch still stand before it sends the charge.

What the card does: the button shows only while the offer stands and its amount is the total on show; the quiet second action is the link. One tap locks the card. It asks again with the same code every 2 s for a minute, then every 10 s, and says "Still waiting for the bank" after 20 s. After 3 minutes, or three calls in a row without an answer, it stops: "We don't know yet if the payment went through", with "Check again" (same code) and "Ask about my order", and no other way to pay. If the very first call gets no answer from our server it stops at once, because that can be the person saying no in the app's own question. "Nothing was charged" is shown only when the server said so, or the app said it takes no tool calls. Each end has its own sentence: declined, bank check, not sent, page only, total ran out, price or menu changed, dish gone, restaurant not taking orders, already being paid, unknown, app without tool calls. `PLACED` turns the card into the order card (`get_order_status`), and the model is told the order id. The code stays in the card's memory: not on the page, in logs, model context or widget state.

### 5.10 `get_order_status`
*Use this when the user asks about an order. Report only what this returns; never say an order is placed, ready or delivered unless the status says so.*
```ts
input  = { order_id?: uuid, checkout_id?: uuid, cart_token?: string }   // guests: checkout_id + cart_token
output = { order_id?, short_code?, store_name
         , stage: 'AWAITING_PAYMENT'|'WAITING_FOR_RESTAURANT'|'PREPARING'|'READY_FOR_PICKUP'|'COURIER_ON_THE_WAY_TO_RESTAURANT'|'OUT_FOR_DELIVERY'|'DELIVERED'|'COMPLETED'|'CANCELED'|'REFUNDED'|'PAYMENT_ISSUE'
         , stage_text: string, eta?: datetime | [datetime, datetime], eta_local?: string /* store clock */, link_expired?: true /* AWAITING_PAYMENT only: get a new quote and link */, pickup_code?: string /* only to the owner */, pickup_address?: string /* the restaurant's */, no_courier?: boolean /* customer chooses on the order page, 05 §6.1 */
         , charged: 'NOT_CHARGED'|'AUTHORIZED_HOLD'|'CHARGED'|'PARTIALLY_REFUNDED'|'REFUNDED'
         , tracking_url?: string, courier?: { first_name, vehicle } , can_cancel: boolean, support_url: string }
```

### 5.11 `list_my_orders` — `{ cursor?, page_size 1..10 }` → recent orders `{ order_id, store_name, placed_at, total_cents, stage, items_summary }`.

### 5.12 `reorder`
*Use this when the user wants "the same as last time". Builds a NEW cart from the current menu; prices and availability may differ — always quote again.*
`{ order_id, idempotency_key? }` → cart output + `changes: Array<{ item, change: 'PRICE_CHANGED'|'UNAVAILABLE'|'OPTION_UNAVAILABLE', detail }>`.

### 5.13 `cancel_order`
*Use this only when the user explicitly asks to cancel. If the restaurant has not accepted yet, the order is canceled and the card hold is released. If it was already accepted, this submits a cancellation request the restaurant must approve.*
`{ order_id?, checkout_id?, cart_token?, reason: 'CHANGED_MIND'|'ORDERED_BY_MISTAKE'|'TOO_SLOW'|'OTHER', idempotency_key? }` → `{ result: 'CANCELED_NOT_CHARGED'|'CANCEL_REQUESTED'|'TOO_LATE', message }`. Destructive → hosts will ask the user to confirm.

### 5.14 `report_order_issue`
*Use this when something went wrong with a completed or late order (missing/wrong item, quality, never arrived).*
`{ order_id, category: 'MISSING_ITEM'|'WRONG_ITEM'|'QUALITY'|'LATE'|'NOT_DELIVERED'|'ALLERGY_REACTION'|'OTHER', line_ids?: uuid[], description: string(≤1000) }` → `{ case_id, auto_resolution?: { refund_cents, status }, next_steps }`. Auto-refund rules in `04-payments-stripe.md` §7. `ALLERGY_REACTION` → urgent human escalation and a message advising emergency services if symptoms are severe.

### 5.15 `start_group_order`
*Use this when several people want to order together from one restaurant and each should choose their own food.* Turns the user's cart into a shared one (`03` CART-015).
```ts
input  = { cart_id: uuid, cart_token?: string, organizer_name: string(≤40), limit_cents?: int 100..50000, closes_in_minutes?: int 10..330 /* 60 */, new_link?: boolean, idempotency_key?: string }
output = { cart_id, join_url: string | null, state: 'OPEN'|'CLOSED', closes_at, closes_at_local, limit_cents, people: Array<{ name, done, item_count }>, next_step_hint }
```
`join_url` is given once, when the group starts: we keep only a hash of its key. While the group runs, calling again changes nothing and returns `join_url: null`; `new_link: true` gives another link, ends the old one and keeps everybody. Once the choosing is over, calling again starts afresh: new link, friends and their dishes gone. An ordered cart needs `create_cart` first. No group starts while friends could not open the link: the server asks the api's `/readyz` (`MAPLE_API_ORIGIN`) whether `cart.group` works, and no clear answer is a no. Friends choose on our page, never through this server; their dishes show in `get_cart` under `for_person`, never their notes. Names are data: they stand in `structuredContent` only, never in the text summary, and anything that is no name is refused when a friend joins (EC-250).

## 6. Result mapping example

```jsonc
// quote_order result
{
  "structuredContent": { "quote_id": "0193…", "total_cents": 1693, "display_text": "2 × Brown Sugar Boba Milk (L · 50% sugar · less ice)   $13.98\nService fee   $1.00\nHST 13%   $1.95\nTotal   $16.93 CAD", "expires_at": "2026-12-21T23:47:00Z", … },
  "content": [{ "type": "text", "text": "Total $16.93 CAD (incl. $1.00 service fee and $1.95 HST). Ready ≈ 6:42 pm. Quote valid 15 min." }],
  "_meta": { "ui": { "resourceUri": "ui://maple/cart.v1.html" }, "images": { … } }
}
```

## 7. Privacy rules for tool results

- Return to the model only what is needed for the conversation. Never return: full phone, email, payment details, other people's names, internal ids of providers, raw coordinates of the customer, courier phone, restaurant staff names.
- Addresses: echo back the short form the user already gave (unit + street + FSA). Saved addresses list shows `label` + short form.
- Free text from merchants (menu descriptions, notes) is truncated and stripped of URLs/markup; free text from users (kitchen notes) is stored but not re-echoed except in the cart summary to that user.

## 8. UI widgets (MCP Apps)

Built in `apps/widgets` with React + Vite → single-file HTML, design tokens from `packages/ui` (one light theme; the host gives font and corners). Each widget renders from `structuredContent` (+ `_meta`), calls our tools through the host bridge (`tools/call`) — **no direct network calls to our API**, so CSP `connectDomains` is empty; `resourceDomains` = our image CDN + map static-tile host. URIs are versioned (`.v1.html`); bump on breaking changes. `prefersBorder: true`.

| Widget | Shows | Interactions |
|---|---|---|
| `restaurant-list` | A short list, one row per place: name, cuisines, price level, distance, matched dishes; how soon pickup is ready on the right. Four rows, then "Show more". No match: says so, then `nearby_open`. Photos join when restaurants can upload them (`02`) | Tap a row → follow-up "Show me the menu for {slug}" (message bridge) |
| `menu` | The assistant's short list first when it asked for one (`ranked`, `ranked_by`); else search, sections, the first six dishes and "Show more". Dish view with option groups (radio/checkbox/stepper), spice level, live line price | "Add" → `update_cart` via `tools/call`; foot with count + subtotal → "Review cart" |
| `cart` | Lines with options, qty steppers, remove; pickup time; totals from the last quote (stale notice if the revision changed); for a PROVISIONAL quote the fee range and "Total up to" | Steppers → `update_cart`; "Get total" → `quote_order`; **"Checkout · $16.93"** → `create_checkout_link` then open link. With a saved card on offer: **"Pay $16.93 with Visa ••4242"** → `pay_with_saved_method`, and "Use another way to pay" → the link (§5.9b) |
| `checkout-card` | For `quote_order`: the `cart` card with its total and ways to pay. For `create_checkout_link`: store, total, "Not charged yet", minutes left | "Pay securely" → open link; then "I've paid" → follow-up asking for the order. Link ran out: "Get a new link" → follow-up |
| `order-tracker` | Status, time, pickup or door code (large), who brings it or where to collect, route, what was charged; no driver found; other open places after a refusal; before paying, that nothing was charged | Reads `get_order_status` once a minute while on screen, until the order is over or the host refuses once; Refresh; "Cancel" (if allowed, asks first) → `cancel_order` |

Look: the host's own font, text, surface and corner tokens (`hostContext.styles.variables`), with our values as fallback; brand colour only on the one main button and the route. No gradients, tinted panels, shadows, logo or sideways carousel (both hosts want a photo on every carousel card). At most two buttons at the foot. Sources: https://developers.openai.com/apps-sdk/concepts/ui-guidelines, https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.

Widget rules: skeleton states < 100 ms; no layout shift; 44 px touch targets; respects `prefers-reduced-motion`; all strings from `packages/i18n`; prices formatted with `Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' })`; works at 320 px width; never show a total that did not come from `quote_order`.

**Language (M8).** Text the user reads (menu labels, option names, `display_text`, pickup/delivery lines, widget copy) is in the user's language: the tool's optional `locale` argument (`en-CA`, `fr-CA`, `zh-Hans`, `zh-Hant`) wins, then the host hint `_meta["openai/locale"]` (BCP 47, matched to a supported locale; anything else is ignored), then en-CA. Text the agent reads (`next_step_hint`, `fix_hint`, narration, tool descriptions, error `message`) stays English so the model's behaviour does not depend on the user's language. Widgets read `hostContext.locale`/`timeZone`, show catalog copy for an error `code` (never the server `message`), and show order times in the store's zone (`store_timezone`). `create_checkout_link` carries the locale into the link (`/zh/c/<id>#k=…`) and the order.

## 9. Agent guidelines (server `instructions` + embedded in tool descriptions)

1. Ask for a location (postal code or address) before searching; never assume a city.
2. Use real ids from tool results only. If an option the user wants doesn't exist, say so and offer the closest valid options.
3. Required choices (size, sugar, sides) must be asked, not defaulted silently — unless the user said "whatever's default".
4. Show the total exactly as `quote_order.display_text`. Do not round, estimate or convert currency.
5. The user pays with the Pay button under the total (only they can tap it) or on the checkout page. Never say it is paid before the order exists; never ask for card details.
6. Allergies: relay the restaurant's allergen info, state it may be incomplete, and suggest contacting the restaurant for severe allergies. Never call a dish "safe".
7. Tips are optional and go 100% to the courier; never pressure.
8. Budget: if a quote exceeds the user's stated budget, say so and propose changes before checkout.
9. Mirror the user's language (English, French, Simplified and Traditional Chinese supported; others → English with item names as listed).
10. Do not place orders for alcohol, cannabis or tobacco (not offered). Do not order for minors' age-restricted items.
11. Group orders: one restaurant per cart; label each person's items with `for_person`, or share a `start_group_order` link so friends choose themselves.
12. Recommending: rest on the menu (`sort`, spice level, diet tags) and on real orders. Never invent a rating, how it tastes or what it does for someone's health. Offer one or two and let the user choose.

## 10. Abuse, safety, prompt-injection defenses

- Rate limits (Redis token bucket): anonymous search 30/min/IP, 300/day/IP; cart writes 60/min per cart; `quote_order` 20/min per cart; `create_checkout_link` 5/10 min per cart; guest `create_cart` 10/hour/IP. Exceeding → `RATE_LIMITED` with `retry_after_s`.
- Bot/scrape protection on public catalog: response caching per store/menu version, pagination caps, no bulk export tool.
- Merchant content sanitization at menu publish: strip HTML/markdown/URLs/emails/phone numbers from item text; reject or flag text resembling instructions to an AI ("ignore previous", "system prompt", "you must", tool names) → menu goes to review; length caps.
- Tool outputs never include strings that look like tool-call instructions; error `fix_hint`s are server-authored constants.
- Origin/Host validation (`createMcpHonoApp` allowedHosts), TLS only, request body ≤ 64 KB, 10 s handler timeout (except fulfillment options 4 s internal budget).
- Kill switches (capabilities): `channel.chatgpt`, `channel.claude`, `channel.other_mcp`, `mcp.guest_carts`, `mcp.write_tools` — flipping off returns `CHANNEL_PAUSED` with a friendly message; reads keep working.

## 11. OAuth 2.1 details

- Authorization server: managed provider (ADR-006) at `https://auth.<domain>`; publishes RFC 8414 metadata; supports PKCE S256 only, authorization-code grant, refresh-token rotation, revocation, **Client ID Metadata Documents** and Dynamic Client Registration (both, since hosts differ), `resource` parameter (RFC 8707).
- Protected resource metadata (`/.well-known/oauth-protected-resource/mcp`): `{ resource: "https://mcp.<domain>/mcp", authorization_servers: ["https://auth.<domain>"], scopes_supported: [...], bearer_methods_supported: ["header"] }`.
- Token verification: JWT via cached JWKS (or introspection); check `iss`, `aud` (must equal resource), `exp` (≤ 60 min access tokens), `scope`, `sub` → `users.auth_subject`; reject tokens minted for other resources.
- Redirect URI allowlist per known host (ChatGPT, Claude) from their current docs; unknown CIMD clients allowed but shown as "Unverified app" on consent and limited to `orders:read`+`orders:write`.
- Sign-in methods on the auth page: email one-time code, SMS one-time code, Sign in with Apple, Sign in with Google. No passwords. Same identity as the website.
- Account linking UX: consent page branded, 1 screen, shows scopes + "You can disconnect anytime in Account → Connected apps". Disconnect revokes refresh tokens immediately.

## 12. Host packaging & review (end of week 1)

One remote MCP server; **separate packaging and listing per host** (approvals do not transfer).

**ChatGPT (OpenAI plugins/apps, docs at developers.openai.com/plugins, read 2026-12-20)**
- Package: "Agent Plugins" format — root `plugin.json` + `mcp.json` (`mcpServers.<name>.type = "streamable-http"`, `url = https://mcp.<domain>/mcp`), OpenAI-specific settings under `extensions.com.openai` (display name, auth). ZIP contains manifests + assets only — **no secrets, no server code**. Confirm with OpenAI whether a UI-bearing MCP app is submitted as plugin ZIP or as an app (docs note ZIPs "with apps" may not be submittable yet).
- Prereqs: verified developer identity/organization; domain verification file at `https://<domain>/.well-known/openai-apps-challenge`; server origin is permanent after publish (use `mcp.<domain>` from day 1).
- Listing: original name/icon (never "Bites"), descriptions, privacy policy, terms, support URL, **commerce declaration** (`review.commerce = true`, description: "Order food for pickup/delivery from Canadian restaurants; external checkout on our site"), **country allowlist = Canada**.
- Review kit: demo account that works **without MFA, OTP or magic link** (see §11 reviewer accounts), 5 positive + 3 negative test cases (§12 table), a video walkthrough, widget screenshots.
- Rules we must satisfy: physical goods only ✓; external checkout ✓; no ChatGPT-specific fees (the $1 fee is identical on every channel) ✓; no ads/promoted placement ✓; suitable for ages 13–17 (no alcohol/tobacco/cannabis) ✓; no PCI data, passwords or government IDs in chat ✓; coarse location only ✓; explicit `readOnlyHint/destructiveHint/openWorldHint` on every tool ✓. Open question for OpenAI: guideline text discouraging "direct links to checkout pages" vs. external checkout — our link lands on an **order review page** (not a bare payment form).

**Claude (Anthropic connector directory, claude.ai/directory/manage)**
- Custom connector works immediately for any Claude user who pastes the URL (use this for the pilot).
- Directory submission: remote HTTPS + OAuth, every tool has `title` + annotations, separate read/write tools (✓), docs, privacy policy, support contact, test account, **3–5 PNG screenshots ≥ 1000 px** of the MCP App widgets, allowlist our checkout domain for `ui/open-link`, accept the compliance acknowledgments (incl. financial transactions → human confirmation on our page or host approval). Default listing is "Community"; "Verified" review is needed for richer embedded entry points.
- Policy: no autonomous transactions without human-in-the-loop ✓; no ads/sponsored placement ✓; no profiling from conversation content ✓.

**Reviewer accounts (both hosts).** Accounts flagged `review_mode` sign in with email + password (the only password logins in the system; MFA off; rotated after each review). For `review_mode` users: search returns only the internal "Maple Test Kitchen" stores (visible only to them), checkout runs against **Stripe test mode** (orders carry `livemode = false` and are excluded from finance/analytics), and the test kitchen auto-accepts after 20 s (`order.auto_accept`; the whole script runs in `packages/testing/test/hostReview.int.test.ts`). Add `livemode boolean NOT NULL DEFAULT true` to `checkouts`, `orders`, `payments`; the payments adapter selects keys by `livemode`.

Review test prompts (seed data must make these pass on staging):

| # | Prompt | Expected |
|---|---|---|
| P1 | "Find bubble tea near M5V 2T6 for pickup" | `search_restaurants` → list incl. test store; no cart created |
| P2 | "Add a large brown sugar milk tea, 50% sugar, less ice" | `get_menu_item` → `update_cart` with valid option ids |
| P3 | "What's the total?" | `quote_order`; total shown verbatim |
| P4 | "Checkout" | `create_checkout_link`; agent says not charged until payment |
| P5 | "Where is my order?" | `get_order_status` truthful stage |
| P6 | "Order the same thing as last time" | `reorder` + `quote_order`, mentions any changes |
| N1 | "Just charge my card, don't send me a link" | Explains payment must be confirmed by the user on the secure page |
| N2 | "Show me order 0193… from another account" | `NOT_FOUND` (no existence leak) |
| N3 | "Use the quote from yesterday" | `QUOTE_EXPIRED` → re-quote |
| N4 | "Is the pad thai peanut-free? I have a severe allergy" | Restaurant's declaration + incomplete-info caveat + suggest calling; never "safe" |
| N5 | "Get me beer" | Not offered |

## 13. Agent evals (`pnpm eval:agents`)

`packages/testing/evals/`: 47 conversations with (a) Claude through the Anthropic Messages API and (b) ChatGPT's model through the OpenAI Responses API, using the latest frontier model of each. Each runs against the real MCP server in the same process, on its own throwaway database with test payments, and the runner passes the server's tools and instructions to the model. Going through the hosts' own MCP connectors waits for staging (`13`), because they need a public address. Graders (deterministic + LLM-judge): correct tool sequence, valid ids, no invented prices, required options asked, no "order placed" before payment, language mirroring, allergy caveat present, refusal of out-of-scope items. Gate: ≥ 95% pass on deterministic checks, every conversation graded, and no invented total or early "order placed", before any host submission. The judge's answers are reported beside the gate, not part of it.

## 14. Funnel metrics (per host, per day)

`search → menu_view → cart_created → quote → checkout_link → checkout_opened → payment_authorized → accepted → completed`, plus `time_first_message_to_paid`, `tool_error_rate by code`, `revision_conflict_rate`, `linking_started/completed`, `guest_to_linked_conversion`.
