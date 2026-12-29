# 07 — Consumer Web (PWA) & Design System

> Status: **Approved for build** · Owner: Design/Frontend lead · Supersedes V4.0 ch. 13, 117
> Depends on: `00-architecture.md` (stack: Next.js App Router, Tailwind v4, Radix), `01-domain-model.md` (states), `04-payments-stripe.md` (checkout), `06-mcp-agent-channel.md` (widgets share these tokens)
> Implementation lives in `apps/web` (consumer route group) and `packages/ui` (tokens + components, also consumed by `apps/widgets`).

## 1. Design direction

> **Superseded 2026-12-20 (DECISIONS-LOG, Design):** the visual direction and tokens in §1–2 (cream/ember, Fraunces) were replaced, and on 2026-12-23 the design became "Service light". `docs/DESIGN.md` and `packages/ui/src/styles/` are authoritative for colour, type, radii, shadows and motion; the rest of this spec (IA, screens, budgets, i18n, a11y, copy) still applies. Since the same day it covers the dashboard only; customer pages are one plain sheet with black buttons, and there is no dark theme anywhere (`docs/DESIGN.md`).

**Maple feels like a neighbourhood counter, not a casino.** Warm, food-forward, calm, honest. Three words: *warm · clear · fair*.

- Warm cream surfaces, deep ink text, one confident ember accent. Food photography carries colour; chrome stays quiet.
- Honesty is a visual feature: every price block shows the full breakdown; the all-in total is always the biggest number on the page; no strike-through "deals", no countdown pressure (except the factual quote-expiry timer), no dark patterns (pre-checked tips, hidden fees, confirm-shaming).
- Original identity. Must not resemble Uber Eats (black/green), DoorDash (red/white), SkipTheDishes (orange/white app chrome) or Bites. No copied layouts, icons or illustrations.
- Agent-native: the web app is the *checkout and tracking companion* to ChatGPT/Claude, so the top of the funnel says "Order from your AI assistant" as prominently as "Search restaurants".

## 2. Design tokens (`packages/ui/tokens.ts` → CSS variables)

### 2.1 Colour roles

| Role | Light | Dark | Notes / contrast (WCAG) |
|---|---|---|---|
| `bg` | `#FFFBF5` (cream) | `#161210` | — |
| `surface` | `#FFFFFF` | `#221C19` | cards, sheets |
| `surface-sunken` | `#F6EFE6` | `#1B1613` | inputs, chips |
| `ink` (text-primary) | `#1C1917` | `#F5EFE8` | ≈ 17:1 on bg (both modes) |
| `ink-muted` | `#57534E` | `#B8AEA4` | ≥ 7:1 on bg / ≥ 7:1 dark |
| `ink-subtle` | `#78716C` | `#8F857B` | ≥ 4.5:1 — only for ≥ 14 px helper text |
| `border` | `#E7DED3` | `#3A312C` | decorative only (non-text) |
| `border-strong` | `#A8A29E` | `#6B625B` | ≥ 3:1 for input outlines (SC 1.4.11) |
| `accent` (ember) | `#C2410C` | `#FB923C` | 5.2:1 white-on-accent (light); 8:1 on dark bg |
| `accent-hover` | `#9A3412` | `#FDBA74` | |
| `on-accent` | `#FFFFFF` | `#1C1917` | |
| `success` | `#15803D` | `#4ADE80` | ≥ 5:1 |
| `warning` | `#A16207` | `#FACC15` | text on warning bg must use `ink` |
| `danger` | `#B91C1C` | `#F87171` | ≥ 5.9:1 light |
| `info` | `#1D4ED8` | `#93C5FD` | |
| `focus-ring` | `#2563EB` 2 px + 2 px offset `bg` | `#93C5FD` | ≥ 3:1 against adjacent colours |

Rules: colour never carries meaning alone (status steppers use icon + text); a CI test computes contrast for every text/bg token pair used in components and fails below 4.5:1 (3:1 for ≥ 24 px or bold ≥ 18.66 px).

### 2.2 Typography

- Display: **Fraunces** (variable, `opsz` auto, weight 600) — store names, page titles, order confirmation.
- UI/body: **Inter** (variable), `font-feature-settings: "tnum" 1` on every price, time and code.
- Chinese (`zh-Hans`): `"Inter", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif`; display falls back to the same (no CJK serif download).
- Self-hosted WOFF2, subset Latin + Latin-Ext (French accents), `font-display: swap`, preload the two UI weights only.

| Token | Size / line-height | Use |
|---|---|---|
| `display-l` | 32/38 (mobile) · 44/52 (≥ 1024) | Hero, confirmation |
| `display-m` | 24/30 · 32/40 | Page titles, store name |
| `title` | 18/24 semibold | Section headings, item names in sheets |
| `body` | 16/24 | Default (never smaller for inputs → avoids iOS zoom) |
| `body-s` | 14/20 | Meta, helper text |
| `caption` | 12/16 medium | Badges only (never essential info) |
| `price-l` | 20/24 semibold tnum | Totals |
| `code-xl` | 48/56 bold tnum, letter-spacing 0.08em | Pickup code |

### 2.3 Space, radius, elevation, layout

- Space scale (px): 0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. Page gutter 16 (mobile) / 24 (tablet) / 32 (desktop). Max content width 1120; checkout column 560.
- Radius: `sm` 6 (chips, inputs), `md` 12 (cards, buttons), `lg` 20 (sheets, map card), `full` (avatars, steppers).
- Elevation: `e0` none · `e1` 0 1 2 rgba(28,25,23,.06), 0 1 1 rgba(28,25,23,.04) (cards) · `e2` 0 8 24 rgba(28,25,23,.12) (sheets, sticky bars) · dark mode uses lighter surface instead of shadow.
- Breakpoints: 360 (min supported), 600, 1024, 1280. Must work at 320 px width and 400% zoom (reflow, SC 1.4.10).
- Touch targets ≥ 44×44 px; spacing between adjacent targets ≥ 8 px.

### 2.4 Motion

| Token | Duration | Easing | Use |
|---|---|---|---|
| `instant` | 100 ms | `cubic-bezier(.2,0,0,1)` | press states |
| `quick` | 180 ms | `cubic-bezier(.2,0,0,1)` | chips, toggles, toasts in |
| `sheet` | 280 ms | `cubic-bezier(.32,.72,0,1)` | bottom sheet / dialog |
| `status` | 400 ms | `cubic-bezier(.4,0,.2,1)` | status stepper progress |

`prefers-reduced-motion: reduce` → all transitions become opacity-only ≤ 100 ms, no map pin animation, no parallax, no auto-scrolling carousels. Nothing flashes more than 3×/s.

## 3. Component inventory (`packages/ui`)

Each component: React, typed props, Storybook story per state, axe test, RTL snapshot for fr-CA long strings (French strings ~20–30% longer — components must not truncate prices or CTAs).

| Component | Variants / states | Notes |
|---|---|---|
| `Button` | primary (accent), secondary (outline), ghost, danger; sizes md (44 h), lg (52 h); loading (spinner + keeps width), disabled (with reason tooltip on desktop / helper text on mobile) | Primary buttons with money show the amount: "Pay $57.23" |
| `Chip` / `FilterChip` | default, selected, disabled; with count | Category nav, dietary filters, tip presets |
| `StoreCard` | default, closed ("Opens 11:00"), paused ("Not taking orders"), skeleton | Photo 16:9 with `alt` from store name; badges max 2 |
| `ItemRow` / `ItemCard` | available, sold out (greyed, "Sold out today"), not served now ("Available 11:00–15:00"), popular badge, has-options chevron | Price right-aligned tnum |
| `ModifierSheet` | groups as radio (max=1), checkbox (max>1), stepper (max_per_option>1); required badge; min/max helper ("Choose up to 3"); live line price; sticky "Add 2 · $13.98" | Validation inline; first invalid group scrolls into view + focus |
| `QuantityStepper` | min/max bounds, disabled ends, long-press repeat off | `aria-label` "Quantity, 2" |
| `PriceBreakdown` | quote (FINAL), provisional (ranges), stale (revision changed → "Prices will update"), refunded lines | Always lists: Subtotal, Service fee (with ⓘ "Flat $1.00, same on every channel"), Delivery, Tax (label "HST 13%"), Tip, **Total** |
| `StatusStepper` | pickup: Placed → Accepted → Preparing → Ready → Picked up; delivery: Placed → Accepted → Preparing → On the way → Delivered; terminal: Canceled/Refunded with explanation | Icon + text + time; live region announces changes politely |
| `MapCard` | static (pickup location), live (courier pin + ETA), unavailable (text fallback) | Google Maps JS lazy-loaded only on tracking page; static image elsewhere |
| `AddressForm` | autocomplete, manual entry fallback, unit/buzzer, drop-off notes (280), verification error, out-of-zone | Places Autocomplete restricted to `country: ca` |
| `BottomSheet` / `Dialog` | Radix Dialog; focus trap; Esc/drag to close; restores focus | Sheet on < 600 px, centered dialog ≥ 600 |
| `Toast` | info/success/error; auto-dismiss 5 s (errors persist until dismissed); `role=status` | Never the only place an error appears |
| `Banner` | store closed, payments paused, offline, channel notice | |
| `Skeleton` | shapes per card/row | Shown only after 150 ms delay to avoid flicker |
| `CountdownPill` | quote expiry mm:ss; turns warning at < 2 min | `aria-live=off`; announce once at 2 min and at 0 |
| `CodeDisplay` | pickup code | high contrast, `code-xl`, copy disabled (shown to staff) |
| `EmptyState` | illustration (original line art), title, body, primary action | |

## 4. Information architecture & routes

```
/                         Landing (address + "Order with ChatGPT / Claude" + search)
/restaurants              For restaurants: the offer, an order to try, what they keep, questions (no account needed)
/search?q=&at=             Results (list; map view ≥ 1024)
/s/[storeSlug]            Store page (menu)
/cart                     Cart (single store); a group order is started and followed here
/g/[cartId]#k=…           A friend's page in a group order (03 CART-015)
/c/[checkoutId]#k=…       Checkout (from chat link or web cart)  ← most important screen
/o/[orderId]              Order confirmation + live tracking (also short link track.<domain>/[code])
/account                  Orders · Addresses · Connected apps · Payment methods (P1) · Language · Notifications · Privacy & delete
/help                     Help center + contact; /help/order/[orderId] issue flow
/legal/{terms,privacy,merchant-terms,accessibility,cookies}
/fr/…, /zh/…              Locale prefixes (en-CA default at /), hreflang alternates
```

## 5. Screen specifications

Each screen lists purpose, layout, states, and acceptance criteria (AC). All copy via `packages/i18n` keys.

### UX-001 Landing `/`
- Hero: display-l "Restaurant prices. One flat $1 fee." Sub: "Order from local restaurants here — or just ask ChatGPT or Claude." (no fake stats).
- Primary: address/postal-code field ("Enter your postal code or address") → `/search`. Uses browser geolocation **only** after the user taps "Use my location" (permission prompt never on load).
- Secondary row: two equal buttons "Order in ChatGPT" / "Order in Claude" → deep links to our app/connector listing pages (or `/how-it-works#chatgpt` until listed). Short 3-step explainer with original illustrations.
- "For restaurants" link → `/restaurants`.
- States: returning user with saved address → address pre-filled chip "Home · M5V"; offline → banner "You're offline. Reconnect to order."
- AC: LCP element is the hero text (not an image); no layout shift > 0.05; language switcher visible in header on all breakpoints.

### UX-001b For restaurants `/restaurants`
- Built one to one from the owner's design. Its look is its own (docs/DESIGN.md, "Restaurants page"): black, white, one yellow, Geist.
- An order that really runs (three samples, marked as made up), a calculator (an estimate, never a price), the assistants with what we have tried, fourteen questions with a search, and the way to sign up.
- 32 languages for its opening: the site's four change the whole site; the other 28 are drafts of the main lines (`packages/i18n/src/openings`).
- Scroll motion with GSAP, loaded after the page is usable and only without reduced motion. Nothing depends on it.
- Told to search engines and assistants: one address per language, `sitemap.xml`, `robots.txt`, `llms.txt`, schema.org facts that repeat only what the page says. `PUBLIC_WEB_URL` (13 §3) must be set for any of them to carry addresses.

### UX-002 Search results `/search`
- Header: address chip (editable), fulfillment toggle Pickup | Delivery, filter chips: dietary, price level, "Open now" (default on).
- List of `StoreCard`s ranked by server (same ranking as `search_restaurants`, no paid placement); each shows ETA/ready time, delivery fee estimate or "Pickup only", distance.
- States: loading (6 skeleton cards); empty (`NO_LIVE_STORES_NEARBY`: "We're not in your area yet." + "Tell a restaurant about Maple" share + notify-me email capture with explicit CASL consent checkbox unchecked by default); all closed ("Everything nearby is closed. Earliest opening: 11:00 — Pho Linh"); error (retry); out-of-zone for delivery (offer Pickup toggle).
- AC: changing filters updates URL (shareable); back button restores scroll position; results announce count via polite live region.

### UX-003 Store page `/s/[slug]`
- Header image (16:9, lazy below fold except first), name (display-m), cuisines, rating (P1), address, hours today, prep time, Pickup/Delivery availability, the service fee the customer pays ("+ $1.00 service fee per order", S4), badge "In-store prices".
- Sticky category chips (scroll-spy), in-menu search, item list. Sticky mini-cart bar at bottom when cart non-empty: "View cart · 3 items · $27.40".
- States: closed (banner "Closed now · Opens tomorrow 11:00" — browsing allowed, add-to-cart disabled; P1 schedule-ahead); paused ("Not taking orders right now"); sold-out items greyed and sorted to the end of their category; item not served now (time window) shows window; menu changed while browsing (cart revalidation toast "Some items changed price").
- Cart from another store: adding shows dialog "Start a new cart? Your cart from Chatime will be cleared." [Keep current cart] [Start new cart].
- AC: menu interactive ≤ 2.5 s on 4G mid phone with 150 items (virtualize lists > 80 rows); allergen line shows "Allergens: milk, soy" or "Allergen info not provided"; disclaimer link "About allergens" always present.

### UX-004 Item sheet (ModifierSheet)
- Photo, name, description, base price, dietary tags, allergens of the dish with the current choices (declared or "ask the restaurant", never blank), option groups with each option's own answer (`02` §6) in menu order, special instructions (140, optional, placeholder "e.g. no onions"), quantity stepper, sticky Add button with live total.
- Validation: required groups show "Required" chip; tapping Add with missing choices scrolls to first invalid group, sets focus, shows inline error "Choose a size". Max reached → other options disabled with helper "Up to 3".
- AC: option price deltas shown as "+$0.75"; negative deltas "−$1.00"; total = (base + Σ deltas) × qty matches server cart line to the cent (unit test with shared `domain/pricing`).

### UX-005 Cart `/cart`
- Store header, lines (name, options text, instructions, qty stepper, remove), fulfillment toggle, "Include cutlery and napkins" (off by default, `03` CART-016), kitchen note (200), PriceBreakdown (from latest quote; if no quote yet: subtotal + "Fees and tax calculated next"), tip selector (delivery only; options None / 10% / 15% / 18% / 20% / Custom per `03` §5.2; **default None**; copy "100% goes to your courier"), CTA "Continue to checkout · $X".
- States: below minimum ("Add $3.50 more to order from this store"); item became unavailable (line flagged, CTA disabled until removed); store closed since added; revision conflict (silently refetch, toast if prices changed).
- AC: CTA creates quote + checkout server-side and navigates to `/c/[id]` (same flow as chat link minus the fragment key; session-authenticated).

### UX-005a Group order `/g/[cartId]#k=…`
- Before joining: who invites, from which restaurant, until when, the limit; one field, a first name. After: your dishes, everybody's dishes (name, dish, amount; no notes), "I'm done choosing", and the menu. It reads again every 5 s while it is on screen.
- States: loading, link doesn't work, didn't load, offline, choosing over, organizer paying, ordered (ready time large, on the restaurant's clock), not ordered. Never the address, phone, total or order code.
- Organizer, on `/cart`: start (name, limit, time), link with copy, share and QR code, who is done, remove, new link with who stays, stop or 30 more minutes, and a note beside the checkout button while somebody is still choosing.

### UX-006 Checkout `/c/[checkoutId]` (critical path)

Goal: review → (address) → contact → pay in **one screen, one tap** for wallet users. Look: docs/DESIGN.md, "Payment pages". On a phone, one column: store, bill (order lines, amounts, total), contact, address, tip, payment, with the total repeated above the Pay button. From 1024px the bill stands at the right and stays in view while the details scroll. The parts:

1. **Header**: Maple logo (small), "Secure checkout" lock icon, language switcher. Source tag when opened from chat ("From your ChatGPT chat").
2. **Store & mode**: store name, Pickup at {address} / Delivery to …, ready/ETA estimate.
3. **Order summary** (collapsible after 4 lines): items with options; "Edit order" link → `ABANDONED` checkout → back to cart (web) or message "Return to your chat to change items" (chat-origin guest).
4. **Delivery address** (DELIVERY only, required when quote is PROVISIONAL or user has none): `AddressForm` with Places Autocomplete (Canada only), Unit/Apt, Buzzer, Drop-off notes, "Leave at door" toggle (default off). On blur/selection → server geocodes + final delivery quote; spinner on total; if out of zone: "We can't deliver there from {store}. Switch to pickup?" [Switch to pickup] keeps the cart.
5. **Contact** (guests / missing info): first name, email, mobile phone (for order updates — transactional only). Separate unchecked checkbox: "Send me Maple offers by email (unsubscribe anytime)" (CASL). Link: "Have an account? Sign in" (OTP).
6. **Tip** (delivery only): chips None/10/15/18/20/Custom, default None; percent of food subtotal pre-tax, rounded half-up to 10 cents (`03` §2 step 7).
6a. **Cutlery and seller**: the cutlery switch, then "Who you buy from": legal name, address, phone, cancel and refund rules (`03` CHK-010). "By paying, you agree to" with the terms and refund links stands under every Pay button.
7. **Price breakdown** — FINAL quote, every line, tax label, total in `price-l`.
8. **Payment**: Stripe **Express Checkout Element** (Apple Pay / Google Pay / Link buttons, shown only if eligible) on top; divider "or pay with card"; **Payment Element** below. Never ask for card data outside Stripe elements.
9. **Pay button**: "Pay $57.23" (always the all-in total; never "Continue"). Under it, `body-s`: "You won't be charged until {store} accepts your order. If they can't, the hold is released."
10. **Fine print**: links to Terms, Privacy, Refund policy; seller line "Sold by {merchant legal name} · GST/HST {number}".

Quote countdown: plain text beside the Payment heading, "Price held 12:41". At 0 → overlay "Getting the latest price…" → server re-quote:
- unchanged total → swap silently, toast "Price confirmed".
- changed → **diff dialog**: "Your total changed from $57.23 to $58.10 — Delivery fee +$0.87 (courier price updated)." [Pay $58.10] [Edit order]. Never auto-submit with a new total.

States & errors:

| Condition | UI |
|---|---|
| Link key invalid/used on another device | "This checkout link was already opened on another device. Sign in to continue" + OTP sign-in → if owner, continue |
| Checkout EXPIRED | "This checkout expired. Your cart is saved." [Get a new price] |
| Checkout COMPLETED (re-open) | redirect to `/o/[orderId]` |
| Store closed/paused since quote | "{store} just stopped taking orders. You haven't been charged." + suggestions |
| Card declined | inline under Payment Element: issuer message mapped to friendly text ("Your bank declined this card. Try another payment method."); keep form values |
| 3DS required | Stripe modal; on cancel: "Verification wasn't completed. You haven't been charged." |
| Network loss during Pay | button shows "Checking payment…"; on reconnect poll checkout status; never allow second Pay until status known (prevents double authorization) |
| Payment authorized | full-screen success transition → `/o/[orderId]` |
| Amount mismatch / server rejects | "Something changed with your order. You haven't been charged." + refresh |

AC:
- UX-006-1 Wallet user completes payment with ≤ 2 taps after page load (Express button → wallet confirm).
- UX-006-2 The Pay button total equals `quote.total_cents` of the current FINAL quote at all times; e2e test tampers DOM total → server still charges quote total and UI resyncs.
- UX-006-3 Double-click / double-submit produces exactly one PaymentIntent authorization (button disabled + idempotency key).
- UX-006-4 Page works with JS-heavy Stripe elements lazy-loaded after summary renders; summary visible ≤ 1.2 s on 4G.
- UX-006-5 All fields have visible labels (no placeholder-only), autocomplete attributes (`name`, `email`, `tel`, `street-address`, `postal-code`), errors linked via `aria-describedby`, error summary on submit.
- UX-006-6 French and Chinese render without truncating the total or Pay label at 320 px width.

### UX-007 Order confirmation & tracking `/o/[orderId]`
- Top: big status line ("Waiting for Chatime to accept…" with elapsed spinner up to accept deadline), `StatusStepper`, ETA ("Ready around 6:42 pm" / "Arriving 7:05–7:15 pm").
- Pickup: store address + "Get directions" (opens Maps), `CodeDisplay` with pickup code once ACCEPTED ("Show this code at the counter: 4821"), name on order.
- Delivery: `MapCard` live (courier pin from `deliveries.courier_location`, refresh via **SSE** `GET /v1/orders/:id/stream` with fallback polling 15 s), courier first name + vehicle, "Contact courier" (provider relay link only), drop-off notes recap.
- Payment line: "Card hold $57.23 · charged when accepted" → after capture "Charged $57.23 to Visa ••4242". Partial capture message when restaurant removed an item: "Chatime was out of Taro Milk Tea. You were charged $43.10 instead of $49.20."
- Actions: Cancel (only while PLACED; confirm dialog "Cancel order? You won't be charged."), Get help (→ issue flow), Reorder (after completion), Receipt (email/PDF).
- **Return-to-chat pattern**: if `src=chatgpt|claude` (non-sensitive query param set in the checkout link) show secondary button "Back to ChatGPT" / "Back to Claude" (opens `https://chatgpt.com/` / `https://claude.ai/`, which open the native app via universal links) and text: "Your chat can track this order too — just ask “where's my order?”". Try `window.close()` first only if the page was opened via `window.open` (has `opener`).
- Terminal states: REJECTED/EXPIRED → "{store} couldn't take your order. You weren't charged — the hold on your card will disappear in a few days." + 3 nearby open alternatives + "Try again" (new cart). DELIVERY_FAILED → support-forward copy and case auto-opened.
- Web push prompt: only after order placed, inline card "Get updates when your order is ready" [Turn on] (no browser prompt until tap).
- AC: status update visible ≤ 5 s after server event (SSE); page usable without JS for status text (SSR) — map requires JS; screen reader announces stage changes once (polite).

### UX-008 Account `/account`
- **Orders**: list (store, date, total, status), detail = UX-007 read-only + receipt + "Report a problem".
- **Addresses**: list/add/edit/delete (soft archive), default address; used by chat via `address_id`. Deep link `/account/addresses/new?return=chat` shows after save: "Saved. Go back to your chat and ask for delivery again."
- **Not built yet:** connected apps (needs WorkOS), per-channel order updates.
- **Connected apps**: list of OAuth grants (ChatGPT, Claude, other — client name, scopes in plain language, connected date, last used) with **Disconnect** (revokes refresh tokens immediately; confirm dialog).
- **Payment methods** (`/account/payment-methods`): saved cards (brand, last4, expiry), up to 5; add (sign-in ≤ 10 min, 10 tries a day counting refused cards; a card whose bank wants a confirmation is not saved), remove (at once), and "Allow payment from chat", a separate box that is never ticked beforehand. A card older than 30 days asks to be entered again. No card can be added while paying from a chat is off everywhere. Emails say when a card was saved or allowed.
- **Language**: en-CA / fr-CA / zh-Hans (also affects SMS/email).
- **Notifications**: order updates via SMS / email / push (transactional, on by default per channel the user provided; each toggleable except at least one channel must remain for active orders); marketing email/SMS opt-in (off by default, CASL record).
- **Privacy**: download my data (JSON+CSV, async email link, 30-day SLA), delete account (explains: personal info erased within 30 days; order/tax records kept 7 years pseudonymized; active orders must complete first).
- Sign-in: email OTP / SMS OTP / Apple / Google. No passwords (except reviewer accounts, `06` §12).

### UX-009 Help & issue flow `/help`
- Help center articles (FAQ: fees, refunds, allergens, how chat ordering works, how to disconnect ChatGPT/Claude).
- Issue flow from an order: pick category (Missing item, Wrong item, Quality, Late, Never arrived, Allergy reaction, Payment, Other) → select affected lines (checkbox with qty) → optional photo (≤ 3, 10 MB each, EXIF stripped) → description → submit. Shows auto-resolution result immediately if rules allow (`04` §7.2): "We've refunded $8.50 to Visa ••4242 (5–10 business days)". Allergy reaction: urgent banner "If you have trouble breathing or swelling, call 911 now." + human callback within 1 h.
- Contact: email form + phone hours (pilot). Response SLA displayed honestly ("We reply within 2 hours, 11am–11pm ET").

### UX-010 Legal pages
Terms of Use, Privacy Policy, Refund & Cancellation Policy, Merchant Terms (public), Accessibility statement + feedback form, Cookie/tracking notice. FR versions required before any Quebec user-facing launch; FR available at launch for all pages (Bill 96 — French at least as prominent).

## 6. Performance budgets (CI-enforced with Lighthouse CI on a throttled 4G Moto G-class profile)

| Page | LCP | INP | CLS | JS (gz, route) |
|---|---|---|---|---|
| Landing | ≤ 1.8 s | ≤ 200 ms | ≤ 0.05 | ≤ 90 KB |
| Search / Store | ≤ 2.2 s | ≤ 200 ms | ≤ 0.05 | ≤ 140 KB |
| Checkout | ≤ 2.0 s (summary) | ≤ 200 ms | ≤ 0.05 | ≤ 170 KB excluding Stripe.js (loaded async, preconnected) |
| Tracking | ≤ 2.0 s (status text) | ≤ 200 ms | ≤ 0.1 | ≤ 120 KB + Maps lazy |

Measured by `pnpm test:speed` (Lighthouse CI, median of three; `packages/testing/speed`). JavaScript is what a page adds to React and Next (110 KB).
2026-12-22: landing 1.0 s, search 0.9 s, store 0.8 s; a reloaded checkout 0.9 s, tracking 1.1 s. From the tap on a link, with the browser really slowed
down (`links.speed.ts`): **checkout 1.6–1.9 s, tracking 1.4–1.5 s** (medians; 2.5 s each before). The link's secret sits in the address fragment, which our server never sees, so
`public/quick-open.js` turns it into a cookie for that page before the page's real script arrives, and loads the page again, drawn by the server. What the
server drew can be read at once but stays `inert` until React runs. If cookies, storage or that script fail, React opens the page as before.

Images: AVIF/WebP via `next/image`, responsive sizes, store hero ≤ 120 KB, item thumbs ≤ 25 KB; blur placeholders. Fonts ≤ 2 preloaded files. No third-party tag managers or ad pixels.

## 7. PWA

- `manifest.webmanifest`: name "Maple", short_name "Maple", theme and background `#FFFFFF` (light) as in docs/DESIGN.md, icons 192/512 + maskable, `display: standalone`, start_url `/?source=pwa`.
- Service worker: hand-written, keeps only the offline page and shows order updates; **never cache** API responses with personal data, checkout or tracking pages; offline page "You're offline".
- Web Push (VAPID) for order status: placed → accepted → ready / out for delivery → delivered; canceled/refunded. Per order, for guests too, asked for with a tap on the order page (built 2026-12-22, switch `notify.web_push`). Payload: order code, stage and the order's own link, encrypted for that browser (no store, items, addresses or amounts). iOS: requires installed PWA (iOS 16.4+). No install prompt in P0.
- Install prompt: custom, after 2nd completed order, dismissible forever.

## 8. Internationalization

- Locales: `en-CA` (default), `fr-CA`, `zh-Hans`, `zh-Hant` (M8). fr-CA and zh-Hant are machine-drafted and flagged (`MACHINE_DRAFTED`); pages in them show a one-line notice until reviewed. ICU MessageFormat in `packages/i18n`; keys namespaced (`checkout.pay_button`). One registry (`LOCALE_CODES`, `LOCALE_URL_PREFIX` in contracts) feeds the DB check, Zod, URL prefixes and the picker.
- Detection: URL prefix > cookie `maple_locale` (set by the picker or a prefixed link) > `Accept-Language` > `en-CA`. Signed-in choices are also saved to the account (`PUT /v1/auth/locale`). URL prefixes `/fr`, `/zh`, `/zh-hant` are rewritten by the proxy (never redirected); the proxy drops any client-sent `x-maple-locale`. Each page loads only its own locale's catalog.
- Orders remember their language: `checkouts.locale` (page locale wins over the agent's link locale); receipts and customer SMS use it, store alerts use the store owner's account language. Sign-in code emails use the requesting page's language.
- Whole sentences only: no string concatenation of translated parts; lists via `formatList`, punctuation inside the catalog string (zh uses full-width forms). A source scan test fails on hard-coded JSX text.
- Quebec (Bill 96 / Charter of the French language): for users in QC (store province or address QC) the default locale is fr-CA, French text must be at least as prominent, Terms/Privacy offered in French first; all transactional SMS/email available in French. Before QC launch: professional translation review (not machine-only). See `10` LEGAL-006.
- Formatting: `Intl.NumberFormat(locale,{style:'currency',currency:'CAD'})` → en-CA "$57.23", fr-CA "57,23 $"; times in store timezone with explicit zone for scheduled times; dates `Intl.DateTimeFormat`. Postal codes uppercase with space.
- Menu content: show `name_i18n[locale]` when present, else original; never machine-translate allergen text.
- Pseudo-locale `en-XA` (accented, +35% length) in Storybook/CI to catch truncation. In the app it is honoured only with `MAPLE_PSEUDO_LOCALE=1` outside production.

## 9. Accessibility (WCAG 2.2 AA — target; AODA requires 2.0 AA for ≥ 50 employees)

Concrete rules (each enforced by axe in CI + manual screen-reader pass with VoiceOver iOS and TalkBack before pilot):
1. Semantic landmarks (`header`, `nav`, `main`, `footer`); one `h1` per page; logical heading order.
2. All interactive elements reachable and operable by keyboard; visible focus (`focus-ring`); focus not obscured by sticky bars (SC 2.4.11) — sticky cart bar uses `scroll-padding-bottom`.
3. Dialogs/sheets trap focus, have `aria-labelledby`, close on Esc, return focus to trigger.
4. Target size ≥ 24×24 CSS px minimum (SC 2.5.8); our standard 44×44.
5. Form fields: visible label, `autocomplete`, error text adjacent and announced; no time limits except quote expiry, which can be extended by re-quote with one action (SC 2.2.1).
6. Status updates: `aria-live="polite"` for order stage; `assertive` only for payment errors.
7. Images: meaningful `alt` (dish name); decorative `alt=""`.
8. Drag (sheet dismiss) always has a button alternative (SC 2.5.7).
9. Redundant entry: address/contact auto-filled from account or previous step (SC 3.3.7). Accessible authentication: OTP field supports paste and autofill `one-time-code` (SC 3.3.8).
10. Text resizes to 200% without loss; content reflows at 320 px.
11. Map: tracking information also available as text (stage, ETA, courier distance "1.2 km away").
12. Accessibility statement + feedback channel; response within 5 business days.

## 10. Copywriting voice

Plain, warm, specific, never pushy. Sentence case. Numbers exact. Explain money every time it moves.

| Situation | String (en-CA) |
|---|---|
| Fee tooltip | "A flat $1.00 per order — the same on our site, in ChatGPT and in Claude. Restaurants pay no commission." |
| Pay button helper | "You won't be charged until Chatime accepts your order." |
| Waiting | "Sent to Chatime. Restaurants usually accept within a minute." |
| Accepted | "Chatime accepted your order. Ready around 6:42 pm." |
| Rejected | "Chatime can't take your order right now. You weren't charged." |
| Partial | "Chatime was out of Taro Milk Tea, so it was removed. You were charged $43.10." |
| Allergen | "Allergen info comes from the restaurant and may be incomplete. If you have a severe allergy, call the restaurant before ordering." |
| Tip | "Optional. 100% goes to your courier." |
| Out of zone | "We can't deliver there from Pho Linh yet. Pickup is 1.2 km away." |
| Empty area | "We're not in your neighbourhood yet. Want us to let you know when we are?" |

Forbidden: "Hurry!", "Only 2 left!" (unless literally true from POS and useful), confirm-shaming ("No thanks, I like paying more"), pre-selected tips, fake urgency.

## 11. Analytics events (first-party, no PII, no ad pixels)

Collected via our own endpoint → warehouse; identifiers are random `anon_id` (first-party cookie, 13 months) and `user_id` hash after sign-in. Quebec (Law 25): any profiling/identifying tracking off by default; our basic product analytics is aggregate and functional — legal to confirm (`10` PRIV-008).

`page_view{route}`, `address_entered{method: autocomplete|manual|geolocation, precision}`, `search_performed{results_count, fulfillment}`, `store_viewed{store_id, open}`, `item_opened{item_id}`, `item_added{item_id, qty, has_options}`, `cart_viewed{item_count, subtotal_cents}`, `checkout_opened{checkout_id, source: web|chatgpt|claude|other_mcp, quote_kind}`, `address_validated{result: ok|out_of_zone|unverified}`, `requote_shown{delta_cents}`, `express_checkout_shown{wallets[]}`, `pay_clicked{method_type}`, `payment_authorized{checkout_id, latency_ms}`, `payment_failed{decline_category}`, `order_tracking_viewed{stage}`, `push_opt_in{result}`, `cancel_clicked{stage}`, `issue_reported{category}`, `connected_app_disconnected{host}`, `locale_changed{from,to}`.

## 12. API additions (consumer, `apps/api`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/v1/orders/{id}/stream` | owner session or checkout cookie | SSE: `order.updated`, `delivery.updated` (courier location throttled to 1/10 s); heartbeat 15 s; `Last-Event-ID` resume |
| GET | `/v1/me/connected-apps` | session | Grants mirror (below) joined with `agent_clients.display_name` |
| DELETE | `/v1/me/connected-apps/{grantId}` | session + recent sign-in | Revoke at auth provider, then mark `revoked_at`; emits `audit_log` |
| PUT | `/v1/me/notification-preferences` | session | Update per-channel transactional + marketing toggles (marketing writes `consent_records`, `10` §12) |
| GET | `/v1/push` | none | Public key to sign up with, or null while order updates are off |
| POST / DELETE | `/v1/orders/{id}/track/push` | `X-Tracking-Token` or owner session | Follow or stop following one order from this browser |
| POST | `/v1/me/data-export`, `/v1/me/deletion` | session + OTP re-auth | Creates `data_subject_requests` row (`10` §12) |

## 13. Out of scope / later

Native iOS/Android apps (P1, Expo sharing tokens), scheduled orders UI (P1), group-order shared cart link (P1), reviews/ratings UI (P1), saved cards UI (P1), loyalty/promotions (P2), dine-in reservations (P2), dark-mode-specific food photography treatments, desktop map-first search.

## 14. Schema deltas — merged into `01-domain-model.md` §3.3 (01 is authoritative where they differ)

```sql
-- Web Push subscriptions (customers; merchant devices use merchant_devices.push_subscription from 08)
CREATE TABLE push_subscriptions (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES users(id),                -- unused: a browser follows an order, not a person (0047)
  order_id uuid REFERENCES orders(id),              -- valid only for this order; purge 24 h after terminal state, or 7 days
  endpoint text NOT NULL,                           -- UNIQUE (order_id, endpoint), ≤ 1,000 characters
  p256dh text NOT NULL, auth_secret_enc bytea NOT NULL,
  user_agent_family text, created_at timestamptz NOT NULL DEFAULT now(), last_success_at timestamptz, revoked_at timestamptz,
  CHECK (user_id IS NOT NULL OR order_id IS NOT NULL)
);

-- Notification preferences (transactional per channel; marketing consent lives in consent_records)
ALTER TABLE users ADD COLUMN notify_order_sms   boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN notify_order_email boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN notify_order_push  boolean NOT NULL DEFAULT true;
-- Invariant (app-level): while a user has a non-terminal order, at least one notify_order_* stays true.

-- Mirror of OAuth grants held by the auth provider, for "Connected apps" (source of truth = provider; sync on consent/revoke webhooks + nightly)
CREATE TABLE user_agent_grants (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  agent_client_id uuid NOT NULL REFERENCES agent_clients(id),
  provider_grant_ref text NOT NULL UNIQUE,
  scopes text[] NOT NULL,
  connected_at timestamptz NOT NULL, last_used_at timestamptz, revoked_at timestamptz
);
CREATE INDEX user_agent_grants_user ON user_agent_grants(user_id) WHERE revoked_at IS NULL;
```

## 15. Stars for a finished order

- On the order page, once an order is delivered or collected: one to five stars for the food, and for the delivery when there was one. Changeable for 30 days when signed in; a guest's link ends a day after the order, for stars as for everything else. No words, so nothing needs a moderator; staff can still hide a rating (`reviews.status`); it leaves the average at the next step of five.
- Whoever may open the order may rate it (signed in, or with the tracking link): once per order, paid and not fully refunded, never an order nobody collected, never by people who work at the restaurant (RT-214).
- The average covers the last year and each customer's newest stars only, without orders refunded in full since. It is worked out every six hours (`ratings.refresh`), moves in steps of five ratings so that one order's stars can't be worked out from it, and is shown from **five** ratings on: to the restaurant on Today, and in search results (`rating`), where it is also a tenth of the ranking (06 §5.1). A restaurant never sees who gave what.
- API: `GET` and `POST /v1/orders/{id}/track/rating`. Tests: `ratings.int.test.ts`, `rateOrder.test.tsx`.
