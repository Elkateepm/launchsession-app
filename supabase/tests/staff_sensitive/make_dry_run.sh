#!/usr/bin/env bash
# Prints the live dry-run block for the migration (paste into execute_sql).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
python3 - "$here/live_dry_run.sql.tmpl" "$here/../../migrations/20261209170000_staff_sensitive_lockdown.sql" "${1:-}" <<'PY'
import sys
tmpl=open(sys.argv[1]).read(); mig=open(sys.argv[2]).read()
assert '$mig$' not in mig and '$dry$' not in mig
strip = len(sys.argv) > 3 and sys.argv[3] == '--compact'
if strip:  # whole-line comments only, to keep the pasted block small
    mig = '\n'.join(l for l in mig.split('\n') if not l.lstrip().startswith('--') and l.strip())
print(tmpl.replace('__MIGRATION__', mig))
PY
