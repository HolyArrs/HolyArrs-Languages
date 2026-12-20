#!/usr/bin/env bash
# Lays languages/ over a HolyArrs checkout, checks every language against its
# English, and writes the built files to <app>/app/frontend/lang-out.
#   build.sh APP_CHECKOUT VERSION [allow-missing]
# Run npm ci in APP_CHECKOUT/app/frontend first.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
web=$1/app/frontend
version=$2
allow=${3:-}
messages=$web/src/lib/core/i18n/messages
# Only this repo's translations are built, never ones the app checkout still has.
find "$messages" -mindepth 1 -maxdepth 1 -type d ! -name en -exec rm -rf {} +
cp -r "$repo"/languages/. "$messages"/
cd "$web"
failed=0
for dir in "$repo"/languages/*/; do
  code=$(basename "$dir")
  if out=$(node scripts/check-lang.mjs "$code"); then continue; fi
  echo "$out"
  # Wrong slots or markers always fail; untranslated lines only unless allowed.
  if [ -n "$allow" ] && echo "$out" | tail -1 | grep -q 'marker mismatch 0,'; then continue; fi
  failed=1
done
[ $failed = 0 ] || { echo "some languages do not match English"; exit 1; }
node scripts/pack-lang.mjs --app "$version"
