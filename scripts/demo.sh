#!/bin/bash
# Runs DJL Order on this computer apart from any editor or app, so quitting Claude doesn't stop it: demo.sh start | stop | status
# Local test data only. Payments are the built-in test ones, or a Stripe sandbox once .env.stripe holds its test keys.
# Logs and process ids are in .demo/ (not committed).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/node@24/bin:$PATH" NEXT_TELEMETRY_DISABLED=1
export DATABASE_URL="${DATABASE_URL:-postgres://maple:maple@localhost:54320/maple}" MOCK_COURIER_STEP_SECONDS="${MOCK_COURIER_STEP_SECONDS:-20}"
export WORKER_DATABASE_URL="${WORKER_DATABASE_URL:-$DATABASE_URL}" # the worker reads its own setting; keep both on one database
mkdir -p .demo

alive() { [ -f ".demo/$1.pid" ] && kill -0 "$(cat ".demo/$1.pid")" 2>/dev/null; }

run() { # name, folder, command…
  local name=$1 dir=$2; shift 2
  if alive "$name"; then echo "$name is already running"; return; fi
  set -m # its own process group: it outlives this script, and stop ends all of it
  (cd "$dir" && exec nohup "$@") >".demo/$name.log" 2>&1 </dev/null &
  echo $! >".demo/$name.pid"
  set +m
}

ready() { # name, address
  for _ in $(seq 1 60); do
    if curl -sf -o /dev/null --max-time 10 "$2"; then echo "$1 is ready"; return; fi
    alive "$1" || break
    sleep 1
  done
  echo "$1 did not start. See .demo/$1.log"; return 1
}

key() { [ -f .env.stripe ] && sed -n "s/^$1=//p" .env.stripe | tail -1 | tr -d "\"' \t\r" || true; }

# Each server gets only its own key (specs/04 §1). Nothing here prints a key.
use_stripe() {
  if [ "${DEMO_PAYMENTS:-}" = mock ]; then echo "Payments: built-in test payments (DEMO_PAYMENTS=mock)"; return 1; fi # for the browser tests
  API_KEY=$(key STRIPE_RK_API) WORKER_KEY=$(key STRIPE_RK_WORKER) PAGE_KEY=$(key STRIPE_PUBLISHABLE_KEY)
  if [ -z "$API_KEY$WORKER_KEY$PAGE_KEY" ]; then echo "Payments: built-in test payments (.env.stripe has no keys)"; return 1; fi
  case "$API_KEY" in rk_test_*) ;; *) echo "STRIPE_RK_API in .env.stripe must start with rk_test_"; exit 1 ;; esac
  case "$WORKER_KEY" in rk_test_*) ;; *) echo "STRIPE_RK_WORKER in .env.stripe must start with rk_test_"; exit 1 ;; esac
  case "$PAGE_KEY" in pk_test_*) ;; *) echo "STRIPE_PUBLISHABLE_KEY in .env.stripe must start with pk_test_"; exit 1 ;; esac
  # The command-line tool signs what it forwards with one secret per sign-in, for both kinds of event.
  HOOK_SECRET=$(stripe listen --project-name "$STRIPE_PROJECT" --print-secret 2>/dev/null | grep -o 'whsec_[A-Za-z0-9]*' | head -1 || true)
  if [ -z "$HOOK_SECRET" ]; then echo "Sign in to the Stripe sandbox first: stripe login --project-name $STRIPE_PROJECT"; exit 1; fi
  echo "Payments: Stripe sandbox"
}

listen() { # name, then the options of stripe listen. The tool prints its secret, so the log hides it.
  local name=$1; shift
  run "$name" . bash -c 'stripe listen "$@" 2>&1 | sed -lE "s/whsec_[A-Za-z0-9]+/whsec_…/g"' listen --project-name "$STRIPE_PROJECT" "$@"
}

STRIPE_PROJECT=djl-order
ORDER_EVENTS=checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired,payment_intent.amount_capturable_updated,payment_intent.canceled,payment_intent.payment_failed,payment_intent.succeeded,refund.created,refund.updated,refund.failed,account.application.deauthorized,charge.dispute.created,charge.dispute.updated,charge.dispute.closed,payout.created,payout.updated,payout.paid,payout.failed,payout.canceled
ACCOUNT_EVENTS='v2.core.account[configuration.merchant].capability_status_updated,v2.core.account[requirements].updated'
ALL="web worker mcp api stripe-orders stripe-accounts"

case "${1:-}" in
  start)
    export MAPLE_ENV="${MAPLE_ENV:-local}" # the servers take the public development keys only when told they are local
    if use_stripe; then STRIPE=1; else STRIPE=; fi
    if ! docker compose up -d --no-recreate postgres mailpit >/dev/null 2>&1; then echo "Start Docker, then try again."; exit 1; fi
    if [ -n "$STRIPE" ]; then
      export PAYMENTS_ADAPTER=stripe STRIPE_PUBLISHABLE_KEY="$PAGE_KEY"
      (export STRIPE_RK_API="$API_KEY" STRIPE_WEBHOOK_SECRET="$HOOK_SECRET" STRIPE_V2_WEBHOOK_SECRET="$HOOK_SECRET"; run api apps/api node src/main.ts)
      (export STRIPE_RK_API="$API_KEY"; run mcp apps/mcp node src/main.ts)
      (export STRIPE_RK_WORKER="$WORKER_KEY"; run worker apps/worker node src/main.ts)
    else
      run api apps/api node src/main.ts
      run mcp apps/mcp node src/main.ts
      run worker apps/worker node src/main.ts
    fi
    run web apps/web node node_modules/next/dist/bin/next dev --port 3000
    ready api http://localhost:4000/healthz
    if [ -n "$STRIPE" ]; then
      listen stripe-orders --events "$ORDER_EVENTS" --events-from @accounts --forward-to localhost:4000/v1/webhooks/stripe
      listen stripe-accounts --events "$ACCOUNT_EVENTS" --forward-to localhost:4000/v1/webhooks/stripe-v2
    fi
    ready mcp http://localhost:4100/healthz
    ready web http://localhost:3000/
    alive worker && echo "worker is ready" ;;
  stop)
    for name in $ALL; do
      if alive "$name"; then kill -- "-$(cat ".demo/$name.pid")"; echo "$name stopped"; fi
      rm -f ".demo/$name.pid"
    done ;;
  status) for name in $ALL; do if alive "$name"; then echo "$name: running"; elif [ "${name#stripe-}" = "$name" ]; then echo "$name: stopped"; fi; done ;;
  *) echo "Usage: scripts/demo.sh start | stop | status"; exit 1 ;;
esac
