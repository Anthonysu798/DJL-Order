# Deploying (specs/13 §4 and §5)

Three servers on Fly.io (`infra/fly/*.toml`, one recipe in `infra/Dockerfile`), the website on Vercel (`apps/web`,
`apps/web/vercel.json`). Nobody deploys to production without the owner's yes. The steps under "A release" also run by
themselves from GitHub (`.github/workflows/deploy.yml`) once this is set up:

- **GitHub environments** `staging` and `production` (Settings -> Environments). Limit both to the branch `main`, and give `production` a reviewer. Each holds the secret `FLY_API_TOKEN` (never as a
  repository secret: any branch could read it there) and the variables
  `FLY_APP_API`, `FLY_APP_MCP`, `FLY_APP_WORKER`, `FLY_APP_MIGRATE`, `SMOKE_WEB`, `SMOKE_API` and `SMOKE_MCP`. Give `production` a required reviewer.
- **Staging** follows `main` after its checks pass, once the repository variable `DEPLOY_STAGING` is `on`.
- **Production:** Actions -> deploy -> Run workflow -> production, then the reviewer says yes.

## Once per environment
1. **Database** (Postgres 16 with PostGIS). Three logins: one that owns the tables (migrations only), one in the group
   `app_rw` (api, mcp), one in `app_system` (worker, staff console). The first migration run creates the groups.
   Each server checks its login at start (RT-021). On a superuser, the tables' owner or a login of the wrong group the api and mcp
   answer "not ready" and the worker runs no job; the log says `database.login_refused` with the reason.
2. **Fly apps:** `maple-api`, `maple-mcp`, `maple-worker`, and `maple-migrate`, which only ever holds
   `MIGRATION_DATABASE_URL`. Staging uses its own four apps, database and Stripe sandbox: pass their names with `--app`.
3. **Settings:** `fly secrets import --app <app>` reads them from the keyboard, so they stay out of the shell history. A server that
   misses one it needs stops at once and names it.

   | Where | Needed |
   |---|---|
   | api, mcp, worker | `MAPLE_ENV` (`staging` or `production`), `AUTH_PEPPER_HEX`, `PII_KEY_HEX`, `GOOGLE_MAPS_API_KEY`, `STRIPE_PUBLISHABLE_KEY`, `WEB_PUBLIC_ORIGIN`. The pepper and the PII key are the same in all three |
   | api, worker | `CREDENTIALS_KEY_HEX`: the same in both, never in mcp. Without it no restaurant can connect a courier or POS account |
   | api, mcp | `DATABASE_URL` (the `app_rw` login), `STRIPE_RK_API` |
   | api | `EDGE_PROXY_SECRET`, `WEB_ORIGINS`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_V2_WEBHOOK_SECRET`; `ADMIN_DATABASE_URL` (an `app_system` login) and `ADMIN_ORIGIN`, for the staff console and for a restaurant's own food-safety stop, which fails without them, and for restaurants' own courier accounts; `VAPID_PUBLIC_KEY`; for connected accounts `WORKOS_API_KEY` and `OAUTH_ISSUER` (`connect-assistants.md`); optionally `ADMIN_IP_ALLOWLIST` (addresses and CIDR blocks that may reach the staff API, `admin-mfa.md`) |
   | mcp | `MCP_PUBLIC_URL`; for connected accounts `OAUTH_ISSUER`, `OAUTH_JWKS_URL`, `OAUTH_AUTHORIZATION_ENDPOINT`, `OAUTH_TOKEN_ENDPOINT` (all four or none; without them guests can still order); `MAPLE_API_ORIGIN` (the api's address, for group orders from chats: without it, or while the api has no `ADMIN_DATABASE_URL`, none starts); for saved cards in chats `SAVED_PAY_CLAUDE_CLIENT_IDS`, `SAVED_PAY_CHATGPT_CLIENT_IDS` (`saved-card-payments.md`, also the Stripe permissions) |
   | worker | `WORKER_DATABASE_URL` (the `app_system` login), `STRIPE_RK_WORKER`, `POSTMARK_SERVER_TOKEN`, `POSTMARK_FROM`; in production `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS`, `SUPPORT_EMAIL` (the foot of every email); Twilio (without it restaurants get their alerts by email), `VAPID_*` |
   | api, for Deliverect | `DELIVERECT_ENVIRONMENT`, `DELIVERECT_WEBHOOK_BASE_URL`, `DELIVERECT_WEBHOOK_SECRET` (below) |
   | worker, for Deliverect | `DELIVERECT_ENVIRONMENT`, `DELIVERECT_CHANNEL_NAME`, `DELIVERECT_CLIENT_ID`, `DELIVERECT_CLIENT_SECRET` |
   | Vercel | `MAPLE_API_ORIGIN`, `EDGE_PROXY_SECRET` (the same value as the api), `PUBLIC_WEB_URL` (https, the address people visit; without it the sitemap is empty), `ADMIN_HOST`, `SUPPORT_EMAIL`, `PRIVACY_EMAIL`, `COMPANY_LEGAL_NAME`, `COMPANY_ADDRESS` |

4. **Staging only, the test kitchen and the reviewers' account:** `MAPLE_ENV=staging SEED_STAGING_HOST=<database host> MIGRATION_DATABASE_URL=… pnpm db:seed --profile=review`.
   It gives nobody a staff role: make the first ADMIN as in `admin-mfa.md`.
5. **Vercel project:** root directory `apps/web`. Previews point at the staging api, never at production.

## Deliverect
- **Production** needs `DELIVERECT_WEBHOOK_SECRET`, made in our Deliverect partner account after certification; the api doesn't start without it.
- **Staging has no secret at Deliverect:** it signs with an id that is in the message, so anybody could write one. Without the
  secret the api listens only to restaurants marked `review_only`. Never mark a real restaurant that way to get it working.
- Keep `pos.deliverect` off at `/admin/switches` until the owner has decided about messages that carry no time (DECISIONS-LOG 2026-12-24).

## The visitor's address
Limits on searches, sign-ups and codes count per visitor. Calls through the website reach the api from Vercel, so the website
adds the address it saw and `EDGE_PROXY_SECRET`; the api believes the address only with that secret beside it. Direct calls
count by `fly-client-ip`, which Fly writes itself. **Behind Cloudflare** use `cf-connecting-ip` only once nothing but Cloudflare can
reach the app, because anyone else could write that header.

## A release
Commit on `main`, checks green, already on staging. Not on Friday after 16:00, at weekends or at meal times (specs/13 §5.3).
Run from the repository root, first for staging, then for production.

```bash
fly deploy . --config infra/fly/api.toml --dockerfile infra/Dockerfile --build-arg GIT_SHA=$(git rev-parse HEAD) --build-only --push --image-label $(git rev-parse HEAD)
```
Migrations, with the image just built (its start command is Node, so the file to run follows the image name):
```bash
fly machine run registry.fly.io/maple-api:$(git rev-parse HEAD) /app/packages/db/src/migrate/cli.ts --app maple-migrate --region yyz --rm --restart no
```
Read `fly logs --app maple-migrate` before going on: it must say "Migrations applied". It gives up after 5 seconds behind a
lock; run it again. Then the servers, api first:
```bash
fly deploy . --config infra/fly/api.toml --image registry.fly.io/maple-api:$(git rev-parse HEAD)
```
```bash
fly deploy . --config infra/fly/mcp.toml --dockerfile infra/Dockerfile --build-arg GIT_SHA=$(git rev-parse HEAD)
```
```bash
fly deploy . --config infra/fly/worker.toml --dockerfile infra/Dockerfile --build-arg GIT_SHA=$(git rev-parse HEAD)
```
A new server gets visitors only once `/readyz` says yes: the database answers and has the newest migration that build knows.
The first time, give each app two machines (`fly scale count 2 --app <app>`). Then promote the website in Vercel and check:
```bash
SMOKE_WEB=https://www.example.ca SMOKE_API=https://api.example.ca SMOKE_MCP=https://mcp.example.ca/mcp SMOKE_SHA=$(git rev-parse HEAD) pnpm smoke
```
It only reads, so it is safe on production.

## The first release with places, stops and licences (migrations 0053 to 0056)
Migration 0053 locks stores, carts, orders and checkouts and rewrites the store rows, and from then on a store without a checked
licence, or in a place nobody opened, gets no orders. So once per environment, in this order, outside opening hours:

1. **Orders off:** `orders.new` and `payments.new_checkouts` off at `/admin/switches`. Wait until `/admin/live` shows no order under way
   and 30 minutes have passed since the switch, so no payment page is still open.
2. **Migrate**, as above. Behind a lock it gives up after 5 seconds and changes nothing: find what is still running, then run it
   again. Then the servers and the website.
3. **Open the provinces** at `/admin/areas`: an ADMIN ticks each province's checklist (`specs/09` §3.4) and opens it. Every province is
   closed until then, so in the minutes between, owners of live stores can get an email that their place is closed. There is
   no second email when it opens: tell them, or keep the worker stopped until the provinces are open.
4. **Licences:** each owner sends the food licence, and insurance if their own drivers deliver, under Settings. They get an email that
   says so within 5 minutes of the worker starting. Someone else on staff checks it on the store's page. Every live store must show
   its licence as valid, and none may show "not getting any orders".
5. **Orders on:** both switches on again. Place one test order.

## Going back
- **A server:** `fly deploy` with `--image` and the label of the last good commit. **The website:** Instant Rollback in Vercel.
- **Migrations are never undone.** Each one works with the version before it (0053 too, but the old version doesn't look at places, licences or stops), and `/readyz` accepts a newer database.
- **Faster than any deploy:** turn the capability off at `/admin/switches`.

Checked against docs.fly.io/reference/configuration, docs.fly.io/flyctl/cmd/fly_machine_run, vercel.com/docs/project-configuration/vercel-json and
vercel.com/docs/headers/request-headers on 2026-12-23. Nothing has been deployed yet, so expect to correct this page the first time.
