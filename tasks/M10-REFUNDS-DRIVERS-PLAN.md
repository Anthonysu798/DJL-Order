# M10 plan: refunds and restaurants' own drivers (P0, found missing 2026-12-21)

The PRD lists both as P0 and nothing in M1–M9 built them. Money and the domain model are touched, so this is the plan
CLAUDE.md asks for. Specs: 04 §7, 08 §2, §4.5, §9, 09 §1, §5, 05 §5, ADM-002/003, DLV-016/017.

## A. Refunds
What exists: reserving against the captured amount under a row lock, sending with one key, unknown outcomes looked up first.
What is missing: anyone being able to ask for one.

1. **Who pays (04 §7.1).** Each refund records `responsibility`; the domain decides Maple's share of the fee:
   restaurant or customer fault → 0; canceled by the restaurant → all that is left of the fee; courier or Maple fault →
   the refund amount, up to what is left. What the fee can't cover is stored as `platform_credit_cents` (paid by hand in P0).
2. **Amount.** Chosen items (price + their tax, server-computed, an item can't be refunded twice) or a typed amount.
3. **Limits, summed per order** so a refund can't be split to get under one: MANAGER $50, OWNER captured amount;
   SUPPORT $50, OPS/FINANCE $100, ADMIN any. Restaurants need a sign-in ≤ 10 min old, staff ≤ 5 min.
4. **Second person.** Over the staff limit nothing is paid: the refund waits as `REQUESTED` with an `approval_requests` row.
   Someone else whose own limit covers it approves; above $100 one of the two must be ADMIN. The database refuses self-approval.
5. **"Can't make it" after accepting** (restaurant MANAGER+; SUPPORT/OPS/ADMIN): cancels, refunds everything, tells the customer.
6. **Customer** gets an email when the money is sent. Every step is on the order timeline; staff steps are in the audit log.
7. **Automatic refunds stay off:** a report has no chosen items yet, so a person decides every one (decision log).

## B. Own drivers
1. Drivers: a manager adds name + mobile; the driver confirms by an SMS code; can be switched off.
2. Quote: `MERCHANT_DRIVERS` zones give an exact option at the zone's flat fee and ETA, behind `delivery.merchant_drivers`.
3. Assign on the board → `deliveries` row (`MERCHANT`) + SMS with a one-delivery link; the token is in the URL fragment,
   stored hashed, dies on reassignment or 1 h after the end.
4. Driver page: area only before pickup; full address and phone after "Picked up"; "Delivered" needs the customer's 4-digit
   code (5 misses lock it), "Left at door" when the customer chose it; "Problem" opens a staff item.
5. Customer sees the drop-off code and each step on the tracking page and in chat.

## Checks
Unit (fee share, limits, item maths), integration on real Postgres (over-refund race, split refunds, self-approval, other
restaurant's order → 404, token reuse, code lockout), RLS, four-locale strings, browser on four projects, security review.
