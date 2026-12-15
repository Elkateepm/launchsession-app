#!/usr/bin/env bash
# The young people view through a real PostgREST, as the app calls it:
# select=*, embeds both ways (plain and FK-hinted), insert/update/delete with
# return=representation, count, and the private table unreachable.
#   supabase/tests/staff_sensitive/postgrest_smoke.sh
# Needs Postgres 16 and PostgREST on PATH (brew install postgresql@16 postgrest).
set -euo pipefail
export LC_ALL=C LANG=C
here="$(cd "$(dirname "$0")" && pwd)"
mig="$here/../../migrations/20261209170000_staff_sensitive_lockdown.sql"
port="${PGPORT_TEST:-54993}"; rport=$((port + 1))
dir="$(mktemp -d)"
cleanup() { [ -n "${pgrst:-}" ] && kill "$pgrst" 2>/dev/null || true; pg_ctl -D "$dir/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"; }
trap cleanup EXIT
initdb -D "$dir/data" -U postgres -A trust >/dev/null
pg_ctl -D "$dir/data" -l "$dir/log" -o "-p $port -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
psql_() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -h 127.0.0.1 -p "$port" -U postgres -v ON_ERROR_STOP=1 "$@"; }
psql_ -d postgres -c 'create database t' >/dev/null
psql_ -d t -f "$here/shim.sql" >/dev/null
# Section 2 of the migration, verbatim, plus the visibility function from section 1.
python3 - "$mig" > "$dir/section2.sql" <<'PY'
import sys, re
s = open(sys.argv[1]).read()
fn = re.search(r"create or replace function public\.child_field_visible.*?\$function\$;\n", s, re.S).group(0)
sec = s[s.index('-- 2. Young people'):s.index('-- 3. Consents')]
print(fn); print(sec.split('\n', 1)[1])
PY
psql_ -d t -f "$dir/section2.sql" >/dev/null

secret="smoke-test-secret-smoke-test-secret-0123"
PGRST_DB_URI="postgres://authenticator@127.0.0.1:$port/t" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon \
PGRST_JWT_SECRET="$secret" PGRST_SERVER_PORT=$rport PGRST_DB_POOL=2 postgrest >"$dir/pgrst.log" 2>&1 &
pgrst=$!
for _ in $(seq 1 50); do curl -s "localhost:$rport/" >/dev/null 2>&1 && break; sleep 0.2; done

tok() { node -e '
const c=require("crypto"),b=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
const h=b({alg:"HS256",typ:"JWT"}),p=b({sub:process.argv[1],role:"authenticated",exp:Math.floor(Date.now()/1e3)+600});
process.stdout.write(h+"."+p+"."+c.createHmac("sha256",process.argv[2]).update(h+"."+p).digest("base64url"))' "$1" "$secret"; }
STAFF=$(tok aaaaaaaa-0000-0000-0000-000000000001); ADMIN=$(tok aaaaaaaa-0000-0000-0000-000000000002); GRANTED=$(tok aaaaaaaa-0000-0000-0000-000000000003)
api() { local t=$1; shift; curl -s -H "Authorization: Bearer $t" -H 'Content-Type: application/json' "$@"; }
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok - $1"; else echo "FAIL - $1: got [$2] want [$3]"; fail=1; fi; }
jq_() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
U="localhost:$rport"

check "staff select=* masks allergies" "$(api "$STAFF" "$U/children?select=*" | jq_ 'd[0]["allergies"], d[0]["medical_hidden"], d[0]["age_years"] is not None')" "None True True"
check "granted staff select=* sees allergies" "$(api "$GRANTED" "$U/children?select=*" | jq_ 'd[0]["allergies"], d[0]["parent_phone"]')" "Peanuts 07700 900001"
check "admin select=* sees allergies" "$(api "$ADMIN" "$U/children?select=*" | jq_ 'd[0]["allergies"], d[0]["details_hidden"]')" "Peanuts False"
check "embed children(...) from attendance, masked for staff" "$(api "$STAFF" "$U/attendance?select=status,children(first_name,allergies)" | jq_ 'd[0]["children"]["first_name"], d[0]["children"]["allergies"]')" "Ada None"
check "embed attendance(...) from children" "$(api "$ADMIN" "$U/children?select=first_name,attendance(status)" | jq_ 'd[0]["attendance"][0]["status"]')" "signed_in"
check "FK-hinted embed child:children!fk(*)" "$(api "$ADMIN" "$U/mentoring_matches?select=id,child:children!mentoring_matches_child_id_fkey(*)" | jq_ 'd[0]["child"]["allergies"]')" "Peanuts"
check "count=exact" "$(api "$STAFF" -I "$U/children?select=id" -H 'Prefer: count=exact' | tr -d '\r' | awk -F': ' 'tolower($1)=="content-range"{print $2}')" "0-0/1"
new=$(api "$STAFF" -X POST "$U/children" -H 'Prefer: return=representation' -d '{"org_id":"11111111-1111-1111-1111-111111111111","first_name":"Grace","last_name":"Hopper","allergies":"Shellfish"}')
check "staff insert returns masked row with defaults" "$(echo "$new" | jq_ 'd[0]["allergies"], d[0]["active"], bool(d[0]["id"])')" "None True True"
id=$(echo "$new" | jq_ 'd[0]["id"]')
check "admin sees what staff entered" "$(api "$ADMIN" "$U/children?id=eq.$id&select=allergies" | jq_ 'd[0]["allergies"]')" "Shellfish"
check "staff PATCH name (return=representation)" "$(api "$STAFF" -X PATCH "$U/children?id=eq.$id" -H 'Prefer: return=representation' -d '{"first_name":"Gracie"}' | jq_ 'd[0]["first_name"], d[0]["allergies"]')" "Gracie None"
check "staff PATCH a hidden field is refused (403)" "$(api "$STAFF" -o /dev/null -w '%{http_code}' -X PATCH "$U/children?id=eq.$id" -d '{"allergies":"None"}')" "403"
check "allergies unchanged after refusal" "$(api "$ADMIN" "$U/children?id=eq.$id&select=allergies" | jq_ 'd[0]["allergies"]')" "Shellfish"
check "admin DELETE through the view" "$(api "$ADMIN" -o /dev/null -w '%{http_code}' -X DELETE "$U/children?id=eq.$id")" "204"
check "private table not in the API" "$(api "$STAFF" -o /dev/null -w '%{http_code}' "$U/children_records")" "404"
check "private schema not selectable by profile" "$(api "$STAFF" -o /dev/null -w '%{http_code}' -H 'Accept-Profile: private' "$U/children_records")" "406"
[ $fail = 0 ] && echo "ALL PASS" || { echo FAILED; tail -5 "$dir/pgrst.log"; exit 1; }
