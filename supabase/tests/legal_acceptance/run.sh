#!/usr/bin/env bash
# Throwaway local Postgres: the slice org_legal_acceptance touches, the
# migration applied twice, then the cases.
#   supabase/tests/legal_acceptance/run.sh
# Needs Postgres binaries on PATH. Never touches the live project.
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
mig="$here/../../migrations/20261207150000_org_legal_acceptance.sql"
port="${PGPORT_TEST:-54991}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -t -A -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/../profile_updates/bootstrap.sql" >/dev/null
psql_ -d t -f "$here/../policies_library/bootstrap_extra.sql" >/dev/null
psql_ -d t -f "$here/bootstrap_extra.sql" >/dev/null
psql_ -d t -f "$here/../policies_library/helpers.sql" >/dev/null
psql_ -d t -f "$here/../policies_library/fixtures.sql" >/dev/null

psql_ -d t -f "$mig" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
psql_ -d t -f "$mig" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
echo "== migration applied twice =="

psql_ -d t -f "$here/tests.sql" > "$dir/out" 2>&1 || { cat "$dir/out"; echo FAILED; exit 1; }
grep '^ok' "$dir/out"
echo "ALL PASS ($(grep -c '^ok' "$dir/out") cases)"
