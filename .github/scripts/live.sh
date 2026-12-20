#!/usr/bin/env bash
# R2 steps for the language packs. They live in bucket holyarrs-languages, served at
# https://api.holyarrs.com/addons/languages. This repo writes only that bucket, with
# its own R2 key (holyarrs-languages): LANGUAGES_AWS_ACCESS_KEY_ID / LANGUAGES_AWS_SECRET_ACCESS_KEY.
#   live.sh seed DIR           copy languages.json and the plugins blocklist (read only) into DIR
#   live.sh trust DIR STATE    languages.json must match the record in STATE
#                              (state/lists.json on the published branch): same sha256, counter never lower
#   live.sh upload DIR         upload new packs (never overwritten), then languages.json,
#                              then read every file back and compare sha256
#   live.sh check DIR          read languages.json back and compare with DIR
#   live.sh record DIR STATE   write its counter, sha256 and released versions to STATE
# Needs LANGUAGES_AWS_ACCESS_KEY_ID, LANGUAGES_AWS_SECRET_ACCESS_KEY and R2_ACCOUNT_ID for upload.
set -euo pipefail
LIVE=https://api.holyarrs.com/addons/languages
# The blocklist is signed and published by HolyArrs-Plugins; read here for its counter.
BLOCKLIST=https://api.holyarrs.com/addons/plugins/blocklist.json
BUCKET=holyarrs-languages
# Only languages.json is signed here; the blocklist is read for its counter.
SIGNED="languages.json"
cmd=${1:?command}; dir=${2:?folder}

# Prints a JSON object {name: {counter, sha256}} for the signed lists in $1.
# languages.json also gets "released": its released pack versions.
summary() {
  python3 - "$1" $SIGNED <<'PY'
import base64, hashlib, json, os, sys
d, out = sys.argv[1], {}
for n in sys.argv[2:]:
    p = os.path.join(d, n)
    if not os.path.exists(p):
        continue
    raw = open(p, "rb").read()
    body = json.loads(base64.b64decode(json.loads(raw)["payload"]))
    c = body["counter"]
    if not isinstance(c, int) or c < 0:
        sys.exit(f"{n}: bad counter")
    out[n] = {"counter": c, "sha256": hashlib.sha256(raw).hexdigest()}
    if n == "languages.json":
        # Released pack versions (no "-test" style suffix).
        out[n]["released"] = sorted({str(e.get("version")) for e in body.get("entries") or []
                                     if isinstance(e, dict) and e.get("version") and "-" not in str(e.get("version"))})
print(json.dumps(out, indent=2, sort_keys=True))
PY
}

case "$cmd" in
seed)
  mkdir -p "$dir"
  for f in blocklist.json $SIGNED; do
    url="$LIVE/$f"; [ "$f" = blocklist.json ] && url=$BLOCKLIST
    code=$(curl -sS -H 'Cache-Control: no-cache' -o "$dir/$f" -w '%{http_code}' "$url?r=$RANDOM") || code=000
    [ "$code" = 200 ] || { echo "fetching $f: HTTP $code"; exit 1; }
    echo "seeded $f"
  done ;;
trust)
  state=${3:?state file}
  if [ ! -f "$state" ]; then
    echo "$state is missing; there is no trusted record of the live lists"; exit 1
  fi
  summary "$dir" > "$dir/.live-summary.json"
  python3 - "$state" "$dir/.live-summary.json" <<'PY'
import json, sys
rec, live = (json.load(open(p)) for p in sys.argv[1:3])
bad = []
for n, r in rec.items():
    l = live.get(n)
    if l is None:
        bad.append(f"{n}: recorded but not live")
    elif l["counter"] < r["counter"]:
        bad.append(f"{n}: live counter {l['counter']} is below the recorded {r['counter']} (rollback)")
    elif l["sha256"] != r["sha256"]:
        bad.append(f"{n}: live file differs from the recorded sha256")
for n in live:
    if n not in rec:
        bad.append(f"{n}: live but not in the record")
if bad:
    sys.exit("live lists do not match state/lists.json on the published branch:\n  " + "\n  ".join(bad))
print("live lists match the trusted record")
PY
  rm -f "$dir/.live-summary.json" ;;
record)
  state=${3:?state file}
  mkdir -p "$(dirname "$state")"
  summary "$dir" > "$state.new"
  if [ -f "$state" ]; then
    python3 - "$state" "$state.new" <<'PY'
import json, sys
old, new = (json.load(open(p)) for p in sys.argv[1:3])
for n, r in old.items():
    if n not in new or new[n]["counter"] < r["counter"]:
        sys.exit(f"{n}: the new record would lower or drop the counter")
PY
  fi
  mv "$state.new" "$state"
  echo "recorded:"; cat "$state" ;;
upload)
  export AWS_DEFAULT_REGION=auto
  : "${LANGUAGES_AWS_ACCESS_KEY_ID:?missing R2_LANGUAGES_ACCESS_KEY_ID secret (key holyarrs-languages)}"
  : "${LANGUAGES_AWS_SECRET_ACCESS_KEY:?missing R2_LANGUAGES_SECRET_ACCESS_KEY secret (key holyarrs-languages)}"
  export AWS_ACCESS_KEY_ID=$LANGUAGES_AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY=$LANGUAGES_AWS_SECRET_ACCESS_KEY
  EP="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
  cd "$dir"
  err=$(mktemp)
  aws s3api head-bucket --endpoint-url "$EP" --bucket "$BUCKET" >/dev/null 2>"$err" \
    || { echo "cannot reach bucket $BUCKET:"; cat "$err"; exit 1; }
  keys=$( { find languages -type f -name '*.json.bz2' 2>/dev/null || true; } | sort)
  # Packs first and only packs: a published file never changes (If-None-Match: *).
  while read -r key; do
    [ -n "$key" ] || continue
    # An unreleased app version's packs may be replaced (REPLACE_UNRELEASED,
    # checked by languages.py against HolyArrs' release tags).
    nonematch=(--if-none-match '*')
    if [ -n "${REPLACE_UNRELEASED:-}" ]; then
      case "$key" in languages/*/"$REPLACE_UNRELEASED".json.bz2) nonematch=() ;; esac
    fi
    if aws s3api put-object --endpoint-url "$EP" --bucket "$BUCKET" --key "$key" \
        --body "$key" "${nonematch[@]}" \
        --cache-control "public, max-age=31536000, immutable" >/dev/null 2>"$err"; then
      echo "uploaded $key"
    elif grep -q 'PreconditionFailed\|(412)' "$err"; then
      echo "$key is already in $BUCKET; a published file never changes"; exit 1
    else
      echo "uploading $key failed:"; cat "$err"; exit 1
    fi
  done <<< "$keys"
  # The list last, so it never names a file that is not there yet.
  aws s3 cp --endpoint-url "$EP" --no-progress --cache-control "no-cache" --content-type application/json languages.json "s3://$BUCKET/languages.json"
  # Read every uploaded file back; each must equal the local file.
  got=$(mktemp)
  for key in $keys languages.json; do
    aws s3api get-object --endpoint-url "$EP" --bucket "$BUCKET" --key "$key" "$got" >/dev/null
    [ "$(sha256sum "$got" | cut -d' ' -f1)" = "$(sha256sum "$key" | cut -d' ' -f1)" ] || { echo "$key in $BUCKET differs from the upload"; exit 1; }
    echo "$key: same sha256 in $BUCKET"
  done
  rm -f "$got" ;;
check)
  L=$(mktemp -d)
  for _ in $(seq 1 15); do
    ok=1
    for f in $SIGNED; do
      [ -f "$dir/$f" ] || continue
      if ! { curl -fsS -H 'Cache-Control: no-cache' "$LIVE/$f?r=$RANDOM" -o "$L/$f" && cmp -s "$L/$f" "$dir/$f"; }; then ok=0; fi
    done
    [ $ok = 1 ] && { echo "live lists match"; exit 0; }
    sleep 20
  done
  echo "the live lists still differ after 5 minutes"; exit 1 ;;
*) echo "unknown command $cmd"; exit 1 ;;
esac
