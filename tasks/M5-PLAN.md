# M5 plan — merchant order flow, notifications, POS mock, consumer pages, admin

Written 2026-12-21. This file stands in for the plan-mode review that CLAUDE.md asks for on payments work (04),
because the user asked to proceed through M4–M6 without check-ins. Paste it into the PR description.

## Work packages and specs

| WP | What | Specs |
|---|---|---|
| W4.1 | Live order board `/m/orders`: start-of-shift unlock, columns, new-order overlay, accept / accept-with-changes / reject, ready, verify pickup code, cancel requests from customers | 08 §4, §10, §11; 07 for copy |
| W4.2 | Accept → `payment.capture`; reject / timeout → `payment.void`; accept-with-changes → partial capture; missed-order auto-pause | 04 §6, 01 §4.1, ADR-007, EC-080…EC-086, EC-163 |
| W4.3 | Notifications: `notify.send` worker handler, Mailpit email + mock SMS, templates EN / ZH / FR for receipt, accepted, rejected-not-charged, ready, canceled, merchant "new order" SMS fallback | 07, 08 §9, 10 (CASL) |
| W4.4 | `pos.submit` on accept: Square mock adapter (DIRECT vs POS mode), failure → tablet fallback + exception | 02 POS-* |
| W3.4 (part) | Consumer `/o/[id]` tracking (stage, charged, pickup code, cancel before accept) and `/help/orders/[id]` | 07 |
| W5.4 (part) | Admin console: exception queue, order timeline, resolve an UNKNOWN payment | 09 |

## Shape (contracts → domain → core → edges)

1. **Contracts** `packages/contracts/src/merchantOrders/`: board order card, accept / accept-with-changes / reject /
   ready / verify-pickup / adjust-prep / cancel-request-answer bodies (`expected_version` on every write), SSE event
   envelope. Error codes `ORDER_CHANGED` (409 + current order), `PICKUP_LOCKED`, `CHANGES_TOO_LARGE`.
2. **Domain**: `acceptWithChanges` repricing (remove lines → new food subtotal, tax, total; service and delivery
   unchanged; reject if reduction > 50 % of food subtotal) in `packages/domain/pricing`, golden-tested to the cent.
   Pickup-code check with 5 failures / 15 min → 5 min lock (pure).
3. **Core** `packages/core/src/merchantOrders/` (one use case per file, `SELECT … FOR UPDATE` + `expected_version`,
   transition via `transitionOrder`, `order_events` + outbox in the same transaction):
   `listBoardOrders`, `acceptOrder` (enqueue `payment.capture` key `capture:{order}`, `notify.send`, `pos.submit`),
   `acceptWithChanges` (partial capture amount + unchanged fee), `rejectOrder` (`payment.void`), `markPreparing`,
   `markReady`, `verifyPickup`, `handoverOverride` (MANAGER+, reason), `adjustPrep` (max 2), `answerCancelRequest`
   (approve before preparing → support-approved cancel path; decline → note). Missed-order counter in
   `expireUnaccepted`: 3rd miss in a store-local day → pause 30 min `MISSED_ORDERS`.
   `storeEvents(storeId, afterEventId)` reads `order_events` for SSE resume (no Redis yet).
4. **Notifications** `packages/core/src/notifications/`: template selection by event + locale; recipients decrypted
   only in the worker; `notify.send` handler; adapters `mailpitSender` (exists) + `mockSmsSender` (new, records to a
   JSON file in dev). Twilio / Postmark adapters stay behind the same port until keys exist (H-items).
5. **POS**: `pos.submit` handler using `MockPosAdapter` (exists) / Square adapter (exists, untested live); failure →
   exception `POS_SUBMIT_FAILED` + board banner "Enter this order manually".
6. **API** `apps/api/src/routes/merchantOrders.ts` + `storeEvents.ts` (SSE, heartbeat 15 s, `Last-Event-ID`);
   customer `GET /v1/orders/:id` (+ guest by cart token) and `POST /v1/orders/:id/cancel`; admin
   `apps/api/src/routes/admin*.ts` behind the audited admin service.
7. **Web**: `/m/orders` board (tablet-first), `/o/[id]` tracking, `/help/orders/[id]`,
   `/admin/exceptions` + order timeline. Worker registers `payment.capture`, `notify.send`, `pos.submit`.

## Parallel lanes (max 3 agents; files never shared)

- **Me (lane A)**: contracts, domain, core, API, worker. Serialized because contracts / core are shared files.
- **Subagent (lane C), after the core contracts land**: web board + tracking + help pages, coding against the
  contracts and the running API. Owns `apps/web/app/m/orders/**`, `apps/web/app/o/**`, `apps/web/app/help/**`,
  `apps/web/src/features/order-board/**`, `apps/web/src/features/order-tracking/**`, i18n keys `board.*`, `track.*`.

## Verification

- Domain golden tests for accept-with-changes; unit tests for pickup lock.
- Integration (real Postgres, mock payments): accept → capture once (5 duplicate deliveries); reject → void;
  timeout → EXPIRED + void + 3rd miss pauses the store; accept-with-changes partial capture amount; stale
  `expected_version` → 409; another merchant's order → 404; STAFF cannot hand over without code; notifications
  rendered without PII in logs; POS failure → exception.
- Playwright: board accept flow at 1280 and 768 px, tracking page at 375 px, axe clean.
- `security-review` subagent on the money / auth diff before closing M5.

## Out of scope for M5 (logged)

Voice-call escalation (P1), two-way SMS (P1), Star CloudPRNT (P1), Web Push delivery (needs VAPID keys, H-item:
built behind the port, not sent), live Square sandbox (needs H-item credentials), refunds UI beyond admin (M6).
