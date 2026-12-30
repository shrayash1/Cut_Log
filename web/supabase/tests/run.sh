#!/usr/bin/env bash
# Runs the migration and its checks on a throwaway local Postgres. Needs postgres 15+ binaries, not Docker.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
bin="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
dir="$(mktemp -d)"; run=()
if [ "$(id -u)" = 0 ]; then chown postgres "$dir"; run=(runuser -u postgres --); fi
trap '"${run[@]}" "$bin/pg_ctl" -D "$dir/d" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
"${run[@]}" "$bin/initdb" -D "$dir/d" -A trust -U postgres >/dev/null
"${run[@]}" "$bin/pg_ctl" -D "$dir/d" -o "-k $dir -c listen_addresses=''" -w -l "$dir/log" start >/dev/null
for f in "$here"/tests/stub.sql "$here"/migrations/*.sql "$here"/tests/checks.sql; do
  "$bin/psql" -h "$dir" -U postgres -qAt -v ON_ERROR_STOP=1 < "$f"
done
echo "database checks passed"
