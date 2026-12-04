#!/usr/bin/env bash
# Throwaway local Postgres: the live sessions slice, a baseline showing one
# push per date, the migration applied twice, the cases, then two dates of one
# series saved at the same moment from two connections.
#   supabase/tests/session_series/run.sh
# Needs Postgres 16 binaries on PATH. Never touches the live project.
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
mig="$here/../../migrations/20261204120000_session_series_one_push.sql"
port="${PGPORT_TEST:-54995}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -t -A -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/../profile_updates/bootstrap.sql" >/dev/null
psql_ -d t -f "$here/bootstrap_extra.sql" >/dev/null
psql_ -d t -f "$here/fixtures.sql" >/dev/null

echo "== before the migration =="
psql_ -d t -f "$here/before.sql" > "$dir/before" 2>&1 || { cat "$dir/before"; echo FAILED; exit 1; }
grep '^ok' "$dir/before"

psql_ -d t -f "$mig" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
psql_ -d t -f "$mig" >/dev/null 2>"$dir/m.err" || { cat "$dir/m.err"; exit 1; }
echo "== migration applied twice =="

psql_ -d t -f "$here/tests.sql" > "$dir/out" 2>&1 || { cat "$dir/out"; echo FAILED; exit 1; }
grep '^ok' "$dir/out"

# Two dates of one series at once: the second waits for the first to commit,
# so it sees the first and stays quiet.
psql_ -d t -c 'truncate net.calls' >/dev/null
one="select t.as_user('00000000-0000-0000-0000-00000000005a'); set local role authenticated;"
psql_ -d t -c "begin; $one select t.series('66666666-6666-4666-8666-666666666666', '2027-07-02') is not null; select pg_sleep(1.5); commit;" >/dev/null &
first=$!
sleep 0.5
psql_ -d t -c "begin; $one select t.series('66666666-6666-4666-8666-666666666666', '2027-07-09') is not null; commit;" >/dev/null
wait "$first"
psql_ -d t -c "select t.check(t.pushes('SESSION_CREATED') = 1 and (select count(*) from public.sessions where series_id = '66666666-6666-4666-8666-666666666666') = 2, 'two dates of one series saved at the same moment: one push')" | tee -a "$dir/out"

echo "ALL PASS ($(grep -c '^ok' "$dir/before" "$dir/out" | awk -F: '{ n += $2 } END { print n }') cases)"
