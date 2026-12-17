#!/usr/bin/env bash
# Proves that a hosted backup can be restored, using only the LOCAL Supabase stack.
# It REPLACES the local database, then wipes the restored copy because it holds real user emails.
#
#   bash scripts/restore-drill.sh /path/to/backup   # folder with roles.sql, schema.sql, data.sql
set -euo pipefail
backup=$(cd "${1:?Give the backup folder}" && pwd)
cd "$(dirname "$0")/.."
container=supabase_db_sneaker-signal
psql() { docker exec -i "$container" psql -U supabase_admin -d postgres -X -At -v ON_ERROR_STOP=1 "$@"; }
for file in roles schema data; do test -s "$backup/$file.sql"; done

# Runs on success and on failure, so restored user data never stays behind.
trap 'echo "Wiping the restored copy"; npx --yes supabase@3.6.0 db reset --local >/dev/null 2>&1 || echo "WIPE FAILED: run npx supabase db reset"' EXIT

psql -q >/dev/null 2>&1 <<'SQL'
drop schema public cascade;
drop schema if exists private cascade;
create schema public authorization pg_database_owner;
grant usage on schema public to anon, authenticated, service_role, postgres;
truncate auth.users cascade;
SQL

# Rows to restore: the app's tables, plus users and their sign-in identities. Sessions and tokens
# are skipped on purpose; people sign in again. Empty sections are skipped too.
rows() {
  awk '
    /^COPY / { header = $0; keep = $2 ~ /^"public"\./ || $2 ~ /^"auth"\."(users|identities)"$/; copying = 1; shown = 0; next }
    copying && /^\\\.$/ { if (shown) print; copying = 0; next }
    copying { if (keep) { if (!shown) print header; shown = 1; print }; next }
    /^SELECT pg_catalog\.setval/ && !/"public"\./ { next }
    { print }
  ' "$backup/data.sql"
}

psql -q < "$backup/roles.sql" >/dev/null
psql -q < "$backup/schema.sql" >/dev/null
{ echo "set session_replication_role = replica;"; rows; } | psql -q -1 >/dev/null
# Backups leave out triggers on Supabase's own tables. Without this, new users get no profile.
psql -q -c "create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user()"

failed=0
while read -r table expected; do
  actual=$(psql -c "select count(*) from $table" </dev/null)
  [ "$actual" = "$expected" ] && echo "ok   $table $actual" || { echo "FAIL $table: $expected in backup, $actual restored"; failed=1; }
done < <(rows | awk '/^COPY / { t = $2; n = 0; c = 1; next } /^\\\.$/ { if (c) print t, n; c = 0; next } c { n++ }')

check() { [ "$(psql -c "$2" </dev/null | tail -1)" = "$3" ] && echo "ok   $1" || { echo "FAIL $1"; failed=1; }; }
check "every profile has a user" "select count(*) from public.profiles p left join auth.users u using (id) where u.id is null" 0
check "row security is on for every table" "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity" 0
psql -q -c "insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'drill@example.test')" </dev/null
check "a new user gets a profile" "select role from public.profiles where id = '00000000-0000-4000-8000-000000000001'" user
check "visitors cannot change the catalog" "select has_table_privilege('anon', 'public.releases', 'insert, update, delete')" f

[ "$failed" = 0 ] && echo "Restore drill passed." || { echo "Restore drill failed."; exit 1; }
