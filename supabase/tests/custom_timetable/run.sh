#!/usr/bin/env bash
# Throwaway local Postgres: the slice of the schema the custom timetable
# touches, the functions it builds on exactly as the repo (and live) define
# them, the migration applied twice, then the cases. Never touches the live
# project.
#   supabase/tests/custom_timetable/run.sh
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
migs="$here/../../migrations"
mig="$migs/20261217150000_website_custom_timetable.sql"
tab="$migs/20261215000000_website_tab.sql"
lock="$migs/20261202140000_trial_end_read_only.sql"
port="${PGPORT_TEST:-54994}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/bootstrap.sql" >/dev/null
# One function, copied whole from a migration file.
fn() { awk -v start="create or replace function public.$2(" 'index($0, start) == 1 {on = 1} on {print} on && /^(end )?\$(function)?\$;$/ {exit}' "$1"; }
{
  fn "$lock" enforce_org_write_lock; echo
  for f in can_manage_website public_timetable my_website_state set_public_timetable; do fn "$tab" "$f"; echo; done
  # The functions as they were, to compare the new ones against.
  fn "$tab" public_timetable | sed 's/function public\.public_timetable(/function public.old_public_timetable(/'; echo
  fn "$tab" my_website_state | sed 's/function public\.my_website_state(/function public.old_my_website_state(/'; echo
} > "$dir/before.sql"
for f in enforce_org_write_lock old_public_timetable old_my_website_state set_public_timetable; do
  grep -q "function public.$f(" "$dir/before.sql" || { echo "could not copy $f"; exit 1; }
done
psql_ -d t -f "$dir/before.sql" >/dev/null
# From here on, new objects get Supabase's default grants (anon included), so
# the migration's own revokes are what keep visitors out.
psql_ -d t -c 'alter default privileges in schema public grant all on tables to anon, authenticated, service_role' \
           -c 'alter default privileges in schema public grant all on functions to anon, authenticated, service_role' >/dev/null
psql_ -d t -f "$mig" >/dev/null
psql_ -d t -f "$mig" >/dev/null
echo "== migration applied twice =="
psql_ -d t -At -f "$here/tests.sql" > "$dir/out" 2>&1 || { cat "$dir/out"; echo FAILED; exit 1; }
grep '^ok' "$dir/out"
echo "ALL PASS ($(grep -c '^ok' "$dir/out") cases)"
