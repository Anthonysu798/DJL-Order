# A key or secret leaked (EC-224, OPS-R07)

Leaked means it was seen anywhere outside the secret manager: a log, a commit, a chat, a screenshot. Treat "maybe" as yes.
Replace first, investigate second. Never paste the value anywhere, not even to compare it.

| Secret | Replace it | What breaks meanwhile |
|---|---|---|
| `STRIPE_RK_API`, `STRIPE_RK_WORKER`, `STRIPE_RK_RECONCILE` | Stripe Dashboard -> API keys -> roll that key, expire the old one **now** | Checkout, or captures and refunds, until the deploy. They queue and catch up |
| `STRIPE_WEBHOOK_SECRET`, `STRIPE_V2_WEBHOOK_SECRET` | Roll the secret on that destination, keep the old one for up to 24 h; deploy within it | Nothing. If late, the 2-minute check still creates orders |
| `AUTH_PEPPER_HEX` | New random value, same in every service that reads it | Everyone is signed out; open carts, checkout links and tracking links stop working |
| `EDGE_PROXY_SECRET` | New random value in the api and in Vercel, then deploy both | Between the two deploys all website visitors share one limit |
| `PII_KEY_HEX` | **Don't just swap it:** stored phones and addresses can't be read without the old key. Follow the steps below | Nothing, while both keys are set |
| `CREDENTIALS_KEY_HEX` (restaurants' courier and POS keys) | New value in api and worker, the old one as `CREDENTIALS_KEY_PREVIOUS_HEX`. The keys it sealed count as leaked too: ask every connected restaurant to make new ones at the company and enter them in Settings; that seals them with the new key. Then remove the old one | Nothing, while both keys are set |
| `DATABASE_URL`, `ADMIN_DATABASE_URL`, `MIGRATION_DATABASE_URL` | New password for that login role, then end its old connections | Seconds during the deploy |
| Twilio, Postmark, Square, Deliverect, Uber, DoorDash, Google, WorkOS | Their dashboard: new key, deploy, delete the old one | That channel only |

## Steps
1. Note the time and where it was seen. Open an incident (specs/10 section 5); two people from here on.
2. A Stripe key: turn off `payments.new_checkouts` at `/admin/switches` if you can't replace it within minutes.
3. Replace it (table above), deploy, and check a test order goes through.
4. **Look at how it was used** since the leak, in the provider's own request log:
   - Stripe: Developers -> Logs, filtered by that key. Look for refunds, new accounts, payout or bank changes, other IPs.
   - Database: connections and queries from addresses that aren't ours; `audit_log` for changes nobody made.
   - Twilio, Postmark: messages we didn't send.
5. Anything you can't explain, or customer data was reachable: it is a breach. Follow specs/10 section 5 (risk of harm,
   Privacy Commissioner, Quebec's CAI, the register) and call counsel the same day.
6. **Remove the copies:** the log lines at the log provider, error reports, the chat message, CI output. A commit stays public
   even after a force-push, so replacing the key is what counts.
7. Find out how it got there. The logger hides known secret shapes (`packages/observability`): add the missing shape and a
   red-team test (specs/14) so it can't happen the same way again.

## PII_KEY_HEX
The key decrypts phone numbers and addresses. On its own it is useless without the database. Restrict database access first
(new passwords), then move everything to a new key. Two people, and first on a restored copy (operations.md, "Restore").

1. Make a key: `openssl rand -hex 32`. In api, mcp and worker set `PII_KEY_HEX` to it and `PII_KEY_PREVIOUS_HEX` to the old
   one, and deploy all three. From here new details are written with the new key and old ones still open.
2. Count: `pnpm --filter @maple/app-worker rekey --check`, with both keys and `MIGRATION_DATABASE_URL` (the table owner) set.
3. Run it without `--check`. It works in small steps while orders come in, and can be stopped and started again.
4. Count again. It must say everything is on the new key. "Unreadable" means neither key opens a value: stop and find out why.
5. Take `PII_KEY_PREVIOUS_HEX` out everywhere, deploy, and place a test delivery order.
6. Backups made before step 3 still need the old key. Keep it, sealed, only until the last of them has expired, then destroy it.

Saved quotes are written once and stay so: the command lifts that guard for its own transaction, for the ciphertext only.

**Done when:** the old value is refused, a test order works, usage since the leak is explained, copies are gone, and the
incident says how it leaked.
