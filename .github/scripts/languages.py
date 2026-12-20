#!/usr/bin/env python3
"""HolyArrs language packs: the built files (one per language, as the app's
pack-lang writes them from languages/) become the signed languages.json and
the bzip2 packs on api.holyarrs.com/addons/languages.

    languages.py sign   --built DIR --out SITE --key FILE [--live-url URL] [--pub FILE]
    languages.py resign --out SITE --key FILE        (after a key change)

DIR/<code>.json is {lang, app, fit, keys, values}. sign packs each as
SITE/languages/<code>/<app>.json.bz2 (where the app fetches it) and signs
SITE/languages.json: kind "languages", its own counter one above the tree's and
never below the live one, min_blocklist_counter at the current blocklist.
Entries for older app versions are kept. A published pack never changes: the
same pack again is skipped, another file for the same language and app version
is refused. SITE must already hold the live lists (live.sh seed).
Needs the cryptography package for signing. Never prints the key.
"""
import argparse
import base64
import bz2
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CODE_RE = re.compile(r"^[a-z]{2,3}(-([a-z]{2}|[0-9]{3}))?$")
SEMVER_RE = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$")


class Fail(Exception):
    pass


def sha(b):
    return hashlib.sha256(b).hexdigest()


def read_sources(src):
    """Every <code>.json in src, checked the way the app checks a pack."""
    out = []
    for name in sorted(os.listdir(src)) if os.path.isdir(src) else []:
        if not name.endswith(".json"):
            continue
        code = name[:-5]
        with open(os.path.join(src, name), "rb") as f:
            raw = f.read()
        head = json.loads(raw)
        if not CODE_RE.match(code) or head.get("lang") != code or not SEMVER_RE.match(str(head.get("app"))) \
                or not head.get("fit") or not head.get("values"):
            raise Fail(f"{name}: needs lang {code!r}, app (X.Y.Z), fit and values")
        out.append((code, head, raw))
    if not out:
        raise Fail(f"{src} holds no language files")
    if len({h["app"] for _, h, _ in out}) != 1:
        raise Fail(f"the files in {src} are for more than one app version")
    return out


def blocked(b, eid, ver, digest):
    """The app's blockedPack rule: by hash, or by id with no version (every version) or this one."""
    return bool((b.get("sha256") and b["sha256"] == digest) or
                (b.get("id") and b["id"] == eid and b.get("version") in (None, "", ver)))


# ---------- signing ----------

def payload(raw, pub, kind, name):
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    sl = json.loads(raw)
    p, s = base64.b64decode(sl["payload"]), base64.b64decode(sl["signature"])
    try:
        Ed25519PublicKey.from_public_bytes(pub).verify(s, p)
    except InvalidSignature:
        raise Fail(f"{name}: signature does not match the pinned key")
    body = json.loads(p)
    if body.get("kind") != kind:
        raise Fail(f"{name}: kind {body.get('kind')!r}, want {kind!r}")
    return body


def fetch(base, rel):
    if not base:
        return None
    if base.startswith("https://"):
        req = urllib.request.Request(base.rstrip("/") + "/" + rel,
                                     headers={"Cache-Control": "no-cache", "User-Agent": "holyarrs-release-tools"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise Fail(f"fetching {rel}: HTTP {e.code}")
    p = os.path.join(base, *rel.split("/"))
    return open(p, "rb").read() if os.path.exists(p) else None


def released_tag(ver):
    """Whether HolyArrs/HolyArrs has the release tag ver."""
    import subprocess
    out = subprocess.run(["git", "ls-remote", "--tags", "https://github.com/HolyArrs/HolyArrs", f"refs/tags/{ver}", f"refs/tags/v{ver}"],
                         capture_output=True, text=True, timeout=60)
    if out.returncode != 0:
        raise Fail("can't check HolyArrs' release tags")
    return bool(out.stdout.strip())


def key_file(f):
    return base64.b64decode(open(f, encoding="utf-8").read().strip())


def trusted(a):
    """Keys the live languages.json may carry: the language key, the plugin
    key that signed it before the move, and the previous language key."""
    keys = [key_file(a.pub), key_file(a.plugin_pub)]
    if getattr(a, "previous_pub", None) and os.path.exists(a.previous_pub):
        keys.append(key_file(a.previous_pub))
    return keys


def check(raw, keys, kind, name):
    err = None
    for k in keys:
        try:
            return payload(raw, k, kind, name)
        except Fail as e:
            err = err or e
    raise err


def cmd_sign(a):
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
    pub = base64.b64decode(open(a.pub, encoding="utf-8").read().strip())
    srcs = read_sources(a.built)
    braw = fetch(a.out, "blocklist.json")
    if braw is None:
        raise Fail("blocklist.json is not in --out; run live.sh seed first")
    keys = trusted(a)
    bl = check(braw, [key_file(a.plugin_pub)], "blocklist", "blocklist.json")  # the plugins repo signs it
    raw = fetch(a.out, "languages.json")
    old = check(raw, keys, "languages", "languages.json") if raw else {}
    have = old.get("counter", 0)
    live_raw = fetch(a.live_url, "languages.json")
    if live_raw:
        live = check(live_raw, keys, "languages", "live languages.json")
        if live["counter"] > have:
            raise Fail(f"languages.json: live counter {live['counter']} is ahead of the tree's {have}; the tree is stale")
        if live["counter"] == have and live != old:
            raise Fail(f"languages.json: live and tree both have counter {have} but differ")
    entries = list(old.get("entries") or [])
    redo = getattr(a, "replace_unreleased", "") or ""
    if redo:
        # Only before that HolyArrs version is released: no server can have its packs yet.
        if released_tag(redo):
            raise Fail(f"HolyArrs {redo} is released; its packs can no longer change")
        entries = [e for e in entries if e.get("version") != redo]
        print(f"replacing every {redo} pack (HolyArrs {redo} is not released yet)")
    new_files = []
    for code, head, src in srcs:
        ver, eid = head["app"], "lang-" + code
        packed = bz2.compress(src, 9)
        rel = f"languages/{code}/{ver}.json.bz2"
        same = [e for e in entries if e["id"] == eid and e["version"] == ver]
        if same and same[0]["sha256"] == sha(packed):
            print(f"{eid} {ver}: already listed, skipped")
            continue
        if same:
            raise Fail(f"{eid} {ver} is already listed with another file; a published pack never changes")
        for base in (a.out, a.live_url) if ver != redo else ():
            got = fetch(base, rel)
            if got is not None and got != packed:
                raise Fail(f"{rel} already exists with other bytes; a published pack never changes")
        for b in bl.get("entries") or []:
            if blocked(b, eid, ver, sha(packed)):
                raise Fail(f"{eid} {ver} is on the blocklist")
        entries.append({"id": eid, "version": ver, "sha256": sha(packed), "size": len(packed)})
        new_files.append((rel, packed))
    if not new_files:
        raise Fail("every pack is already listed; nothing to sign")
    body = {"kind": "languages", "counter": have + 1,
            "min_blocklist_counter": max(old.get("min_blocklist_counter") or 0, bl["counter"]), "entries": entries}
    p = json.dumps(body, separators=(",", ":")).encode()
    sk = Ed25519PrivateKey.from_private_bytes(base64.b64decode(open(a.key, encoding="utf-8").read().strip()))
    if sk.public_key().public_bytes_raw() != pub:
        raise Fail(f"the signing key is not the pinned key in {a.pub}")
    signed = json.dumps({"payload": base64.b64encode(p).decode(),
                         "signature": base64.b64encode(sk.sign(p)).decode()}).encode()
    payload(signed, pub, "languages", "new languages.json")
    for rel, data in new_files:  # packs first, the list that names them last
        dest = os.path.join(a.out, *rel.split("/"))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data)
        print("wrote", rel)
    with open(os.path.join(a.out, "languages.json"), "wb") as f:
        f.write(signed)
    print(f"languages.json: counter {body['counter']}, {len(new_files)} new packs, {len(entries)} entries")


def sign_body(sk, body):
    p = json.dumps(body, separators=(",", ":")).encode()
    return json.dumps({"payload": base64.b64encode(p).decode(), "signature": base64.b64encode(sk.sign(p)).decode()}).encode()


def cmd_resign(a):
    """After a key change: re-signs the live languages.json with the pinned key, counter one up,
    entries unchanged. It and the blocklist must check with the pinned or the previous key."""
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
    pub = base64.b64decode(open(a.pub, encoding="utf-8").read().strip())
    prev = base64.b64decode(open(a.previous_pub, encoding="utf-8").read().strip())
    sk = Ed25519PrivateKey.from_private_bytes(base64.b64decode(open(a.key, encoding="utf-8").read().strip()))
    if sk.public_key().public_bytes_raw() != pub:
        raise Fail(f"the signing key is not the pinned key in {a.pub}")

    def read(name, kind):
        raw = fetch(a.out, name)
        if raw is None:
            raise Fail(f"{name} is not in --out; run live.sh seed first")
        return check(raw, [pub, prev] + trusted(a), kind, name)

    bl = read("blocklist.json", "blocklist")
    lang = read("languages.json", "languages")
    # The plugins repo re-signs the blocklist; never ask for less than it has now.
    signed = sign_body(sk, dict(lang, counter=lang["counter"] + 1,
                                min_blocklist_counter=max(lang.get("min_blocklist_counter") or 0, bl["counter"])))
    body = payload(signed, pub, "languages", "languages.json")
    with open(os.path.join(a.out, "languages.json"), "wb") as f:
        f.write(signed)
    print(f"languages.json: re-signed, counter {body['counter']}, {len(body.get('entries') or [])} entries")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["sign", "resign"])
    ap.add_argument("--built", help="folder of built <code>.json files (app/frontend/lang-out)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--key", required=True)
    ap.add_argument("--live-url", default="https://api.holyarrs.com/addons/languages/")
    ap.add_argument("--replace-unreleased", default="", help="re-sign every pack of this app version, only while HolyArrs hasn't released it")
    ap.add_argument("--pub", default=os.path.join(ROOT, ".github", "keys", "main.pub"))
    ap.add_argument("--plugin-pub", default=os.path.join(ROOT, ".github", "keys", "plugin.pub"))
    ap.add_argument("--previous-pub", default=os.path.join(ROOT, ".github", "keys", "previous.pub"))
    a = ap.parse_args(argv)
    if a.command == "sign" and not a.built:
        ap.error("sign needs --built")
    try:
        {"sign": cmd_sign, "resign": cmd_resign}[a.command](a)
    except Fail as e:
        print("error:", e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
