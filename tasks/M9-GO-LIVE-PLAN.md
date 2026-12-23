# M9 plan — finish P0: go-live, admin, consumer web

Stands in for plan mode (CLAUDE.md: domain 01, payments 04). Written 2026-12-21 after the user asked to fix the
store-in-review notice "and finish everything". An audit of `tasks/PLAN.md` against the code found these P0 pieces unbuilt.

| # | WP | What | Specs |
|---|---|---|---|
| 1 | W4.3 | Store notices reach the owner by email (`merchant.notify` channel EMAIL): in review, live, changes requested, rejected. `notify.send` payload typed so a non-order notice cannot be queued again | 08 §3, §6 |
| 2 | W1.3 | Team invite emails: address encrypted on the invite until sent, then erased; caps per address | 08 §2 |
| 3 | W1.3 | Store phone verification (SMS code) and the practice order ("Send me a test order") as recorded LIVE facts | 08 §3, 09 §2 |
| 4 | W3.5 | Admin store review: checklist, manual ticks, approve with co-sign (`approval_requests` STORE_LIVE), request changes, reject, pause / resume / suspend | 09 §2, ADM-004 |
| 5 | W3.5 | Kill switches: list, set (OPS only OFF), impact preview, audit, alert | 09 §3, ADM-005…009 |
| 6 | ADM-001 | Admin MFA: TOTP enrolment and check issue the ADMIN session (passkeys stay the preferred follow-up) | 09 §1 |
| 7 | W5.4 | Admin pages `/admin`: review queue, exceptions, switches | 09 |
| 8 | W3.4 | Consumer pages: `/`, `/s/[slug]`, item sheet, `/cart` → checkout | 07 |
| 9 | W6.4 | Playwright on the new flows, axe, dark mode, security review, docs | 12 §8 |

All nine are built and tested (2026-12-21); decisions are in `specs/DECISIONS-LOG.md`, state in `tasks/STATUS.md`.

Needs an outside account, so built behind ports or left out: live Stripe / Square / Uber / DoorDash / Twilio / Postmark /
Google / WorkOS keys, staging deploy, agent evals against real hosts, directory submissions.
