"""Server hardening tests (2.2.0): caching, listings, paths, HEAD downloads,
history limits. Standard library only:  python -m unittest discover tests

Starts the real server on a free port and talks HTTP to it. test_server.py may
have imported server first - then its history folder is used, which is fine."""
import http.client
import json
import os
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = tempfile.mkdtemp(prefix="darts-test-")
os.environ["STATE_DIRECTORY"] = TMP
sys.path.insert(0, os.path.dirname(HERE))
import server  # noqa: E402  (needs STATE_DIRECTORY first)


class HardeningTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = server.Server(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def setUp(self):
        # A fresh allowance per test, so one test's requests do not limit the next.
        server.limiter._b.clear()
        server.history_limiter._b.clear()
        server.history_new_limiter._b.clear()

    def req(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        data = json.dumps(body).encode() if isinstance(body, dict) else body
        h = {"Content-Type": "application/json"} if data is not None else {}
        h.update(headers or {})
        c.request(method, path, body=data, headers=h)
        r = c.getresponse()
        out = r.status, dict(r.getheaders()), r.read()
        c.close()
        return out

    # --- static files --------------------------------------------------
    def test_index_and_versioned_files_cache(self):
        st, h, body = self.req("GET", "/")
        self.assertEqual(st, 200)
        self.assertIn("no-store", h["Cache-Control"])
        self.assertIn(b"?v=", body)
        st, h, _ = self.req("GET", "/main.js?v=1.2")
        self.assertEqual(st, 200)
        self.assertIn("immutable", h["Cache-Control"])

    def test_no_directory_listing(self):
        st, _, _ = self.req("GET", "/core/")
        self.assertEqual(st, 404)

    def test_js_stays_inside_static(self):
        outside = os.path.join(TMP, "secret.js")
        with open(outside, "w") as f:
            f.write("secret")
        # On Windows "C:/..." joins as an absolute path; elsewhere "//tmp/..." is the try.
        for path in ("/" + outside.replace("\\", "/"), "/" + outside.replace("\\", "/").lstrip("/")):
            st, _, body = self.req("GET", path)
            self.assertNotEqual(body, b"secret", path)

    def test_download_head(self):
        st, _, _ = self.req("HEAD", "/download/agent.py")
        self.assertEqual(st, 200)
        st, _, _ = self.req("HEAD", "/download/server.py")
        self.assertEqual(st, 404)


    # --- history -------------------------------------------------------


    def test_new_blobs_per_address_are_limited(self):
        codes = []
        for i in range(35):
            server.history_limiter._b.clear()      # only the new-blob limit is under test
            codes.append(self.req("POST", "/api/history",
                                  {"id": "%064x" % (1000 + i), "blob": "abc", "base": ""})[0])
        self.assertEqual(codes.count(429), 5)
        self.assertNotIn(507, codes)

    def test_prune_removes_only_old_blobs(self):
        os.makedirs(server.HISTORY_DIR, exist_ok=True)
        old, new = server.history_path("c" * 64), server.history_path("d" * 64)
        for p in (old, new):
            with open(p, "w") as f:
                f.write("x")
        long_ago = time.time() - server.HISTORY_MAX_AGE - 10
        os.utime(old, (long_ago, long_ago))
        server.history_prune()
        self.assertFalse(os.path.exists(old))
        self.assertTrue(os.path.exists(new))


if __name__ == "__main__":
    unittest.main()
