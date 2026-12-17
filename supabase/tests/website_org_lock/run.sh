#!/usr/bin/env bash
# Throwaway local Postgres: the Website add-on's two migrations replayed whole
# onto a slice of the schema, the read-only lock's functions copied from their
# migration, some rows, then this migration applied twice, then the cases.
# Never touches the live project.
#   supabase/tests/website_org_lock/run.sh
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
migs="$here/../../migrations"
mig="${MIG:-$migs/20261217160000_website_tables_org_lock.sql}"
lock="$migs/20261202140000_trial_end_read_only.sql"
port="${PGPORT_TEST:-54993}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/bootstrap.sql" >/dev/null
# One function, copied whole from a migration file.
fn() { awk -v start="create or replace function public.$2(" 'index($0, start) == 1 {on = 1} on {print} on && /^(end;? ?)?\$(function)?\$;$/ {exit}' "$1"; }
for f in request_jwt_role org_write_lock_applies enforce_org_write_lock; do
  fn "$lock" "$f" > "$dir/$f.sql"
  grep -q "function public.$f(" "$dir/$f.sql" || { echo "could not copy $f"; exit 1; }
  psql_ -d t -f "$dir/$f.sql" >/dev/null
done
# New objects get Supabase's default grants, as on live.
psql_ -d t -c 'alter default privileges in schema public grant all on tables to anon, authenticated, service_role' \
           -c 'alter default privileges in schema public grant all on functions to anon, authenticated, service_role' >/dev/null
psql_ -d t -f "$migs/20261215000000_website_tab.sql" >/dev/null
psql_ -d t -f "$migs/20261216000000_website_activation_command_centre.sql" >/dev/null
psql_ -d t -f "$here/seed.sql" >/dev/null
psql_ -d t -f "$mig" >/dev/null
psql_ -d t -f "$mig" >/dev/null
echo "== migration applied twice =="
psql_ -d t -At -f "$here/tests.sql" > "$dir/out" 2>&1 || { cat "$dir/out"; echo FAILED; exit 1; }
grep '^ok' "$dir/out"
echo "ALL PASS ($(grep -c '^ok' "$dir/out") cases)"
