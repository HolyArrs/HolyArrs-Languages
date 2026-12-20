"""languages.py with a throwaway key: sign and resign."""
import base64
import bz2
import contextlib
import hashlib
import io
import json
import os
import sys
import tempfile
import unittest

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import languages  # noqa: E402


def signed(sk, body):
    p = json.dumps(body).encode()
    return json.dumps({"payload": base64.b64encode(p).decode(), "signature": base64.b64encode(sk.sign(p)).decode()})


class LanguagesTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = self.root = self.tmp.name
        self.built = os.path.join(d, "built")
        os.makedirs(self.built)
        self.site = os.path.join(d, "site")
        os.makedirs(self.site)
        self.sk = Ed25519PrivateKey.generate()
        raw = self.sk.private_bytes_raw()
        self.key, self.pub = os.path.join(d, "k"), os.path.join(d, "k.pub")
        open(self.key, "w").write(base64.b64encode(raw).decode())
        open(self.pub, "w").write(base64.b64encode(self.sk.public_key().public_bytes_raw()).decode())
        self.plugin_pub = self.pub
        open(os.path.join(self.site, "blocklist.json"), "w").write(signed(self.sk, {"kind": "blocklist", "counter": 3, "entries": []}))
        self.write("1.3.0")

    def tearDown(self):
        self.tmp.cleanup()

    def write(self, app, text="Hallo", second=None):
        for c in ("de", "pt-br"):
            with open(os.path.join(self.built, c + ".json"), "w") as f:
                json.dump({"lang": c, "app": app, "fit": "abc", "values": [text, second]}, f)

    def test_blocklist_entry_without_version_blocks_every_version(self):
        for entry in ({"id": "lang-de"}, {"id": "lang-de", "version": None}, {"id": "lang-de", "version": ""}):
            open(os.path.join(self.site, "blocklist.json"), "w").write(
                signed(self.sk, {"kind": "blocklist", "counter": 3, "entries": [entry]}))
            self.assertIn("on the blocklist", self.sign()[1], entry)
        open(os.path.join(self.site, "blocklist.json"), "w").write(
            signed(self.sk, {"kind": "blocklist", "counter": 3, "entries": [{"id": "lang-de", "version": "1.2.0"}]}))
        self.assertEqual(self.sign()[0], 0)

    def test_resign_after_a_key_change(self):
        self.assertEqual(self.sign()[0], 0)
        old, old_pub = self.sk, self.pub
        new = Ed25519PrivateKey.generate()
        open(self.key, "w").write(base64.b64encode(new.private_bytes_raw()).decode())
        self.pub = os.path.join(self.root, "new.pub")
        open(self.pub, "w").write(base64.b64encode(new.public_key().public_bytes_raw()).decode())
        self.assertEqual(self.run_cmd("resign", "--out", self.site, "--key", self.key, "--previous-pub", old_pub)[0], 0)
        p = self.listed()
        self.assertEqual((p["counter"], p["min_blocklist_counter"], len(p["entries"])), (2, 3, 2))

    def test_sign_with_language_key_over_plugin_signed_lists(self):
        self.assertEqual(self.sign()[0], 0)
        plug_pub = self.pub
        lang = Ed25519PrivateKey.generate()
        open(self.key, "w").write(base64.b64encode(lang.private_bytes_raw()).decode())
        self.pub = os.path.join(self.root, "lang.pub")
        open(self.pub, "w").write(base64.b64encode(lang.public_key().public_bytes_raw()).decode())
        self.write("1.4.0")
        code, err = self.run_cmd("sign", "--built", self.built, "--out", self.site, "--key", self.key,
                                 "--live-url", "", "--plugin-pub", plug_pub)
        self.assertEqual(code, 0, err)
        self.assertEqual(self.listed()["counter"], 2)

    def test_sign_reads_a_list_signed_with_the_previous_key(self):
        self.assertEqual(self.sign()[0], 0)
        old_pub = self.pub
        plug = Ed25519PrivateKey.generate()
        self.plugin_pub = os.path.join(self.root, "plug.pub")
        open(self.plugin_pub, "w").write(base64.b64encode(plug.public_key().public_bytes_raw()).decode())
        open(os.path.join(self.site, "blocklist.json"), "w").write(signed(plug, {"kind": "blocklist", "counter": 3, "entries": []}))
        new = Ed25519PrivateKey.generate()
        open(self.key, "w").write(base64.b64encode(new.private_bytes_raw()).decode())
        self.pub = os.path.join(self.root, "new.pub")
        open(self.pub, "w").write(base64.b64encode(new.public_key().public_bytes_raw()).decode())
        self.write("1.4.0")
        self.assertIn("does not match", self.sign()[1])
        code, err = self.run_cmd("sign", "--built", self.built, "--out", self.site, "--key", self.key,
                                 "--live-url", "", "--previous-pub", old_pub)
        self.assertEqual(code, 0, err)
        self.assertEqual(self.listed()["counter"], 2)
        languages.payload(open(os.path.join(self.site, "languages.json"), "rb").read(),
                          new.public_key().public_bytes_raw(), "languages", "x")

    def run_cmd(self, *args):
        err = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
            code = languages.main(["--plugin-pub", self.plugin_pub, *args, "--pub", self.pub])
        return code, err.getvalue()

    def sign(self):
        return self.run_cmd("sign", "--built", self.built, "--out", self.site, "--key", self.key, "--live-url", "")

    def listed(self):
        raw = json.load(open(os.path.join(self.site, "languages.json")))
        return json.loads(base64.b64decode(raw["payload"]))

    def test_sign_counter_and_immutability(self):
        self.assertEqual(self.sign()[0], 0)
        p = self.listed()
        self.assertEqual((p["kind"], p["counter"], p["min_blocklist_counter"]), ("languages", 1, 3))
        packed = open(os.path.join(self.site, "languages", "de", "1.3.0.json.bz2"), "rb").read()
        self.assertEqual(json.loads(bz2.decompress(packed))["lang"], "de")
        self.assertEqual(p["entries"][0]["size"], len(packed))
        self.assertIn("nothing to sign", self.sign()[1])
        self.write("1.3.0", text="Anders")
        self.assertIn("never changes", self.sign()[1])
        self.write("1.3.1")
        self.assertEqual(self.sign()[0], 0)
        self.assertEqual((self.listed()["counter"], len(self.listed()["entries"])), (2, 4))

    def test_refuses_another_key(self):
        other = Ed25519PrivateKey.generate()
        open(self.key, "w").write(base64.b64encode(other.private_bytes_raw()).decode())
        self.assertIn("not the pinned key", self.sign()[1])
        self.assertFalse(os.path.exists(os.path.join(self.site, "languages.json")))

    def test_refuses_bad_file(self):
        with open(os.path.join(self.built, "fr.json"), "w") as f:
            json.dump({"lang": "de", "app": "1.3.0", "fit": "x", "values": ["a"]}, f)
        self.assertIn("needs lang", self.sign()[1])


if __name__ == "__main__":
    unittest.main()
