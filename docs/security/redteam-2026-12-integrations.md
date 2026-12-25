# Courier and POS links: how they work, and the December 2026 red team

Scope: Uber Direct, DoorDash Drive, a restaurant's own drivers, Square, Deliverect, and the rules that keep one
store's data away from another. Everything here was read from the code or run against a local test database with
mock providers. Nothing was run against a real provider, a real key or production.

## 1. How a restaurant connects, and what moves

### Couriers (specs/05)

| | Uber Direct | DoorDash Drive | Own drivers |
|---|---|---|---|
| Whose account | The restaurant's own | The restaurant's own | None |
| Switch | `delivery.uber_direct`, turned on by an ADMIN | `delivery.doordash_drive` | `delivery.merchant_drivers` |
| Who connects | OWNER, sign-in under 10 minutes old, Settings → Couriers | Same | MANAGER adds a driver, confirmed by SMS code |
| Keys | Tried with a harmless read, then sealed (AES-256-GCM, bound to row, store and provider) in `provider_credentials`; answers show the last 4 characters | Same | A link per delivery, 12 hours, only its hash stored |
| Price | Asked at checkout, 2.5 s limit, 10 per cart per 10 minutes | Same | The store's own zone fee |
| Booking | By the worker after the payment is captured; id `mpl-{order}-{attempt}`; a lost answer is looked up, never sent again blind | Same | Staff assign a driver |
| Updates | Signed webhook on the store's own URL; the status in the call is never used, the worker reads the delivery again from Uber | Same URL shape; a shared password, the body is not signed | The driver's page |
| Customer data sent | Address, first name and last initial, phone, notes, items | Same | Shown to the driver after pickup |

DJL Order has no courier account of its own outside local development.

### POS (specs/02 §10)

| | Square | Deliverect | Clover and others |
|---|---|---|---|
| State | Built | Built | Not built |
| Switch | `pos.square` | `pos.deliverect` | |
| Who connects | OWNER, OAuth with PKCE, then picks one Square location | OWNER makes a one-time code and types it on Deliverect's side | |
| Menu in | Items, sizes, modifiers, categories, prices, taxes; every 10 s when due, nightly, and after a Square catalog event | Pushed by Deliverect: menu, sold-out, busy mode | |
| First menu | Always waits as a draft for a person | Same | |
| Later menus | Go live alone unless a hold applies (errors, many items gone, a price jump over 30%, allergens, injection text) | Same | |
| Not synced | Sold-out flags, photos, hours, address, receipts | Hours, address, receipts | |
| Order out | After the restaurant accepts, through the outbox, key `pos:{order_id}`; first name only | Same; no price check before sending | |
| Status back | Signed webhook, then Square is asked again | Signed status messages | |

A CSV import exists for restaurants with no POS link (MANAGER, draft only).

### What is not built

Clover, Toast, Lightspeed, Otter and Stream are names in a list only. Receipts, store hours and address are not read
from any POS. A courier circuit breaker and switching courier on failure are in the specs and not in the code.
No link has been run against its real sandbox.

## 2. How stores are kept apart

- Every table has row-level security. A request sets its actor for one transaction (`packages/db/src/rls/withActor.ts`):
  the person, their merchants and, since 0068, which stores of those merchants they have.
- Role (OWNER, MANAGER, STAFF) and stores are checked in application code (`requireRole`) and, since 0068, by the
  database for the rows that matter most: stores, orders, team, invites, payout account, store status.
- The worker, webhooks and some API paths run as `app_system`, which sees every row. There the query itself names the
  store or the actor's merchants.
- Integration keys are readable by `app_system` only.

## 3. Findings

Each was proved by a test that failed before the fix. "Reach" says who could have used it.

| # | Finding | Reach | Severity | State |
|---|---|---|---|---|
| 1 | An owner's old session could invite a second owner, or change a role, without signing in again. The new owner's own fresh sign-in then passed every other "confirm it's you" question | Anyone holding an unlocked or stolen owner session | High | Fixed: `requireRecentAuth` on inviting a MANAGER or OWNER, changing a role, removing an OWNER, pairing a tablet, a till's taxes, the bank account form |
| 2 | A customer's note left no sign on a Square ticket. A kitchen that reads only Square never learned of an allergy | Any customer with an allergy note | High (safety) | Fixed: the ticket says a note exists; the words stay on our tablet |
| 3 | A Deliverect link registered again for a second restaurant gave it the first one's menu | A restaurant that takes over a used link | Medium | Fixed: the old menu and sold-out list are forgotten |
| 4 | A till could lower the whole menu by 29% in one sync, or walk a dish down 64% in three, with nobody asked | Whoever controls the till, or a slip | Medium | Fixed: `PRICE_DROP` hold against the menu a person last put live |
| 5 | With the Deliverect switch off, a signed message still paused a store. That switch is the only stop if the shared secret leaks | Holder of the shared secret | Medium | Fixed: the switch covers messages too |
| 6 | A guest's cart token still opened the cart, notes on dishes included, after its time was up and for ever after | Holder of an old token (a chat log) | Medium (privacy) | Fixed: 404 once expired or ordered |
| 7 | One owner's stores, and staff and owner, were kept apart only by the application. In a query that forgot its check, a staff member could have become owner, changed the payout account or reached a sibling store | Nobody through the app: 217 HTTP tries were refused. One forgotten check would have done it | Medium (second wall) | Fixed: migration 0068 |
| 8 | The request role could queue a charge, refund or cancel for anybody's order, and the worker charged an order the restaurant had not accepted | Direct SQL only | Medium (second wall) | Fixed: 0068, and the worker checks the order |
| 9 | A session's age and kind could be rewritten on its own row | Direct SQL only | Medium (second wall) | Fixed: 0068 |
| 10 | A hosted server started on a superuser login, or on the local default address, and every row rule was off without a sign of it | A mistake at a deploy | Medium | Fixed: not ready on such a login; no start without an address |
| 11 | 300 calls to courier addresses nobody has cost 300 database transactions on the staff console's three connections | Anyone | Medium (availability) | Fixed: `knockGate`; 20 refusals a minute per address |
| 12 | Uber test keys were accepted on the live site and live keys on a test server | An owner's mistake | Medium | Fixed: compared with the account's own deliveries at connect |
| 13 | A Deliverect menu naming `constructor`, or a Square dish sent twice, stopped that store's menu from syncing | A signed message; Square itself | Low | Fixed |
| 14 | A signed Square event without a time skipped the age check; one for an unknown seller was filed as handled | Holder of a captured event | Low | Fixed |
| 15 | Deliverect's Register with a wrong code wrote a row each time | Any customer of Deliverect | Low | Fixed |
| 16 | Courier settings, the Square finish step and POS tickets trusted one earlier check for whose store it is | Only if role lookup were wrong | Low (second wall) | Fixed: each names the actor's merchants or the order's store |
| 17 | Log redaction did not know till and courier keys; a Square error code was logged as it came | Reader of the logs | Low | Fixed |
| 18 | A manager of one store heard from the invite form whether a sibling store exists; a store being set up gave out its courier account id to a direct query | Manager; direct SQL | Low | Fixed |

A second reviewer then read the fixes without knowing these conclusions, and found nine gaps in them. All are closed, with
tests: jobs the database did not know were let into the queue (now refused unless listed); a customer's own order could be
canceled after the restaurant's yes; a pause made by us or the bank could be relabelled and lifted; an owner could move a
member into another business they only work in; a limited manager's invite was not checked for its stores; honest courier
companies catching up after an outage could shut themselves out; courier accounts vanished for stores in review; two key
shapes slipped through the logs; and a worker that did not say where it runs skipped the login check.

The automated reviews of the commits and the push added more, also closed with tests: sizes and toppings are now
measured from the menu a person approved, not only from the last one; a burst of unproved courier calls sent all at once
is counted as it arrives; and every queued job
states which ids and fields it may carry, each id belonging to the same order, store or person. Before that, a job about
one's own order could name another restaurant's refund, delivery or support case. Amounts, reasons and the text of staff alerts are
held to what is stored, and a card hold is released only for an order that is over, checked when it is queued and again by
the worker. The order row those rules rely on is guarded as well: a customer can only call off an order nobody accepted, a
restaurant can't end, revive or reprice one it accepted, and the worker charges the order's own total, whatever a job says.
The request role writes orders and payments by a list of columns, creates neither, and lost its write rights on ten tables no
request ever writes, POS links and fee policies among them. The records beside an order (events, a driver's steps, dishes left
out, refunds) are held to the same: a customer writes none of the restaurant's, and staff can't write a refund.
That a refund or dispute names the payment of its own order is now a foreign key, so no role can write a mixed pair.

What the database wall is and is not: it catches a query that forgot to ask whose row it is. The rules read settings the
application makes for each request, so somebody who can run any SQL as the request role could set those too. Against that,
the protections are bind parameters everywhere and logins that own nothing.

Found on the way, not a security matter: the Team page could never invite an owner, because the form sent a list of
stores that the server refuses for owners. Fixed.

## 4. Accepted, with the reason

- **DoorDash does not sign its calls.** An old call can be sent again with a new time. It only makes us read that same
  account's delivery again; the status in it is never used.
- **Deliverect without our secret, on a developer's machine or in CI.** Every message is believed there, on purpose.
  Only a server with dev shortcuts on a loopback address can run that way.
- **Finishing a Square link and reading its locations** ask for no new code. The link's state is made with a fresh
  sign-in, belongs to that person and lives ten minutes.
- **A cart token from a chat opens the same cart on the website.** Guests on the website use the same header.
- **Stripe's and Square's event rows** may be written by the request role: the worker asks the provider again first.

## 5. What was tried and held

- Every merchant route, as staff and as manager of one store, against a sibling store (217 calls) and with a sibling's
  screen, driver, invite, order or photo named under one's own store: 404, nothing changed, nothing shown.
- Lower roles on money, payouts, couriers, till, team, fees and permits: refused, nothing changed.
- One store's courier secret on another store's address or delivery; replays, changed bodies, wrong and future times,
  late and repeated events: refused, or no change.
- Two merchants on one Square seller: revoking one leaves the other as it was.
- Driver, tracking, checkout, group and tablet links on anything but their own: refused. A tracking link ends 24 hours
  after the order.
- Injected text in dish, choice and category names, in both tills' menus: never live as sent.
- No answer to a customer holds a courier account id or a key. A Stripe account id leaves only in the pay answer, where
  the browser needs it.

## 6. For the owner to decide

1. **Stripe's notification banner** on Finance can take a bank account and asks for no new code from us. Stripe has its
   own sign-in there; not confirmed for this account.
2. **The customer's full phone number** goes to Uber and DoorDash. specs/05 says to send it, specs/10 says "masked".
   The code follows 05.
3. **Clover** is not built. It needs a Clover developer sandbox.
4. **Sandbox runs** for Uber, DoorDash, Square and Deliverect need test accounts in `.env`. Token shapes used for log
   redaction are from memory and should be checked then.
5. **CI rules to consider** (files only you may change): a Semgrep rule against `pool.query` outside `withActor`, and
   one for `inSystemTx` in a use case that takes an actor without naming its merchants.

## 7. Open, known, not changed here

- `inbound_webhooks` rows are never deleted.
- Outbox work runs one row after another, so one slow provider can delay other stores' work.
- `rekey` does not re-seal provider keys; after a leak every restaurant enters its keys again.
- A topping can still move by less than $1.00 a sync without a person.
- A production database copied to staging together with its credentials key could book real couriers.

## 8. Tests

`packages/testing/test/rt*.int.test.ts` and `packages/observability/src/logger/rtLinkSecrets.test.ts`. A new
`/v1/merchant` route that is not on the list in `rtSiblingStore.int.test.ts` fails the suite, so none can skip the
sibling-store check.
