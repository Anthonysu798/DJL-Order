# Deleting a customer's account (PRIV-005, EC-200)

Nobody does this by hand. A customer asks on `/account` after a recent sign-in; the `accounts.erase` sweep in the worker does the rest:

1. It waits until 7 days after the request **and** after the last order ended. `/admin/privacy` shows what a request waits for:
   a running order, a recent order, an open report, refund or dispute, or a restaurant or staff role.
2. It sends a goodbye email, because the address is gone afterwards.
3. An hour later it erases the person (`erase_person` in migrations 0034 and 0035) and writes `user.erased` to the audit log.

The legal limit is 30 days. A request still blocked 3 days before that emails every ADMIN once.

## "Account deletion is blocked" email
1. Open `/admin/privacy` and read what it waits for.
2. **Unsettled:** finish the report, refund or dispute in its own screen.
3. **Has a role:** agree with the person who takes over the restaurant, then remove them under Team. For staff, see
   [admin-mfa.md](admin-mfa.md), last section.
4. The next sweep erases them. There is no "mark as done": the database refuses it.
5. Can't be settled in time? Tell the person in writing why and until when, before the due date (specs/10 section 10).

## After it is done
Delete what our providers hold under their email or phone (list in specs/10 section 10). This part is by hand until the
provider accounts exist.

## What stays, and why
Orders, payments, refunds and tax records stay for 7 years, linked to a user without name, email or phone. Proof of
marketing consent stays (CASL), as hashes only. Backups age out on their own schedule (specs/01 section 7).

## Needs a decision before launch
The drop-off address of delivery orders (`quotes.address_snapshot_enc`) is cleared with the account, and masked to city and postal
code after 90 days for everybody else (0074). One kind of record is still write-once, so nothing clears it:
- `order_items.special_instructions` and `for_person`: notes a customer typed on an item.

Privacy counsel should say whether it may stay as an order record. If not, the write-once trigger needs an audited
exception, which is a security rule change a person must approve (AGENTS section 5).
