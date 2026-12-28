#!/usr/bin/env bash
# pnpm test:load [--per-minute=50] [--seconds=60] [--searchers=10] [--chaos] — starts an api and a worker of its own on DATABASE_URL (a
# local database, migrated and seeded), then lets orders.ts order from them. --chaos kills the worker without warning every 15 seconds.
set -euo pipefail
cd "$(dirname "$0")/../../.."
case "${DATABASE_URL:-}" in *@localhost:*|*@127.0.0.1:*) ;; *) echo "Set DATABASE_URL to a local, seeded database"; exit 1 ;; esac
LOGS="$(mktemp -d "${TMPDIR:-/tmp}/djl-load-XXXXXX")"
# The practice bank numbers its payments from 1: one bank per database, or a second run would hand out numbers that exist.
export MOCK_PAYMENTS_DIR="${TMPDIR:-/tmp}/djl-load-bank-$(printf '%s' "${DATABASE_URL##*@}" | tr -c 'A-Za-z0-9' '-')"
export MAPLE_ENV=ci API_PORT="${LOAD_API_PORT:-4390}" WORKER_DATABASE_URL="$DATABASE_URL" WEB_ORIGINS=http://localhost:3000 WEB_PUBLIC_ORIGIN=http://localhost:3000
mkdir -p "$MOCK_PAYMENTS_DIR"

API="" WORKER="" KILLER=""
start_worker() { (cd apps/worker && exec node src/main.ts) >>"$LOGS/worker.log" 2>&1 & WORKER=$!; echo "$WORKER" >"$LOGS/worker.pid"; }
stop() {
  if [ -n "$KILLER" ]; then kill "$KILLER" 2>/dev/null || true; wait "$KILLER" 2>/dev/null || true; fi
  kill "$API" "$(cat "$LOGS/worker.pid" 2>/dev/null)" 2>/dev/null || true
}
trap stop EXIT

(cd apps/api && exec node src/main.ts) >"$LOGS/api.log" 2>&1 & API=$!
start_worker
for try in $(seq 1 60); do
  if curl -sf -o /dev/null "http://127.0.0.1:$API_PORT/readyz"; then break; fi
  if [ "$try" = 60 ]; then echo "the api did not start"; tail -n 40 "$LOGS/api.log"; exit 1; fi
  sleep 0.5
done
if [[ " $* " == *" --chaos "* ]]; then
  (while sleep 15; do kill -9 "$(cat "$LOGS/worker.pid")" 2>/dev/null || true; echo killed >>"$LOGS/kills"; start_worker; done) & KILLER=$!
fi

code=0
LOAD_API_URL="http://127.0.0.1:$API_PORT" node packages/testing/load/orders.ts "$@" || code=$?
if [ -f "$LOGS/kills" ]; then echo "  the worker was killed $(wc -l <"$LOGS/kills" | tr -d ' ') times"; fi
[ "$code" = 0 ] || echo "  logs in $LOGS"
exit "$code"
