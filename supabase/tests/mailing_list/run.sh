#!/usr/bin/env bash
# Throwaway local Postgres: the slice of the schema the mailing list touches,
# the migration applied twice, then the cases. Never touches the live project.
#   supabase/tests/mailing_list/run.sh
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
mig="$here/../../migrations/20261217120000_mailing_list_signup.sql"
port="${PGPORT_TEST:-54993}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/bootstrap.sql" >/dev/null
psql_ -d t -f "$mig" >/dev/null
psql_ -d t -f "$mig" >/dev/null
echo "== migration applied twice =="
# The tidy job's statement, exactly as the migration schedules it.
tidy="$(sed -n 's/.*\$job\$\(.*\)\$job\$.*/\1/p' "$mig")"
[ -n "$tidy" ] || { echo "tidy statement not found in the migration"; exit 1; }
psql_ -d t -At -v tidy="$tidy" -f "$here/tests.sql" > "$dir/out" 2>&1 || { cat "$dir/out"; echo FAILED; exit 1; }
grep '^ok' "$dir/out"
echo "ALL PASS ($(grep -c '^ok' "$dir/out") cases)"
