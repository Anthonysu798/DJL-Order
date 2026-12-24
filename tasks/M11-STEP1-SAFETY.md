# M11 step 1: safety fixes and opening places

> For agents: read `AGENTS.md`, `docs/CODEBASE.md` and `tasks/M11-LAUNCH-PLAN.md` §3 and §4.1 first. Three lanes work in this folder at the same time.
> **Goal:** S1–S8 of the launch plan and `/admin/areas`. **Database:** migration 0053 is written and applied by tests; don't add another without the lead.

## Rules for every lane
- Touch only your lane's files. Shared lists (`index.ts` of contracts, api routes, worker jobs, i18n; `specs/11`, `specs/DECISIONS-LOG.md`): read again right before, add your lines only.
- No commits, no stash, no dependency, no edit in `.github/`, `scripts/check-*`, existing migrations or red-team tests.
- Test first. Name tests with their EC or S number. Money in integer cents; every customer-visible word through `packages/i18n` in en-CA, fr-CA, zh-Hans, zh-Hant.
- Run your own tests while working (`vitest run <file>` in the package). The lead runs the full suites and refreshes the MCP snapshot.
- Another lane's half-done file may break a typecheck: report it, don't fix it.

## Lane A: places and search (S1, S4 in search)
**Owns:** `core/src/access`, `core/src/search`, `core/src/catalog/readPublicMenu.ts`, `core/src/quote/orderable.ts`, `core/src/cart/storeContext.ts` + `createCart.ts`, `core/src/admin/areas*`, `core/src/onboarding/saveStore.ts`, `core/src/waitlist`, `domain/src/search`, `contracts/src/{search,admin/areas.ts}`, `api/src/routes/adminAreas.ts`, web `admin-areas`, `admin-shell/navigation.ts`, `shop-search`, mcp `searchRestaurants.ts`, widget `restaurant-list`, i18n `areas.ts`, `specs/09`.
1. `placeOpen(tx, province, city): Promise<boolean>` in `core/src/access/place.ts` calls SQL `place_open`.
2. `assertOrderable`, in this order after the pause check and skipped for `review_only` stores: closed place → `ORDERING_PAUSED` with `reason: "AREA_CLOSED"`; `store_safety_stopped` → `STORE_PAUSED` with `reason: "SAFETY_STOP"`; no valid `FOOD_PREMISES` permit → `STORE_PAUSED` with `reason: "PERMIT"`. Customer words never say "permit" or "safety".
3. Closed place: not in search, menu page answers `NOT_FOUND`, `createCart` refuses. An existing cart can still be read. EC-242.
4. `GET /v1/admin/areas`, `PUT /v1/admin/areas/{province}` and `…/{province}/cities`: OPS may close, only ADMIN opens, recent sign-in, audited, emails admins (follow `capabilitySwitches.ts`). Body: `{ status, city_rule?, reason, expected_version }`. City names go through `city_key_of`.
5. Checklist keys: `LEGAL`, `TAX`, `CITY_LICENCE`, `FOOD_ROLE`; QC also `QC_BILLING`, `QC_FRENCH`, `QC_PRIVACY`. Opening a province with an unticked key → `INVALID_TRANSITION` with `missing`. A tick stores who and when. BC, SK and MB show "provincial tax not confirmed" next to `TAX`.
6. Impact: how many live stores and open carts it touches, shown before the change.
7. Restaurant sign-up in a closed province keeps working as a draft; the screen says it can't go live yet and offers the waitlist words. Approval (LIVE) stays with lane B's blocker `AREA_CLOSED`, which calls `placeOpen`.
8. Search result gains `service_fee_cents` (0 when the customer doesn't pay it), from the fee policy in force, shown as "+ $1.00 service fee" in web rows, the chat tool and its card.

## Lane B: stops, permits, webhooks (S2, S5, S8)
**Owns:** `core/src/payments`, `core/src/merchantOrders`, `core/src/delivery`, `core/src/drivers`, `core/src/safety` (new), `core/src/permits` (new), `core/src/admin/{storeActions,storeQueue}.ts`, `core/src/onboarding/{facts,liveCheck,status}.ts`, `domain/src/state`, `contracts/src/{safety,permits}`, `contracts/src/admin/stores.ts`, their api routes, worker jobs, web `admin-stores`, `store-settings`, `store-drivers`, `onboarding`, `order-board` stop button only, i18n `safety.ts`, `tools.ts`, `notify.ts`, `specs/05`, `specs/08`. **Not** `payments/orderRows.ts` (lane C).
1. **Start a stop:** staff (OPS, ADMIN) or the restaurant's MANAGER and up. One `safety_incidents` row + store `SUSPENDED`/`FOOD_SAFETY` in one transaction. A second incident on a stopped store is allowed (EC-244). The old "suspend, cause FOOD_SAFETY" action opens an incident.
2. **While stopped:** authorization → no order, the hold is released, checkout ends, customer reads "not charged" (EC-243, also for chat payments). Accept, accept with changes and auto-accept → refused; the order is canceled and released. Courier booking and driver assignment → skipped with a staff exception. Orders already picked up or delivered carry on.
3. **Affected orders:** every order placed since `orders_since`, including canceled ones that were charged, no 200 limit (paged). Each gets an outcome.
4. **Lift:** first person confirms with a note (only when every affected order has an outcome), a different person closes. Store returns to LIVE only when no open incident is left and `liveBlockers` is empty. The restaurant can't lift a stop.
5. **Permits:** owner hands in number, issuer, expiry in onboarding and settings; staff verify or reject with a note; verifying a new one marks the old `REPLACED`. New LIVE blockers `FOOD_PERMIT` and `AREA_CLOSED`. Own drivers need a valid `DRIVER_INSURANCE`, else own-driver delivery is not offered (pickup stays). Email 30, 7 and 0 days before expiry, once each. EC-245.
6. **Webhooks (S8):** on a duplicate id compare the stored `type`, `account`, `object_id` and `livemode`, **not** the raw hash (Stripe changes counters on a resend). Different → `openException` type `WEBHOOK_CONFLICT`, nothing processed.

## Lane C: what the customer sees (S3, S4, S6, S7)
**Owns:** `core/src/catalog` except `readPublicMenu.ts`, `core/src/cart/{updateCart,cartView,cartRows}.ts`, `core/src/checkout`, `core/src/payments/orderRows.ts`, `core/src/orders`, `contracts/src/{catalog,cart,mcp,merchantOrders}`, `apps/mcp` and `apps/widgets` except search, web `menu-editor`, `shop-store`, `shop-cart`, `checkout`, `order-tracking`, `order-board/{KitchenTicket,CardItems}`, i18n `shop.ts`, `checkout.ts`, `menu.ts`, `board.ts`, `track.ts`, `specs/02`, `specs/03`, `specs/06`.
1. **Allergens per option:** editor field on each option (same three answers as a dish: not said, none, list); `allergens` on public and chat options (`"UNKNOWN"` or a list); dish sheet, cart line and kitchen ticket show the chosen options' allergens. A dish that says "none" with an option that is unknown or has one must not read as "none". CSV import leaves options `UNKNOWN`.
2. **$1 fee early:** store page and chat menu say the service fee next to prices.
3. **Seller before Pay:** checkout shows the restaurant's legal name, address, contact, refund and cancel rules with links to the terms. Tapping Pay stores `checkouts.terms_version`; `insertOrderSnapshot` copies it and `cutlery` to the order from the checkout and cart rows. The receipt shows the version with a link to that text. Chat payments store it too.
4. **Cutlery:** "Include cutlery and napkins", off by default, in cart, checkout and `update_cart`; changing it never changes the price or needs a new quote; printed on the ticket either way ("No cutlery" / "Cutlery").

## Done when
`pnpm check`, all database tests, the build and a security review pass; `specs/09`, `11` (EC-242–245) and the decision log are updated.
