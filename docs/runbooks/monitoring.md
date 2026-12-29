# Knowing when something breaks (specs/13 section 6)

## Set up once per environment
1. **Errors.** Make a project at a service that speaks Sentry's protocol and put its address in `SENTRY_DSN` for api, mcp, worker and
   web. Every error line of the log goes there, already without personal details; the same one once a minute.
2. **Who is on duty.** `DUTY_EMAILS` and `DUTY_PHONES` on the worker. They hear of every P0 and P1 problem within 30 seconds, again
   when nobody has taken it in time, and of background steps that gave up. Without them the ADMINs get the emails.
   Change them when the shift changes: `fly secrets import --app maple-worker`.
3. **From outside.** An uptime service that asks every minute and calls a phone:

   | Address | Good answer | What a bad one means |
   |---|---|---|
   | `https://www.<domain>/` | 200 | the website |
   | `https://api.<domain>/readyz` | 200 | the api or the database |
   | `https://api.<domain>/healthz/worker` | 200 | **the worker stands still: cards are held and no order is created** |
   | `https://mcp.<domain>/readyz` | 200 | ordering from ChatGPT and Claude |

   The duty alerts come from the worker, so only this last line of defence can tell you that the worker itself is down.
4. **Try it.** Stop the worker on staging: the uptime service has to call within 5 minutes.

## When it rings
- **Worker late:** `fly status --app maple-worker`, then its log for `database.login_refused` or `job.failed`. Restart it. Orders that were
  paid meanwhile appear by themselves (`reconcile.checkouts`, every 2 minutes).
- **"Background steps gave up":** the log's `outbox.settled` with `DEAD` names the kind. Emails and texts: look at the provider.
- **"Check INV-… failed":** a bug. Turn off what causes it at `/admin/switches` before you repair data.
