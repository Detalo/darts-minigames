"""Tests for server.py - standard library only, like the server itself.

    python3 -m unittest discover tests

The server runs in a thread on a free port, with its history in a temporary
folder. Each test talks HTTP to it, the way a browser or an agent would.
"""
import http.client
import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# Must be set before the import: server.py reads it once at load time.
STATE = tempfile.mkdtemp(prefix="darts-test-")
os.environ["STATE_DIRECTORY"] = STATE
sys.path.insert(0, ROOT)
import server  # noqa: E402

# Generous limits: the tests come from one address in quick succession.
server.limiter = server.RateLimit(rate=1000.0, burst=1000)
server.history_limiter = server.RateLimit(rate=1000.0, burst=1000)
server.Handler.log_message = lambda *a: None      # keep the test output clean

# Two browsers' secret keys (see id_of() in server.py).
KEY_A = "AAAAAAAAAAAAAAAAAAAAAAAA"
KEY_B = "BBBBBBBBBBBBBBBBBBBBBBBB"


def setUpModule():
    global PORT, HTTPD
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    PORT = s.getsockname()[1]
    s.close()
    HTTPD = server.Server(("127.0.0.1", PORT), server.Handler)
    threading.Thread(target=HTTPD.serve_forever, daemon=True).start()


def tearDownModule():
    HTTPD.shutdown()
    HTTPD.server_close()


def request(method, path, body=None, headers=None, raw=None):
    """One request. Returns (status, headers, body as bytes)."""
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=5)
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    h = {"Content-Type": "application/json"} if data is not None else {}
    h.update(headers or {})
    c.request(method, path, body=data, headers=h)
    r = c.getresponse()
    out = (r.status, r.headers, r.read())
    c.close()
    return out


def post(path, body):
    status, _, data = request("POST", path, body)
    return status, json.loads(data or b"{}")


def get_json(path):
    status, _, data = request("GET", path)
    return status, json.loads(data)


def sse(path, count, timeout=3.0):
    """Read the first `count` events of an SSE stream, then hang up."""
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=timeout)
    c.request("GET", path)
    r = c.getresponse()
    assert r.status == 200, r.status
    events, end = [], time.time() + timeout
    while len(events) < count and time.time() < end:
        line = r.fp.readline().decode().strip()
        if line.startswith("data: "):
            events.append(json.loads(line[6:]))
    c.close()
    return events


class Static(unittest.TestCase):
    def test_index_versions_every_script_and_stylesheet(self):
        status, headers, body = request("GET", "/")
        self.assertEqual(status, 200)
        html = body.decode()
        self.assertIn('src="main.js?v=', html)
        self.assertIn('href="style.css?v=', html)

    def test_imports_in_modules_are_versioned(self):
        status, _, body = request("GET", "/main.js")
        self.assertEqual(status, 200)
        self.assertRegex(body.decode(), r'from "\./[^"]+\.js\?v=\d+\.\d+"')

    def test_security_headers(self):
        _, h, _ = request("GET", "/")
        self.assertEqual(h["X-Frame-Options"], "DENY")
        self.assertEqual(h["X-Content-Type-Options"], "nosniff")
        self.assertIn("default-src 'self'", h["Content-Security-Policy"])
        self.assertIn("no-store", h["Cache-Control"])
        self.assertNotIn("Python", h["Server"])

    def test_installable(self):
        status, h, body = request("GET", "/manifest.webmanifest")
        self.assertEqual(status, 200)
        self.assertTrue(h["Content-Type"].startswith("application/manifest+json"))
        manifest = json.loads(body)
        for icon in manifest["icons"]:
            status, h, _ = request("GET", "/" + icon["src"])
            self.assertEqual(status, 200, icon["src"])
            self.assertEqual(h["Content-Type"].split(";")[0], icon["type"], icon["src"])
        self.assertIn('rel="manifest"', request("GET", "/")[2].decode())
        self.assertEqual(request("GET", "/keep-awake.mp4")[1]["Content-Type"], "video/mp4")

    def test_nothing_outside_static_is_served(self):
        for path in ("/../server.py", "/..%2fserver.py", "/%2e%2e/server.py", "/core/../../server.py"):
            status, _, body = request("GET", path)
            self.assertNotIn(b"import hashlib", body, path)


class Agent(unittest.TestCase):
    CODE = "AGENTTEST1"

    def test_invalid_code_is_refused(self):
        for code in ("", "abc", "TOO-SHORT", "X" * 17):
            status, _ = post("/api/agent/state", {"code": code, "state": {}})
            self.assertEqual(status, 400, code)

    def test_state_must_be_an_object(self):
        status, _ = post("/api/agent/state", {"code": self.CODE, "state": [1, 2]})
        self.assertEqual(status, 400)

    def test_reported_state_can_be_read(self):
        post("/api/agent/state", {"code": self.CODE, "state": {"throws": []}, "board": "B1"})
        status, snap = get_json("/api/state?code=" + self.CODE.lower())
        self.assertEqual(status, 200)
        self.assertTrue(snap["agent"])
        self.assertEqual(snap["state"], {"throws": []})
        self.assertEqual(snap["board"], "B1")

    def test_commands_ride_back_with_the_next_report(self):
        code = "AGENTCMD01"
        status, _ = post("/api/cmd", {"code": code, "cmd": "reset"})
        self.assertEqual(status, 409, "no agent yet")
        post("/api/agent/state", {"code": code, "state": None})
        self.assertEqual(post("/api/cmd", {"code": code, "cmd": "reset"})[0], 200)
        self.assertEqual(post("/api/cmd", {"code": code, "cmd": "reset"})[0], 200)
        self.assertEqual(post("/api/cmd", {"code": code, "cmd": "rm -rf"})[0], 400)
        _, reply = post("/api/agent/state", {"code": code, "state": None})
        self.assertEqual(reply["cmds"], ["reset"], "a double click is sent once")
        _, reply = post("/api/agent/state", {"code": code, "state": None})
        self.assertEqual(reply["cmds"], [])

    def test_stream_starts_with_the_current_state(self):
        code = "AGENTSSE01"
        post("/api/agent/state", {"code": code, "state": {"n": 1}})
        first = sse("/api/stream?code=" + code, 1)[0]
        self.assertEqual(first["state"], {"n": 1})

    def test_report_endpoint_is_open_to_the_bookmark_once(self):
        status, h, _ = request("OPTIONS", "/api/agent/state")
        self.assertEqual(status, 204)
        self.assertEqual(h.get_all("Access-Control-Allow-Origin"), ["*"])
        status, h, _ = request("OPTIONS", "/api/history")
        self.assertEqual(status, 404)
        _, h, _ = request("GET", "/api/state?code=" + self.CODE)
        self.assertIsNone(h.get("Access-Control-Allow-Origin"))

    def test_too_large_body_is_refused(self):
        status, _, _ = request("POST", "/api/agent/state", raw=b"x" * (server.MAX_BODY + 1))
        self.assertEqual(status, 413)


class Lobby(unittest.TestCase):
    def test_chat_is_trimmed_and_rebuilt(self):
        code = "LOBBYCHAT1"
        status, reply = post("/api/lobby/send", {"code": code, "key": KEY_A, "payload": {
            "kind": "chat", "text": "  " + "x" * 500, "name": "n" * 50, "i": 9, "extra": "<b>"}})
        self.assertEqual(status, 200)
        msg = [e for e in sse("/api/lobby/stream?code=" + code, 2) if e.get("replay")][0]
        p = msg["payload"]
        self.assertEqual(set(p), {"kind", "text", "name", "i", "t"})
        self.assertEqual(len(p["text"]), server.MAX_CHAT_TEXT)
        self.assertEqual(len(p["name"]), server.MAX_CHAT_NAME)
        self.assertEqual(p["i"], 0)

    def test_empty_chat_line_is_refused(self):
        status, _ = post("/api/lobby/send", {"code": "LOBBYCHAT2", "key": KEY_A, "payload": {"kind": "chat", "text": "   "}})
        self.assertEqual(status, 400)

    def test_replay_comes_in_sequence_order(self):
        """The browser drops anything not newer than what it has seen - so the
        game state must not come after newer chat lines."""
        code = "LOBBYSEQ01"
        post("/api/lobby/send", {"code": code, "key": KEY_A, "payload": {"kind": "chat", "text": "one"}})
        post("/api/lobby/send", {"code": code, "key": KEY_A, "payload": {"kind": "state", "game": "x01", "g": {}}})
        post("/api/lobby/send", {"code": code, "key": KEY_A, "payload": {"kind": "chat", "text": "two"}})
        post("/api/lobby/send", {"code": code, "key": KEY_A, "payload": {"kind": "hello"}})     # passed on, not kept
        events = sse("/api/lobby/stream?code=%s&me=TEST" % code, 4)
        self.assertTrue(events[0]["hello"])
        replay = [e for e in events if e.get("replay")]
        self.assertEqual([e["payload"]["kind"] for e in replay], ["chat", "state", "chat"])
        seqs = [e["seq"] for e in replay]
        self.assertEqual(seqs, sorted(seqs))

    def test_only_the_latest_state_is_kept(self):
        code = "LOBBYSEQ02"
        for n in range(3):
            post("/api/lobby/send", {"code": code, "key": KEY_A, "payload": {"kind": "state", "n": n}})
        events = sse("/api/lobby/stream?code=" + code, 3)
        states = [e for e in events if e.get("replay")]
        self.assertEqual([e["payload"]["n"] for e in states], [2])

    def test_payload_must_be_an_object(self):
        status, _ = post("/api/lobby/send", {"code": "LOBBYBAD01", "key": KEY_A, "payload": "hi"})
        self.assertEqual(status, 400)


class LobbySender(unittest.TestCase):
    """The sender of a lobby message comes from the key, not from the body."""

    def test_id_matches_the_browser(self):
        # The same value as tests/js/sha256.test.mjs computes in the browser code.
        self.assertEqual(server.id_of("TESTKEY23456789ABCDEFGHJK"), "STHDTGAAK6XC")

    def test_without_a_valid_key_nothing_is_sent(self):
        for key in (None, "", "short", "lowercase-not-allowed-here-at-all", "I0" * 12):
            body = {"code": "LOBBYKEY01", "payload": {"kind": "state"}}
            if key is not None:
                body["key"] = key
            self.assertEqual(post("/api/lobby/send", body)[0], 400, key)

    def test_a_claimed_sender_is_ignored(self):
        code = "LOBBYKEY02"
        post("/api/lobby/send", {"code": code, "key": KEY_B, "from": server.id_of(KEY_A),
                                  "payload": {"kind": "state", "n": 1}})
        msg = [e for e in sse("/api/lobby/stream?code=" + code, 2) if e.get("replay")][0]
        self.assertEqual(msg["from"], server.id_of(KEY_B))

    def test_only_the_host_hands_out_seats_while_connected(self):
        code = "LOBBYSEAT1"
        host, other = server.id_of(KEY_A), server.id_of(KEY_B)
        seats = lambda key: post("/api/lobby/send", {"code": code, "key": key,
                                                      "payload": {"kind": "seats", "seats": ["X"]}})[0]
        self.assertEqual(seats(KEY_A), 200, "the first one to hand out seats is the host")
        # Keep the host's stream open in the background.
        c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=5)
        c.request("GET", "/api/lobby/stream?code=%s&me=%s" % (code, host))
        r = c.getresponse()
        r.fp.readline()
        deadline = time.time() + 3
        while host not in server.lobbies.ids(code) and time.time() < deadline:
            time.sleep(0.05)
        try:
            self.assertEqual(seats(KEY_B), 403, "a stranger with the code")
            self.assertEqual(seats(KEY_A), 200)
        finally:
            c.close()

    def test_someone_else_takes_over_seats_once_the_host_is_gone(self):
        """E.g. the host coming back from a new tab, with a new key."""
        lob = server.Lobbies()
        host, other = server.id_of(KEY_A), server.id_of(KEY_B)
        seats = lambda who: lob.send("TAKEOVER01", {"from": who, "payload": {"kind": "seats"}})
        seats(host)
        q, _, _ = lob.subscribe("TAKEOVER01", host)
        with self.assertRaises(server.NotOwner):
            seats(other)
        lob.unsubscribe("TAKEOVER01", q)
        seats(other)                                  # host gone: allowed, and now the owner
        q2, _, _ = lob.subscribe("TAKEOVER01", other)
        with self.assertRaises(server.NotOwner):
            seats(host)
        lob.unsubscribe("TAKEOVER01", q2)

    def test_stream_ids_must_look_like_ids(self):
        code = "LOBBYIDS01"
        events = sse("/api/lobby/stream?code=%s&me=%s" % (code, "<b>x</b>"), 1)
        self.assertEqual(events[0]["ids"], [])


class History(unittest.TestCase):
    HID = "a" * 64

    def test_round_trip_and_version_check(self):
        hid = "b" * 64
        self.assertEqual(get_json("/api/history?id=" + hid), (200, {"blob": "", "ver": ""}))
        status, reply = post("/api/history", {"id": hid, "blob": "abc_-1", "base": ""})
        self.assertEqual(status, 200)
        ver = reply["ver"]
        # A second device that did not know this version must not overwrite it.
        status, reply = post("/api/history", {"id": hid, "blob": "other", "base": ""})
        self.assertEqual(status, 409)
        self.assertEqual(reply["ver"], ver)
        status, _ = post("/api/history", {"id": hid, "blob": "newer", "base": ver})
        self.assertEqual(status, 200)
        self.assertEqual(get_json("/api/history?id=" + hid)[1]["blob"], "newer")
        self.assertTrue(os.path.exists(os.path.join(STATE, "history", hid + ".bin")))

    def test_invalid_id_or_blob_is_refused(self):
        self.assertEqual(get_json("/api/history?id=../../etc/passwd")[0], 400)
        self.assertEqual(post("/api/history", {"id": "z" * 64, "blob": "a"})[0], 400)
        self.assertEqual(post("/api/history", {"id": self.HID, "blob": "a b"})[0], 400)
        self.assertEqual(post("/api/history", {"id": self.HID, "blob": "<script>"})[0], 400)


class Download(unittest.TestCase):
    def test_agent_gets_the_address_it_was_downloaded_from(self):
        status, h, body = request("GET", "/download/agent.py", headers={"Host": "darts.test:8080"})
        self.assertEqual(status, 200)
        self.assertIn("attachment", h["Content-Disposition"])
        text = body.decode()
        self.assertIn('SERVER = "http://darts.test:8080"', text)
        self.assertNotIn(server.PLACEHOLDER_ORIGIN, text)

    def test_only_listed_files(self):
        for name in ("board.py", "agent.sh"):
            self.assertEqual(request("GET", "/download/" + name)[0], 200, name)
        for name in ("../server.py", "README.md", "agent"):
            self.assertEqual(request("GET", "/download/" + name)[0], 404, name)


class Limits(unittest.TestCase):
    def test_rate_limit_bucket(self):
        rl = server.RateLimit(rate=1.0, burst=3)
        self.assertEqual([rl.allow("x") for _ in range(4)], [True, True, True, False])
        self.assertTrue(rl.allow("y"), "buckets are per address")

    def test_forwarded_for_only_from_a_trusted_proxy(self):
        class Fake:
            headers = {"X-Forwarded-For": "1.2.3.4, 5.6.7.8"}
        f = Fake()
        f.client_address = ("127.0.0.1", 1)
        self.assertEqual(server.Handler.client_ip(f), "5.6.7.8")
        f.client_address = ("9.9.9.9", 1)
        self.assertEqual(server.Handler.client_ip(f), "9.9.9.9")


if __name__ == "__main__":
    unittest.main()
