#!/usr/bin/env bash
# Runs every database check against the LOCAL Supabase stack. Used by CI and by developers.
#
#   npx supabase start          # once; add `npx supabase db reset` after changing migrations
#   bash scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."

supabase() { npx --yes supabase@3.6.0 "$@"; }
container=supabase_db_sneaker-signal

supabase db lint --fail-on error

for test in migration-smoke-test rls-behavior-test editor-workflow-test; do
  echo "Running docs/$test.sql"
  docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < "docs/$test.sql"
done

# Local keys only. They are passed by environment and never printed.
status=$(supabase status -o env 2>/dev/null)
value() { sed -n "s/^$1=\"\(.*\)\"/\1/p" <<< "$status"; }
LOCAL_SUPABASE_URL=$(value API_URL)
LOCAL_SUPABASE_ANON_KEY=$(value ANON_KEY)
LOCAL_SUPABASE_SERVICE_KEY=$(value SERVICE_ROLE_KEY)
# Without these the end-to-end test would skip itself and look like a pass.
: "${LOCAL_SUPABASE_URL:?missing from supabase status}"
: "${LOCAL_SUPABASE_ANON_KEY:?missing from supabase status}"
: "${LOCAL_SUPABASE_SERVICE_KEY:?missing from supabase status}"
export LOCAL_SUPABASE_URL LOCAL_SUPABASE_ANON_KEY LOCAL_SUPABASE_SERVICE_KEY
npx vitest run supabase/tests

echo "All database checks passed."
