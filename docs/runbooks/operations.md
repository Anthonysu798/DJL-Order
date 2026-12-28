# When something is down (specs/13 section 8)

Switches are at `/admin/switches`, live figures at `/admin/live`, open cases at `/admin/exceptions`. Every switch change needs a
reason and emails all ADMINs. Switches fail closed: a missing one counts as off.

## OPS-R01 Stripe is failing
**Seen as:** payments failing on `/admin/live`, a "payments are failing" email. DJL Order turns `payments.new_checkouts` off by itself.
1. Check status.stripe.com and `/admin/live`.
2. Leave captures and refunds alone. They are queued with fixed keys and retry; doing them by hand risks paying twice.
3. Never mark an order paid because a customer shows a receipt. Only Stripe's answer counts.
4. Once Stripe is well, turn the switch back **on by hand**. Work the `PAYMENT_UNKNOWN` cases with **Ask the provider again**.

## OPS-R02 Orders appear late after payment
1. Worker running? Look for `outbox.dispatch` in its log. Restarting is safe: timers and jobs are database rows.
2. Backlog: `SELECT topic, status, count(*), min(available_at) FROM outbox WHERE status <> 'DONE' GROUP BY 1, 2 ORDER BY 4;`
3. A lost webhook heals itself: `reconcile.checkouts` asks Stripe every 2 minutes. Resending an event is safe, repeats are ignored.

## OPS-R03 The restaurant's POS is down
Orders stay on DJL Order's own board, so nothing is lost. Quebec stores must be paused (their sales have to reach the certified
till): `/admin/stores` -> store -> suspend, cause "Something else".

## OPS-R04 No couriers
1. `/admin/live` shows failing courier services. DJL Order stops using one that keeps failing.
2. Turn off a bad one: `delivery.uber_direct` or `delivery.doordash_drive`. Pickup keeps working.
3. Orders under way: `/admin/exceptions` -> **Ask for a new courier**, or let the restaurant bring it or cancel with a refund.

## OPS-R05 An assistant misbehaves
Turn off its channel (`channel.chatgpt`, `channel.claude`, `channel.other_mcp`). Menus and order status keep working; the assistant
is told ordering is paused. `mcp.write_tools` stops all of them, `mcp.guest_carts` only people who aren't signed in.

## OPS-R06 A deploy went wrong
Roll the image back. Migrations only add, so the last version still runs. If data was written wrongly, stop the worker, write the
repair with a second person, and try it on a restored copy first.

## OPS-R07 A key leaked
[leaked-key.md](leaked-key.md)

## OPS-R08 The database is gone
Restore to a point in time in a **new** project. Run `pnpm test:invariants` against it before switching over. Then compare Stripe
with our orders for the missing minutes: `reconcile.checkouts` creates orders for payments we lost.

## OPS-R09 A restaurant doesn't answer
DJL Order texts the store when no screen is open and pauses it after the third missed order in a day. Phone the store. No answer in
10 minutes with orders coming in: suspend it with the reason "unreachable".

## OPS-R10 Payment unknown, or the capture failed
`/admin/exceptions` -> the case -> **Ask the provider again**. Still authorized: the capture retries. A hold lasts about 7 days and can't
be renewed: after that the food can't be charged, and who pays is decided by specs/04 section 7.

## OPS-R11 A possible data breach
Two people, then specs/10 section 5. Record it the same day under **Privacy -> Privacy incidents** in the staff console: it asks the
questions the law asks, in order, and keeps the record. Keep the logs, change the keys ([leaked-key.md](leaked-key.md)), call counsel the same day.

## OPS-R12 An allergic reaction
Top of the queue, 5 minutes. Call the customer. **Symptoms now: tell them to hang up and call 911.** Then call the restaurant,
have the dish marked sold out, write down facts only, and tell the insurer. Don't discuss fault with either side.
More than one person, or contaminated food: suspend the store with the cause "Food safety". The page lists last week's orders.

## OPS-R13 No Apple Pay or Google Pay on checkout
Cards still work. `wallets.register` registers our domain on each restaurant's
account every hour until it works: look for `wallets.register_failed`, and `apple_pay_domain_registered` in `stripe_accounts`.
To register again, set that column to false.

## OPS-R14 Costs jump (maps, texts, couriers)
Find the caller in the rate-limit log lines. Turn off guest carts or that assistant's channel, then lower the limit.
