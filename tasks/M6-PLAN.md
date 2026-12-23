# M6 plan — invariants, delivery (mock), hardening, host kits

Written 2026-12-21. This file replaces the plan-mode review that CLAUDE.md asks for on payments, domain-model and MCP
work, because the user asked to proceed through M4–M6 without check-ins. Paste it into the PR description.

## Order of work (money safety first; each slice tested before the next)

| # | WP | What | Specs |
|---|---|---|---|
| 1 | W6.1 | **Invariant checker** `pnpm test:invariants`: the eight SQL assertions in 12 §4, plus 01 §5 items 3–5. Runs after the integration suite and as a worker sweep. A violation raises a P1 alert in the logs; it never auto-repairs | 12 §4, 01 §5 |
| 2 | W6.1 | **Stripe ↔ orders reconciliation** (daily): authorized/captured/refunded amounts versus the PaymentIntent, a missing app fee, orphan charges → `reconciliation_items` (FINANCE queue). Read-only toward Stripe | 04 §11, 09 §7 |
| 3 | W6.2 | **Redis rate limiter** behind the existing `RateLimiter` port (MCP + API), atomic `INCR`+`PEXPIRE` in a Lua script; falls back to the in-process limiter only in local/ci; fails closed (deny) in staging/prod if Redis is down for > 5 s | 06 §10, 14 |
| 4 | W4.3 | **Postmark (email) and Twilio (SMS) senders** behind `NotificationSender`, written against current docs, tested with recorded request shapes; selected by env; the API's production start guard switches to Postmark for sign-in codes | 07, 10, AGENTS §2 |
| 5 | W5.1–5.2 | **Delivery, mock-first**: `DeliveryAdapter` port + deterministic `MockDeliveryAdapter` (quote, create, get, cancel, simulator), `delivery.create` only after capture, dispatch guard (`mpl-{order}-{attempt}`), unknown → lookup, monotonic status mapping, courier cancel → re-dispatch, poller; delivery quotes in `get_fulfillment_options` / `quote_order`; tracking shows stages. Merchant self-delivery (drivers, link, drop-off code) after that if time allows | 05 §3–§6, DLV-001…023 |
| 6 | W6.2 | **Widget bundle trim**: agent-only i18n entry, measure; target ≤ 250 KB raw per widget | DECISIONS-LOG 2026-12-21 |
| 7 | W6.3 | **Host packaging kits** (docs + manifests, no submission): OpenAI app metadata + test prompts, Claude directory kit checklist, privacy-policy draft (`TODO(legal)`), reviewer account via `review` seed profile | 06 §12 |
| 8 | W6.4 | Polish: web tracking page `/o/[id]` on the M5 tracking API, a11y passes, empty/error states | 07 |

## Not in M6 (needs a human or an account; logged)
Live Stripe / Square / Uber / DoorDash / Twilio / Postmark keys (H-items) · passkey MFA enrolment for admins (admin stays
closed outside local/ci until then) · store submission to ChatGPT/Claude directories · production deploy.

## Verification
`pnpm check`, `pnpm test:int`, `pnpm test:mcp`, `pnpm test:invariants` after the integration suite; EC/DLV tests named
by ID; a security review of the money/auth diff at the end; DECISIONS-LOG rows for every deviation.
