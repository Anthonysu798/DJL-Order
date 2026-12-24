# M11 steps 2 and 3: features

> For agents: read `AGENTS.md`, `docs/CODEBASE.md` and `tasks/M11-LAUNCH-PLAN.md` first, then only your lane here. The lane rules in `tasks/M11-STEP1-SAFETY.md` ("Rules for every lane") apply: your files only, no commits, no dependency, test first, four languages.
> **Database:** 0057 group orders · 0058 credits · 0059 connections. Every new feature sits behind a switch in `CAPABILITY_KEYS`, off until a person turns it on.

## Round 1 (three lanes at the same time)

### Lane D: group orders (`cart.group`) — plan §4.2, EC-246–250
**Owns:** `core/src/group` (new), `contracts/src/group`, `domain/src/group`, `api/src/routes/groupCarts.ts`, web `app/(shop)/g/[id]` and `features/group-order`, the "Order together" button in `shop-cart`, `core/src/cart` (only where a line gets its member), `mcp` tool `start_group_order` and `for_person` display, ticket grouping by name, i18n `group.ts`.
1. Organizer: start, rename, limit per person, closing time (≤ 6 h), stop, remove a person, reset link. Uses the cart they already hold; a chat gets the link through `start_group_order`.
2. Link `/g/{cart_id}#k=…`; key 256-bit, HMAC stored, exchanged once per person for an httpOnly cookie token. Reset makes a new key **and** ends the tokens of people the organizer hasn't kept.
3. A friend's calls: read the group (names, dishes, "done"; never address, phone, email, total of the checkout, order id), add, change, remove **own** lines, set done. The service finds the member from the token, runs as `app_system` with the member's id in every `WHERE`, and locks the cart row, so two edits at once are both kept (EC-246).
4. Same line rules as the ordinary cart (`applyCartOps`), one shared total limit (store maximum, 50 lines), the member's own limit, names and notes cleaned like other customer text. `for_person` is always the member's name; a friend can't set it.
5. Closing: at checkout, at `closes_at`, or by the organizer. Lines of a removed person go with them. Friends then see "Ordered", "Not ordered" and the ready time.
6. Limits per address and per key against guessing; unknown key, closed group and removed person all answer the same 404.

### Lane E: courier on the restaurant's account (`delivery.uber_direct`, `delivery.doordash_drive`) — plan §4.6, EC-260, EC-261
**Owns:** `adapters/src/delivery`, `core/src/{delivery,fulfillment,couriers(new)}`, `domain/src/pricing/{applicationFee,refundPolicy}.ts`, `core/src/credentials` (new), `api/src/webhooks` for couriers, `api/src/routes/merchantCouriers.ts`, web `store-couriers`, i18n `couriers.ts`, `specs/04` §3 and §7.1, `specs/05`.
1. Read Uber's current docs before each call (list the URLs): OAuth `client_credentials`, quote, create with our `external_id`, get, cancel, webhook HMAC. Tests run on recorded shapes and the mock; nobody has keys yet.
2. Port: every method takes the courier account (`external_customer_id`, resolved keys). `CourierProvider` picked per store, own account first; no account and no platform account → no courier option.
3. `core/src/credentials`: seal/open with AES-GCM under `CREDENTIALS_KEY_HEX` (separate from the PII key), key version, erase on revoke. Never logged, never returned; the page shows only "Connected" and the last 4 of the customer id.
4. `billed_to = RESTAURANT` when priced: application fee = service fee + its tax only; delivery fee, tax and tip stay with the restaurant. Old orders keep `PLATFORM`.
5. Price rise at booking: ≤ $1.00 → book, `restaurant_extra_cents`; more → no courier, the board asks: book anyway (shows the extra, needs MANAGER), own driver, or offer pickup.
6. Refund fault `COURIER` with `billed_to = RESTAURANT`: we return at most our own fee; the rest is the restaurant's; the refund screen says to claim from Uber and gives the delivery id.
7. Timeout → look up by `external_id`, never a second create. Webhook: signature, 5-minute age, dedupe, then re-read the delivery.
   - Every `get` and `cancel` passes `{ providerDeliveryId, requestedAt }` from the `deliveries` row. Without it DoorDash answers "not there" while a slow create is still running, and a courier could reach a stopped kitchen (step 1 security review).
   - `quote` passes street and city too, the same as `create`; without them both companies refuse.
   - A DoorDash webhook proves nothing by itself: one secret per restaurant account, the status in it is never used, and re-reads are rate limited.
8. DoorDash Drive: same port, already in `adapters/src/delivery`; its price isn't locked at booking, so the $1.00 rule is checked right after and a difference opens a staff case.

### Lane F: Square link, payout notices, statement — plan §4.7, §4.9, EC-262, EC-263
**Owns:** `adapters/src/pos`, `core/src/pos`, `core/src/payouts` (new), `core/src/finance`, `core/src/figures`, `adapters/src/payments` (payout events only), `api/src/routes/{merchantPos,posWebhooks}.ts`, worker jobs for both, web `store-pos` and `merchant-payments`, i18n `pos.ts`, `payments.ts`, `specs/02` §10.
1. Connect Square: OAuth with PKCE and a one-time state bound to store and person (`provider_connect_states`), OWNER with recent sign-in; choose the location; keys through `core/src/credentials` (lane E writes it: code against `sealCredentials`, `openCredentials`, `revokeCredentials` from its `index.ts`; if it isn't there yet, add your calls behind your own small port).
2. Webhook route (raw body, signature, dedupe); catalog change → sync within a minute; nightly sync; token refresh 7 days before expiry; revoked → store paused `POS_DISCONNECTED`, owner told.
3. A sync builds a draft; publishes by itself only without blocking errors or new warnings; never clears a manual "sold out"; never lowers an allergen answer to "none".
4. Before connecting, the page says Square may charge 1% when it doesn't take the payment, with a link to Square's page.
5. Switching POS: 02 §10.6. Open orders keep `pos_connection_id` (EC-262).
6. `payout.created|updated|paid|failed|canceled` from connected accounts → re-read → `merchant_payouts`. Failed → owner email with a link to Stripe's page (EC-263). Finance page: list, "first payout usually takes 7–14 days", next arrival.

## Round 2 (after round 1 is in)

### Lane G: credits, referral, rewards (`growth.earn`, `growth.spend`) — plan §4.3–4.5, EC-251–259, EC-264–267
**Owns:** `domain/src/growth`, `core/src/growth` (new), `contracts/src/growth`, the credit line in quote, checkout, capture and refund code, `api/src/routes/{growth,adminGrowth}.ts`, worker jobs, web `app/(shop)/invite`, `account/credits`, `admin-growth`, i18n `growth.ts`, `specs/03` §2, `specs/04` §3 and §7.
1. **Price:** `credit_cents` in the quote body only when there is one, so old hashes don't change. Tax, tip and fees are computed on the full price; `total_cents` is what the card pays, at least $1.00. Food ≥ $15.00, one credit use per order, at most $5.00, signed in.
2. **Fee:** full fee `F`, credit `C`: charge fee `max(0, F − C)`, owe the store `max(0, C − F)`. Golden test: $25.00 food in Ontario, pickup, $5.00 → pays $24.38, fee $0.00, owed $3.87. Stripe can't take a negative line, so the charge lines are reduced pro rata and still sum exactly.
3. **Reserve** at Pay (page and chat) under the account's row lock; too little left → quote again (EC-251). **Release** when a checkout ends without an order, on reject, expiry, cancel, void and capture failure. **Spend** and record what we owe in the transaction that settles the capture, never at accept.
4. **Repay:** at accept lower the fee by `min(owed, fee)` and write `REPAID`; `payment.capture` then always carries the fee. Capture failed → `REPAID_UNDONE`.
5. **Dishes removed at accept:** recompute; the credit is limited so at least $1.00 is charged; the rest is released.
6. **Refund:** cash refunds are limited to cash paid. Owed shrinks by the refunded share of the full price (`OWED_UNDONE`); a fee we return also undoes the repayment it carried (`REPAID_UNDONE`). Full refund → credit back once; an order paid with returned credit (`returned_from`) that is fully refunded again → `ENDED` and a staff case.
7. **Referral:** link `/invite/{code}`, bound at first sign-in and only for a person with no order; mobile confirmed by SMS (VoIP refused when Twilio Lookup says so); identities in `growth_identities`. Qualifies: first order, food ≥ $25.00, handed over with the code or confirmed delivered. Money is set aside at that moment; no room → `QUEUED`. After 7 days: `REVIEW` (every referral while `review_every_referral`) → staff decide → `PAID`, both entries in one transaction.
8. **Refuse or flag:** same phone, email or card as the inviter → refused; same device or address, order at a store where the inviter or friend works, override handover → flagged. Members of a restaurant earn nothing at their own stores.
9. **Refund or dispute later:** before pay → `REFUSED`; after → `REVERSED`, unspent money canceled down to zero, earning stopped until a person looks.
10. **Rewards:** stamps as in the migration; ten `COUNTED` → one `rewards` row; budget as above, oldest first next month.
11. **Admin:** terms (new row, ADMIN, recent sign-in, audited), this month's budget, review queue with the flags, a store's owed balance and "paid by e-Transfer" with a note.
12. **Daily check:** entries sum to balances; reserved credits have a live checkout; owed = Σ entries; month used = Σ paid + set aside; any difference opens a staff case and turns `growth.earn` off.
13. In chat: only the credit line of a quote. No invitation text, no promotion.

### Lane H: Deliverect (`pos.deliverect`) — plan §4.7
New adapter and webhook routes on the port lane F left; menu push → draft; order out with our id once; status back; signature per their docs; tests on recorded shapes.

### Lane I: ranking and chat — plan §4.8
`joined_via` in the candidate row; `rank-v2`: within 0.05 a `DIRECT` store goes first, otherwise as today, deterministic; the rule written on the help page in four languages; ordering tests for group orders and credits in `agent-evals`.

## Every round ends with
`pnpm check`, all database tests, build, three reviewers (correctness, security, spec), fixes, review again until nothing important is left, then a pull request with green CI.

### Notes for lane G from the foundation
- 0060 ends credits, open referrals and stamps when an account is deleted; a `QUEUED` reward of a deleted person must be skipped when the budget opens again. Test EC-259 end to end: delete, sign up again with the same phone → no second referral.
