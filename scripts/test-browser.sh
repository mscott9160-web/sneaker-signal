#!/usr/bin/env bash
# Runs the browser tests in e2e/ against the LOCAL Supabase stack. Used by CI and by developers.
#
#   npx supabase start            # once, with the edge runtime (functions) included
#   bash scripts/test-browser.sh  # or name tests: bash scripts/test-browser.sh e2e/release-desk.cjs
#
# It starts the local functions and the site on 127.0.0.1:5317, refuses to run if the site is not
# using the local database, and stops what it started. Needs Google Chrome (or CHROME_PATH).
set -euo pipefail
set -m # each background job gets its own process group, so it can be stopped with its children
cd "$(dirname "$0")/.."

port=5317
site="http://127.0.0.1:$port"
work=$(mktemp -d)
pids=()

stop() {
  local pid=$1
  if [[ -r /proc/$pid/winpid ]] && command -v taskkill > /dev/null; then
    taskkill //PID "$(cat "/proc/$pid/winpid")" //T //F > /dev/null 2>&1 || true # Git Bash on Windows
  else
    kill -TERM -- "-$pid" 2> /dev/null || kill "$pid" 2> /dev/null || true
  fi
}
cleanup() {
  for pid in "${pids[@]}"; do stop "$pid"; done
  rm -rf "$work"
}
trap cleanup EXIT

# Local keys only. They are passed by environment and never printed.
status=$(npx --yes supabase@3.6.0 status -o env 2> /dev/null)
value() { sed -n "s/^$1=\"\(.*\)\"/\1/p" <<< "$status"; }
LOCAL_SUPABASE_URL=$(value API_URL)
LOCAL_SUPABASE_ANON_KEY=$(value ANON_KEY)
[[ "$LOCAL_SUPABASE_URL" =~ ^http://127\.0\.0\.1:[0-9]+$ && -n "$LOCAL_SUPABASE_ANON_KEY" ]] || {
  echo "The local Supabase stack is not running."
  exit 1
}
export LOCAL_SUPABASE_URL LOCAL_SUPABASE_ANON_KEY SITE_URL="$site"
if curl -s -o /dev/null "$site"; then
  echo "Port $port is already in use."
  exit 1
fi

# Local test settings for the functions. DRY_RUN stays on: nothing here can send email.
cat > "$work/functions.env" << ENV
APP_URL=$site
DELETE_ACCOUNT_ORIGINS=$site
DRY_RUN=true
REMINDER_FUNCTION_SECRET=local-test-only
ENV
npx --yes supabase@3.6.0 functions serve --no-verify-jwt --env-file "$work/functions.env" > "$work/functions.log" 2>&1 &
pids+=($!)
for _ in $(seq 90); do grep -q "Serving functions" "$work/functions.log" && break; sleep 1; done
grep -q "Serving functions" "$work/functions.log" || {
  echo "The local functions did not start:"
  tail -20 "$work/functions.log"
  exit 1
}
for _ in $(seq 30); do
  code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$LOCAL_SUPABASE_URL/functions/v1/unsubscribe" \
    -H "Content-Type: application/json" -d '{"token":"not-a-token"}' || true)
  [[ "$code" == 400 ]] && break
  sleep 1
done

start_site() {
  VITE_SUPABASE_URL="$LOCAL_SUPABASE_URL" VITE_SUPABASE_ANON_KEY="$LOCAL_SUPABASE_ANON_KEY" \
    VITE_REMINDERS_LIVE="$1" node node_modules/vite/bin/vite.js --port $port --strictPort \
    --host 127.0.0.1 > "$work/site.log" 2>&1 < /dev/null &
  site_pid=$!
  pids+=("$site_pid")
  for _ in $(seq 60); do curl -sf -o /dev/null "$site/" && break; sleep 1; done
  local client
  client=$(curl -s "$site/src/supabase-client.ts")
  if ! grep -q "$LOCAL_SUPABASE_URL" <<< "$client" || grep -q "supabase.co" <<< "$client"; then
    echo "The site is not using the local database. Stopping."
    exit 1
  fi
}
stop_site() { stop "$site_pid"; for _ in $(seq 20); do curl -s -o /dev/null "$site" || break; sleep 1; done; }

failed=0
run_tests() {
  for test in "$@"; do
    echo "== $test"
    if node "$test" > "$work/out.txt" 2>&1 && ! grep -q "^FAIL" "$work/out.txt"; then
      echo "   $(grep -c '^PASS' "$work/out.txt") checks passed"
    else
      grep -v "^PASS" "$work/out.txt" | sed 's/^/   /'
      failed=1
    fi
  done
}

# The email question appears only when reminders are live, so those tests get their own site.
quiet=(e2e/save-signed-in.cjs e2e/email-off.cjs e2e/delete-account.cjs e2e/release-desk.cjs e2e/release-desk-many.cjs)
live=(e2e/email-opt-in.cjs)
if (($#)); then
  chosen_quiet=() chosen_live=()
  for test in "$@"; do
    [[ " ${live[*]} " == *" $test "* ]] && chosen_live+=("$test") || chosen_quiet+=("$test")
  done
  quiet=("${chosen_quiet[@]}") live=("${chosen_live[@]}")
fi
if ((${#quiet[@]})); then start_site false; run_tests "${quiet[@]}"; stop_site; fi
if ((${#live[@]})); then start_site true; run_tests "${live[@]}"; stop_site; fi

((failed == 0)) && echo "All browser tests passed." || { echo "Some browser tests failed."; exit 1; }
