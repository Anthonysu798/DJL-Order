# Status — 2026-12-28

**Production work (pull requests 34 to 44).** Everything on the production list that code alone can finish, reviewed twice (security; correctness and money).
- **Orders:** nobody is left with an unanswered order; messages wait out an outage of an hour; two workers at once are safe; late refunds, unknown disputes and a disconnected Stripe account are noticed; a phone call for a waiting order; the courier's own page; dispute reminders.
- **Law and privacy:** a receipt by email with the terms; old addresses, positions and carts are forgotten; a register for privacy incidents; live payments only with final terms; our company's details come from the settings, never from the code.
- **Running it:** error reports, alerts to the person on duty, a sign of life of the worker, a Finance page for staff.
- **Releasing it:** browser tests on every pull request, a nightly load and speed run, deploys from GitHub, `main` protected.
- **Load on a developer's machine:** 50 orders a minute, none lost, also with the worker killed or the database frozen for eight seconds.

**Never run against the real thing:** Fly.io and the deploy workflow, WorkOS, Sentry, Twilio (texts and calls), Postmark, Google Maps, Uber Direct, DoorDash, Square, Deliverect.

**Waits for the owner:** the accounts above, a lawyer and an accountant, native speakers for French and Chinese, and two decisions: may the red-team test list the two new rating routes (pull request 43), and should pickup codes get six digits.

---

## Status of 2026-12-24

**Done:** M1–M10 and every P0 piece that needs no outside account, tested on this machine with mock providers.
- Customers order on the website or through ChatGPT/Claude, in four languages, for pickup or delivery.
- Restaurants sign up, go live, take orders on a tablet, use their own drivers, refund, and download statements.
- Maple staff approve restaurants, work through problems, answer customers, refund with a second person and change fees.

What was found missing on 2026-12-21, and what closed it: `P0-GAPS.md`. Decisions: `specs/DECISIONS-LOG.md`.

**M11 (2026-12-24, `tasks/M11-LAUNCH-PLAN.md`):** everything in the plan is built and tested with practice versions of the outside companies.
- Safety: places open and close by province, city and postal area; food licences; food-safety stops with a second person.
- Group orders with one payer, in the browser and in chat.
- Credits: $5.00 each for an invitation, $3.00 for ten orders, $200.00 a month at most. Two people for every money change.
- Restaurants' own Uber Direct and DoorDash accounts, Square, other tills through Deliverect, and a payouts list.
- Restaurants that joined directly come first when equally good; the rule is on `/help`.

Every new switch is off outside development, and every province starts closed. **Not run against the real thing:** Uber Direct, DoorDash,
Square, Deliverect, Twilio's phone check, one card at two restaurants (Stripe).

Before the first restaurant, the owner needs to:
- apply to Deliverect, Square, Uber Direct and DoorDash (its Canadian sandbox goes through their support), and to Twilio for the phone check (`docs/runbooks/phone-line-check.md`);
- give a second member of staff the finance or admin role: with one person no offer changes and no e-Transfer can be recorded;
- set `MAPLE_API_ORIGIN` on the chat server (group orders in chat), `CREDENTIALS_KEY_HEX` on api and worker (couriers and tills), and a support phone number;
- decide: Deliverect messages carry no time, so our five-minute rule can't apply to them (recommended: accept them; `pos.deliverect` stays off until then);
- confirm: an invitation ends when the friend's first order is under $25.00;
- have the lawyer add to the restaurant contract: the restaurant refunds a failed courier delivery and claims it from the courier company.

**Stripe:** run against a real test sandbox on 2026-12-22 (see below); never with live keys.

**Not run against real services:** Square, Uber Direct, DoorDash, Twilio, Postmark, Google Maps, WorkOS. Each has an
adapter or port tested against a mock. Nothing has run on staging.

**Blocked on people**
| What | Who |
|---|---|
| Accounts and keys for the services above; domain; staging | owner |
| Lawyer review: terms, privacy, refunds (drafts are marked as such) | legal |
| May drop-off addresses and item notes stay after an account deletion? (`docs/runbooks/account-deletion.md`) | privacy counsel |
| Tax model sign-off; Maple's GST/HST number for statements | accountant |
| Native review of fr-CA and zh-Hant | translators |
| Host submissions: org verification, demo video, Claude screenshots (`hosts/README.md`) | owner |
| Model keys for one real run of the ordering tests (`pnpm eval:agents`, costs money) | owner |
| Fly.io and Vercel accounts; approval for a deploy workflow in `.github/` | owner |

**New deploy settings:** `GOOGLE_MAPS_API_KEY` (api, mcp, worker; required outside local); `VAPID_PUBLIC_KEY` (api, worker), `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (worker); `ADMIN_HOST`, `ADMIN_ORIGIN`, `MAPLE_GST_HST_NUMBER`; `TRUSTED_IP_HEADER` and `EDGE_PROXY_SECRET` (required outside local: limits per visitor need them); `PII_KEY_PREVIOUS_HEX` only during a key change. The worker's Stripe key also needs Payment method domains write.

**Needs an account first:** Square sync, Uber Direct and DoorDash, reviewer password sign-in, list of connected assistants
(EC-203), support by email.

**Built 2026-12-22:** the "small, not built" list (page-speed check, passkeys, staff sign-in reset, waitlist, dish-name translations,
category rename and time windows, photos in reports, Maple's GST number, personal-data key change) and a new design for every page
(`docs/DESIGN.md`).

**Then:** checkout and tracking links show the order in under 1.9 s and 1.5 s on a slow phone (target 2.0 s, 07 §6), and people can take
their email off the waitlist (`/waitlist/leave`).

**Also 2026-12-22:** real Google address lookup, time zones by town, menu upload from a spreadsheet (CAT-015), and order updates in the
browser (off until the switch `notify.web_push` is on and the VAPID keys are set).

**Claude desktop trial (2026-12-22):** search, cart, pickup and courier delivery work through `claude-local.mjs` with test payments
(`README.md`).

**Stripe sandbox trial (2026-12-22):** `scripts/demo.sh start` uses the "DJL Order" sandbox when `.env.stripe` holds its test keys.
Pho Linh Spadina is connected; the other sample restaurants are not, so only its checkout works in that mode. Tried by hand: pay,
decline, bank verification passed and failed, accept, reject, partial and full refund, and (2026-12-23) a disputed charge, won and still open.
Not tried: wallets (they need a public HTTPS address), Klarna, payouts (the test balance is still pending).
Still open:
- Owner: give the worker's key **Charges and Refunds: Read ("In your account")**; the daily fee check is refused without it.

**Disputes (2026-12-23):** owners get an email with the bank's last day, Finance lists the disputed orders, and each has a record to
print for the bank. A case closes itself when the bank sides with the restaurant.

**New look (2026-12-23):** every page, the staff console and the chat widgets (`docs/DESIGN.md`). Sign-in is one light page beside a
photo of a real kitchen (`docs/PHOTOS.md`), and the main button is one solid colour everywhere.

**Ordering tests for the assistants (2026-12-23):** 47 conversations against the real MCP server (`packages/testing/evals`). The scoring is
tested; no model has been run yet.

**Deployment files (2026-12-23):** images, Fly and Vercel settings, readiness checks, `pnpm smoke` and `docs/runbooks/deploy.md`. Built and
run here in containers. Nothing has been deployed.

**Paying from a chat with a saved card (2026-12-23):** built and run in the Stripe sandbox: save, pay, accept, refuse, part refund, declined.
Tried with a stand-in sign-in and a stand-in chat, not inside Claude or ChatGPT. Off in production. To turn it on: `docs/runbooks/saved-card-payments.md`.
The whole customer site has one plain look; only the dashboard, onboarding and staff console keep the gradient. One light theme everywhere, black buttons (`docs/DESIGN.md`).

**Also open:**
- Legal: Google's terms on kept positions and "inside the zone" answers (DECISIONS-LOG, Maps).
- Try order updates in Firefox and Edge: their push addresses are assumed, not confirmed.
- `pnpm test:speed` is not in CI: changing `.github/` needs a person's approval.
- Legal: wording of the waitlist email under CASL.
- Report photos sit encrypted in the database until there is object storage.

**Restaurants page (2026-12-24):** `/restaurants`, built one to one from the owner's design (07 UX-001b). Before launch:
- Owner confirms "opens first in Toronto", "No commission, ever", no monthly or setup fee, and the 20% to 30% that marketplaces list
  (Uber Eats 20/25/30%, DoorDash 20/25/29% on their Canadian pricing pages, December 2026).
- Owner decides on the assistants' marks (`landing/assistants.ts`, `MARKS`): OpenAI asks for its name, not its logo. Terms of the two
  21st.dev designs it started from.
- `PUBLIC_WEB_URL` (web) once there is a domain; then Search Console and Bing. Staging needs `X-Robots-Tag: noindex` or a login.
- Native readers for the 28 drafted languages and the page's fr-CA and zh-Hant.
