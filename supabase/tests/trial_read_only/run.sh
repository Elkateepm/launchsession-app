#!/usr/bin/env bash
# Throwaway local Postgres: bootstrap the live slice, show the holes, apply the
# read-only migration twice (it must be re-runnable), then run the cases.
#   supabase/tests/trial_read_only/run.sh
# Needs Postgres 16 binaries on PATH (brew install postgresql@16). Never
# touches the live project.
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
mig="$here/../../migrations"
port="${PGPORT_TEST:-54996}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/../profile_updates/bootstrap.sql" >/dev/null
psql_ -d t -f "$here/../support_access/bootstrap_extra.sql" >/dev/null
psql_ -d t -f "$here/bootstrap_extra.sql" >/dev/null
psql_ -d t -f "$mig/20261126_profile_updates_staff_only.sql" >/dev/null
psql_ -d t -f "$mig/20261130120000_child_data_security.sql" >/dev/null
psql_ -d t -f "$here/../support_access/hr_fixture.sql" >/dev/null 2>&1 || true
psql_ -d t -f "$mig/20261201120000_support_access.sql" >/dev/null
psql_ -d t -f "$here/../support_access/helpers.sql" >/dev/null
psql_ -d t -f "$here/helpers.sql" >/dev/null
psql_ -d t -f "$here/fixtures.sql" >/dev/null

echo "== before the migration =="
psql_ -d t -f "$here/before.sql" | grep "ok"

psql_ -d t -f "$mig/20261202140000_trial_end_read_only.sql" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
psql_ -d t -f "$mig/20261202140000_trial_end_read_only.sql" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
echo "== migration applied twice =="

echo "== after the migration =="
psql_ -d t -f "$here/tests.sql" > "$dir/out" 2>&1 || { grep -E '^ok|FAIL|ERROR' "$dir/out"; echo FAILED; exit 1; }
grep '^ok' "$dir/out"
echo "ALL PASS ($(grep -c '^ok' "$dir/out") cases)"
