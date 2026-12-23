# P0 gaps found by the code audit (2026-12-21)

Read-only comparison of the PRD and specs with the code. Boxes are ticked only when the piece is built and tested.
"Needs an account" pieces can't be finished without keys; see `STATUS.md`.

## Bugs
- [x] MRC-014: accepting adds the busy minutes even after busy mode ended, and counts them twice (the board's suggestion already has them).
- [x] MRC-009: the auto-pause text is never sent, because nothing writes the store's alert numbers.
- [x] `promised_dropoff_at` is read but never written, so delivery customers see no arrival time.
- [x] `/m` Today shows sample orders and figures instead of the restaurant's own.
- [x] ADM-012: a signed-in reviewer on the web gets live stores, not test stores.
- [x] An order canceled after accepting never called its courier off (fixed with M10 A).

- [x] EC-162: after a lost dispute a refund could pay the customer a second time.
- [x] EC-045: Ontario's $4 minimum is defined and never checked. EC-031: a $0 cart can't be quoted.
- [x] EC-021: an item whose required choice is sold out still looks orderable. EC-010: a restaurant with nothing available is still listed.
- [x] EC-076: test orders enter the fee reconciliation.
- [x] EC-071: reloading between paying and the bank's answer shows Pay again.
- [x] EC-164: the restaurant isn't told about a reported allergic reaction.

- [x] Restaurants' payment accounts never registered the checkout domain, so Apple Pay and Google Pay would not have shown.
- [x] Without a courier the customer had no choice to make (05 §6.1), and pickup orders showed no address (07 §6).
- [x] Two security reviews: 7 medium and 12 low findings, each fixed and tested (`specs/DECISIONS-LOG.md`, "Security").

## Edge cases
- [x] EC-083 new total in the customer's message · EC-082 who accepted · EC-084/080 other open restaurants · EC-070 confirmation text
- [x] EC-074 stop new checkouts when payments keep failing · EC-075 warn before a hold expires · EC-044 alert on a price mismatch
- [x] EC-041 tax rules by date · EC-088 tablet offline · EC-142 not picked up
- [x] EC-042 fee notice · EC-165 food safety
- [x] EC-009 per-brand cap · EC-008 Chinese and French item search · EC-004/005 closed and closing soon · EC-002/003 wording
- [x] EC-022/023 item names and price change in cart errors
- [x] EC-033 guest cart on linking · EC-061 second device
- [x] EC-188/223 error codes
- [x] EC-200/202/224 privacy tools and runbooks
- [ ] EC-203 list of connected assistants: needs WorkOS
- [x] Tests only: EC-027, 028, 029, 034, 040, 064, 069, 089, 186, 189
- [x] Labels: EC ids already covered by an existing test and only missing the label: 006, 007, 024, 043, 046, 047, 060, 063, 066, 067, 068, 085, 105,
  124, 141, 143, 182, 183, 185, 201, 204, 221, 222
- Outside the code (staging evals, real wallets, hosting): 048, 065, 180, 181, 184, 225

## Restaurant
- [x] Refunds and "can't make it" (M10 A)
- [x] Own drivers (M10 B, DLV-016/017)
- [x] Alert numbers and store phone in Settings
- [x] Second alert at 60 s, title flash, expired-order banner (MRC-003, MRC-008)
- [x] Offline queue with safe replay (MRC-012)
- [x] Start shift, wake lock, registered devices, revoke, offline alert (MRC-013, MRC-017)
- [x] Kitchen ticket printing (80 mm)
- [x] Courier name, ETA and "arrived" on the board
- [x] "All stores" board with store badge (MRC-018)
- [x] Busy renew prompt, other pause lengths
- [x] Menu editor: create and attach option groups, reorder
- [x] Delivery zones after go-live
- [x] Finance: period figures, monthly statement CSV (ADM-015)

## Customer
- [x] Courier name, delivery steps and arrival time on tracking; messages when it leaves, arrives or fails (DLV-014)
- [x] Receipt view; order again on the web
- [x] Guest order moves to the account on sign-in (CART-012)
- [x] Installable app: manifest, icons, offline page
- [x] Address edit and default

## Maple staff
- [x] Refunds with a second person (M10 A)
- [x] Late-order detection (DLV-021), pickup auto-complete (DLV-003), delivered → completed
- [x] Exceptions that close themselves when the cause is gone (ADM-010)
- [x] Exception actions: ask the courier again, send again, cancel (DLV-010)
- [x] Live numbers page, audit log viewer
- [x] Fee policies with a second person and notice (ADM-011)
- [x] Support replies and case threads

## Needs an account first
Square connect, sync and webhooks (POS-001, 002, 006–009) · Uber Direct and DoorDash (DLV-006, 015, 018, 020, 023) ·
sign-in with Apple or Google.

## P1 in PRD §7 (the detailed specs disagree; the PRD wins)
- [x] Menu CSV import (CAT-015) · [x] web push for order updates
- [ ] Second courier (DLV-006, 015) · [ ] AI ops suggestions (ADM-013)
