#!/usr/bin/env bash
# Throwaway local Postgres: bootstrap the live slice, show the org-move hole,
# replay the two migrations before this one, apply the support-access
# migration twice (it must be re-runnable), then run the cases.
#   supabase/tests/support_access/run.sh
# Needs Postgres 16 binaries on PATH (brew install postgresql@16). Never
# touches the live project.
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
mig="$here/../../migrations"
port="${PGPORT_TEST:-54997}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/../profile_updates/bootstrap.sql" >/dev/null
psql_ -d t -f "$here/bootstrap_extra.sql" >/dev/null
psql_ -d t -f "$mig/20261126_profile_updates_staff_only.sql" >/dev/null
psql_ -d t -f "$mig/20261130120000_child_data_security.sql" >/dev/null
psql_ -d t -f "$here/helpers.sql" >/dev/null
psql_ -d t -f "$here/fixtures.sql" >/dev/null
psql_ -d t -f "$here/hr_fixture.sql" >/dev/null

echo "== before the migration =="
psql_ -d t -f "$here/before.sql" | grep "ok"

psql_ -d t -f "$mig/20261201120000_support_access.sql" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
psql_ -d t -f "$mig/20261201120000_support_access.sql" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
echo "== migration applied twice =="
psql_ -d t -f "$mig/20261201160000_support_enter_hr_link.sql" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
psql_ -d t -f "$mig/20261201160000_support_enter_hr_link.sql" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
echo "== HR-link fix applied twice =="

echo "== after the migration =="
{ psql_ -d t -f "$here/tests.sql"; psql_ -d t -f "$here/hr_link.sql"; } > "$dir/out" 2>&1 || { grep -E '^ok|FAIL|ERROR' "$dir/out"; echo FAILED; exit 1; }
grep '^ok' "$dir/out"
echo "ALL PASS ($(grep -c '^ok' "$dir/out") cases)"
