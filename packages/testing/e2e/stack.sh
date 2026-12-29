#!/usr/bin/env bash
# Starts everything the browser tests need, on an empty database, and waits until it answers: api :4000, mcp :4100, worker and the
# website :3000, with practice payments and couriers. Used by CI; on your own machine `scripts/demo.sh start` does the same.
# Needs DATABASE_URL (local only) and Mailpit at MAILPIT_URL. Logs go to $LOGS.
set -euo pipefail
cd "$(dirname "$0")/../../.."
LOGS="${LOGS:-.e2e-logs}"
mkdir -p "$LOGS"
export MAPLE_ENV=ci NEXT_TELEMETRY_DISABLED=1 MOCK_COURIER_STEP_SECONDS=20 MOCK_PAYMENTS_DIR="${MOCK_PAYMENTS_DIR:-$PWD/$LOGS/payments}"
export WORKER_DATABASE_URL="${WORKER_DATABASE_URL:-$DATABASE_URL}" WEB_ORIGINS=http://localhost:3000 WEB_PUBLIC_ORIGIN=http://localhost:3000 ADMIN_ORIGIN=http://localhost:3000
mkdir -p "$MOCK_PAYMENTS_DIR"

pnpm db:migrate >"$LOGS/db.log" 2>&1 && pnpm db:seed >>"$LOGS/db.log" 2>&1 || { cat "$LOGS/db.log"; exit 1; }
# Placeholder till settings, for the api alone: they only make the settings page offer Square and Deliverect. Nothing is called.
(cd apps/api && SQUARE_APP_ID=sandbox-sq0idb-not-a-real-app SQUARE_WEBHOOK_SIGNATURE_KEY=not-a-real-key-0000 SQUARE_WEBHOOK_URL=https://api.example.test/square \
  DELIVERECT_WEBHOOK_BASE_URL=https://api.example.test nohup node src/main.ts >"$OLDPWD/$LOGS/api.log" 2>&1 &)
(cd apps/mcp && nohup node src/main.ts >"$OLDPWD/$LOGS/mcp.log" 2>&1 &)
(cd apps/worker && WORKER_HEALTH_PORT=4270 nohup node src/main.ts >"$OLDPWD/$LOGS/worker.log" 2>&1 &)
(cd apps/web && nohup node node_modules/next/dist/bin/next dev --port 3000 >"$OLDPWD/$LOGS/web.log" 2>&1 &)

for url in http://localhost:4000/readyz http://localhost:4100/healthz http://localhost:4270/healthz http://localhost:3000/ http://localhost:3000/m http://localhost:3000/s/boba-lab-king; do
  for try in $(seq 1 90); do
    if curl -sf -o /dev/null --max-time 60 "$url"; then echo "ready: $url"; continue 2; fi
    sleep 1
  done
  echo "did not start: $url"; tail -n 40 "$LOGS"/*.log; exit 1
done
