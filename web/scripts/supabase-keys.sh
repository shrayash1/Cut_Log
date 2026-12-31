#!/usr/bin/env bash
# Finds the project and its public app key with the access token. Sets REF, URL and ANON.
set -euo pipefail
REF="${SUPABASE_PROJECT_REF:-}"
list=$(supabase projects list -o json)
# the logs of a public repository are public, and a project's name can hold the owner's email address
while IFS= read -r name; do echo "::add-mask::$name" >&2; done < <(jq -r '.[].name' <<<"$list")
if [ -z "$REF" ]; then
  [ "$(jq length <<<"$list")" = 1 ] || { echo "::error::Set the SUPABASE_PROJECT_REF repository variable: the account does not have exactly one project"; exit 1; }
  REF=$(jq -r '.[0].id // .[0].ref' <<<"$list")
fi
URL="https://$REF.supabase.co"
ANON=$(supabase projects api-keys --remote="$REF" -o json | jq -r '[.[] | select(.name=="anon" or .type=="publishable")][0].api_key')
[ -n "$ANON" ] && [ "$ANON" != null ] || { echo "::error::No public API key found"; exit 1; }
