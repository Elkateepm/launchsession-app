#!/usr/bin/env bash
# The policy-wrapping migration on a throwaway local Postgres:
#  1. bootstrap as supabase/tests/support_access does (live slices + the
#     child-data and support-access migrations);
#  2. apply 20261201130000_policy_helpers_once_per_query.sql twice (it must
#     be re-runnable and the second run must change nothing);
#  3. check no policy still calls a helper per row;
#  4. run the support-access suite (86 cases) on the rewritten policies,
#     which exercises org isolation, roles, module gates and expiry.
# Never touches the live project. Needs Postgres 16 (brew install postgresql@16).
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
sa="$here/../support_access"
mig="$here/../../migrations"
port="${PGPORT_TEST:-54996}"
dir="$(mktemp -d)"
trap 'pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT

initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/../profile_updates/bootstrap.sql" >/dev/null
psql_ -d t -f "$sa/bootstrap_extra.sql" >/dev/null
psql_ -d t -f "$mig/20261126_profile_updates_staff_only.sql" >/dev/null
psql_ -d t -f "$mig/20261130120000_child_data_security.sql" >/dev/null
psql_ -d t -f "$sa/helpers.sql" >/dev/null
psql_ -d t -f "$sa/fixtures.sql" >/dev/null
psql_ -d t -f "$mig/20261201120000_support_access.sql" >/dev/null

snapshot="select string_agg(tablename||'/'||policyname||':'||coalesce(qual,'')||'|'||coalesce(with_check,''), E'\n' order by tablename, policyname) from pg_policies where schemaname in ('public','storage')"
before="$(psql_ -d t -At -c "$snapshot")"
psql_ -d t -f "$mig/20261201130000_policy_helpers_once_per_query.sql" >/dev/null
once="$(psql_ -d t -At -c "$snapshot")"
psql_ -d t -f "$mig/20261201130000_policy_helpers_once_per_query.sql" >/dev/null
twice="$(psql_ -d t -At -c "$snapshot")"
[ "$before" != "$once" ] || { echo "FAIL: nothing was rewritten"; exit 1; }
[ "$once" = "$twice" ] || { echo "FAIL: a second run changed policies again"; exit 1; }
echo "ok   rewritten once; a second run changes nothing"

left="$(psql_ -d t -At -c "select count(*) from pg_policies where schemaname in ('public','storage') and (coalesce(qual,'')||' '||coalesce(with_check,'')) ~ '(?<!SELECT )(?<![\w.])((public\.)?(get_my_org_id|get_user_org_id|is_org_admin|is_org_manager|member_access_ok|is_portal_user)\(\)|module_can_(view|edit)\(''[a-z_]+''::text\)|auth\.uid\(\))'")"
[ "$left" = 0 ] || { echo "FAIL: $left policies still call a helper per row"; exit 1; }
echo "ok   no policy calls a helper per row"
psql_ -d t -At -c "select 'ok   children read is now: '||qual from pg_policies where tablename='children' and policyname='children read'"

echo "== support-access suite on the rewritten policies =="
psql_ -d t -f "$sa/tests.sql" > "$dir/out" || { grep '^ok' "$dir/out" | tail -3; echo FAILED; exit 1; }
echo "ALL PASS ($(grep -c '^ok' "$dir/out") support-access cases)"
