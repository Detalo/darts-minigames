#!/usr/bin/env python3
"""Darts Minigames – web server for the minigame platform (standard library only).

The server never talks to a board. It does two things:

- it serves the frontend from static/
- it relays between agent and browser: an agent on a player's home network
  reports the board state under its code, and the same player's browser
  reads it back via SSE. Commands (start/stop/reset) travel the other way –
  they ride back as the reply to the agent's next report, so no port has to
  be open on the home network.

Anyone using a direct connection to the board (transport "direct" in the
browser) only needs the static files from here.

    python3 server.py            # http://localhost:8080  (PORT=... to change)

Behind nginx: turn proxy_buffering off for /api/stream, otherwise the SSE
stream never reaches the browser. Example in docs/CONNECTING.md.
"""
import hashlib
import json
import os
import queue
import re
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(HERE, "static")
AGENT = os.path.join(HERE, "agent")


def _build_id():
    """Identifies the deployed build: the newest file in the served
    directory, server.py included.

    It is appended to every versioned URL. The reason: the file time alone is
    not enough. What the server makes of a JS file also depends on what
    server.py does with it - if only the server changes, the file time stays
    the same, so does the URL, and a proxy in front keeps serving the old
    body. That is exactly what happened. A plain restart does not change the
    ID; a deployment does.
    """
    newest = 0.0
    for root, dirs, files in os.walk(STATIC):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        for f in files:
            try:
                newest = max(newest, os.path.getmtime(os.path.join(root, f)))
            except OSError:
                pass
    try:
        newest = max(newest, os.path.getmtime(os.path.abspath(__file__)))
    except OSError:
        pass
    return int(newest)


BUILD = _build_id()
PORT = int(os.environ.get("PORT", "8080"))

CODE_RE = re.compile(r"^[A-Z0-9]{6,16}$")

# Who sent a lobby message is not the browser's word for it. Each browser keeps
# a random secret key (sessionStorage) and sends it with every message; its
# public ID is derived from that key here. Nobody can send under someone
# else's ID without their key, and the key itself never goes to anyone else.
# The browser computes the same ID (core/sha256.js) - both sides must agree:
# the first 12 bytes of SHA-256(key), each mapped onto this alphabet.
ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
KEY_RE = re.compile(r"^[A-HJ-NP-Z2-9]{20,64}$")
ID_RE = re.compile(r"^[A-HJ-NP-Z2-9]{12}$")


def id_of(key):
    digest = hashlib.sha256(key.encode("ascii")).digest()
    return "".join(ID_ALPHABET[b % 32] for b in digest[:12])
COMMANDS = ("start", "stop", "reset")

# Limits. Without them a stranger can take the service down with a single
# large request or with lots of made-up rooms - both tested.
MAX_BODY = 64 * 1024        # a board state is a few hundred bytes
MAX_ROOMS = 200             # this many concurrent agents is plenty
MAX_SUBS_TOTAL = 120        # open SSE streams in total (one thread each)
MAX_SUBS_PER_ROOM = 8

# Chat. The history lives in the lobby's memory so a browser gets it back
# after a reload - which makes it the only place where the server keeps a
# user's text. Hence both limits are hard: 200 lobbies * 40 lines * 400
# characters is only a few MB even in the worst case.
CHAT_KEEP = 40              # lines a lobby keeps
MAX_CHAT_TEXT = 400         # characters per line, longer is cut off
MAX_CHAT_NAME = 20

# The agents and the instructions carry this address as the default. On
# download it is replaced by the address the site is currently reached
# under - so it always fits, even if the domain changes, and the other
# player only has to enter their board.
PLACEHOLDER_ORIGIN = os.environ.get("PLACEHOLDER_ORIGIN", "https://darts.example.org")

# Game history. The browser encrypts it before it gets here: all that lies
# here per device is an unreadable blob under an id derived from the player's
# secret code. Whoever reads this folder - us included - sees neither names
# nor games, only how many blobs there are and how big they are.
# Where it lives: systemd sets STATE_DIRECTORY (StateDirectory=darts-minigames),
# otherwise a folder next to the server.
HISTORY_DIR = os.path.join(os.environ.get("STATE_DIRECTORY") or os.path.join(HERE, "data"), "history")
HISTORY_ID_RE = re.compile(r"^[0-9a-f]{64}$")
HISTORY_BLOB_RE = re.compile(r"^[A-Za-z0-9_-]+$")
MAX_HISTORY_BODY = 768 * 1024   # one blob: a thousand games, packed, fit easily
MAX_HISTORY_FILES = 5000
# A blob nobody has written for this long is deleted. Without it the folder
# fills up with blobs from made-up ids and the server turns away new players.
HISTORY_MAX_AGE = int(os.environ.get("HISTORY_MAX_AGE_DAYS", "365")) * 86400

# Whose X-Forwarded-For may we believe? Behind nginx all requests otherwise
# come from the same address and rate limiting would be useless - but taking
# it unchecked would be just as wrong, the header can be forged.
TRUSTED_PROXIES = set(
    x.strip() for x in os.environ.get("TRUSTED_PROXIES", "127.0.0.1").split(",") if x.strip()
)


class RateLimit:
    """One bucket per address: rate requests per second, up to burst at once."""

    def __init__(self, rate, burst, cap=5000):
        self.rate, self.burst, self.cap = rate, burst, cap
        self._b = {}
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.time()
        with self._lock:
            if len(self._b) > self.cap:        # don't become a memory leak ourselves
                cutoff = now - 300
                for k in [k for k, v in self._b.items() if v[1] < cutoff]:
                    del self._b[k]
                if len(self._b) > self.cap:
                    self._b.clear()
            tokens, last = self._b.get(key, (float(self.burst), now))
            tokens = min(self.burst, tokens + (now - last) * self.rate)
            if tokens < 1.0:
                self._b[key] = (tokens, now)
                return False
            self._b[key] = (tokens - 1.0, now)
            return True


# An agent reports ~1x/s, a browser far less often. Chosen generously because
# without TRUSTED_PROXIES set, all requests appear to come from the proxy and
# then share the allowance. It costs nothing in security: against 32^8
# possible codes even 20/s is hopeless.
limiter = RateLimit(rate=20.0, burst=60)
# The history is written once after each game - nobody needs more.
history_limiter = RateLimit(rate=0.5, burst=10)
# A new device needs one new blob. Far more from one address is someone
# filling the folder with made-up ids.
history_new_limiter = RateLimit(rate=30 / 86400.0, burst=30)
_history_lock = threading.Lock()


def history_path(hid):
    return os.path.join(HISTORY_DIR, hid + ".bin")


def history_ver(blob):
    return hashlib.sha256(blob.encode()).hexdigest()[:16]


def history_get(hid):
    try:
        with open(history_path(hid), encoding="ascii") as f:
            blob = f.read()
    except OSError:
        return None
    return blob


def history_put(hid, blob, base, may_create=lambda: True):
    """Replace the blob - but only if the browser knew the version it is
    replacing (base). Otherwise, when two devices play with the same code,
    the second would not fetch the first one's history but overwrite it.
    Returns: (status, new version)."""
    with _history_lock:
        old = history_get(hid)
        if (history_ver(old) if old is not None else "") != (base or ""):
            return 409, history_ver(old) if old is not None else ""
        if old is None:
            if not may_create():
                return 429, ""
            os.makedirs(HISTORY_DIR, mode=0o700, exist_ok=True)
            if len(os.listdir(HISTORY_DIR)) >= MAX_HISTORY_FILES:
                history_prune()
                if len(os.listdir(HISTORY_DIR)) >= MAX_HISTORY_FILES:
                    return 507, ""
        tmp = history_path(hid) + ".tmp"
        with open(tmp, "w", encoding="ascii") as f:
            f.write(blob)
        os.replace(tmp, history_path(hid))
        return 200, history_ver(blob)


def history_prune(now=None):
    """Delete blobs (and stale .tmp files) not written for HISTORY_MAX_AGE.
    Called with the history lock held, only when the folder is full."""
    cutoff = (now or time.time()) - HISTORY_MAX_AGE
    for f in os.listdir(HISTORY_DIR):
        p = os.path.join(HISTORY_DIR, f)
        try:
            if os.path.getmtime(p) < cutoff:
                os.remove(p)
        except OSError:
            pass


class RoomsFull(Exception):
    pass


class NotOwner(Exception):
    pass


class Rooms:
    """One room per agent code: last state, pending commands, subscribers."""

    TTL = 30          # seconds without a report before the agent counts as gone
    SWEEP = 600       # how long a dead room is still kept

    def __init__(self):
        self._rooms = {}
        self._lock = threading.Lock()

    def _room(self, code, create=True):
        r = self._rooms.get(code)
        if r is None:
            if not create:
                return None
            if len(self._rooms) >= MAX_ROOMS:
                # Clear out the dead ones first, and only create if there is room afterwards.
                self._drop_dead(time.time())
                if len(self._rooms) >= MAX_ROOMS:
                    return None
            r = {"state": None, "board": "", "message": "", "seen": 0.0, "cmds": [], "subs": []}
            self._rooms[code] = r
        return r

    def _drop_dead(self, now):
        """Forget rooms with no agent and no watchers. Only call while
        holding the lock."""
        for code in [c for c, r in self._rooms.items()
                     if not r["subs"] and (now - r["seen"]) > self.SWEEP]:
            del self._rooms[code]

    def _snapshot(self, code, room):
        alive = (time.time() - room["seen"]) < self.TTL
        return {"code": code, "agent": alive,
                "state": room["state"] if alive else None,
                "board": room["board"] if alive else "",
                "message": room["message"] if alive else ""}

    def snapshot(self, code):
        with self._lock:
            r = self._rooms.get(code)
            if r is None:
                return {"code": code, "agent": False, "state": None, "board": "", "message": ""}
            return self._snapshot(code, r)

    # --- Agent ----------------------------------------------------------
    def push(self, code, state, board, message):
        """Take over the state and distribute it.

        Returns the pending commands and whether any browser is attached to
        this room at all. If none is, the agent may hold back – nobody is
        waiting for its reports."""
        with self._lock:
            r = self._room(code)
            if r is None:
                raise RoomsFull()
            r["state"] = state
            r["board"] = board
            r["message"] = message
            r["seen"] = time.time()
            cmds, r["cmds"] = r["cmds"], []
            payload = self._snapshot(code, r)
            subs = list(r["subs"])
        for q in subs:
            try:
                q.put_nowait(payload)
            except queue.Full:
                pass
        return cmds, bool(subs)

    # --- Browser --------------------------------------------------------
    def command(self, code, cmd):
        with self._lock:
            r = self._rooms.get(code)
            if r is None or (time.time() - r["seen"]) >= self.TTL:
                return False
            if cmd not in r["cmds"]:          # don't stack double clicks
                r["cmds"].append(cmd)
            return True

    def subscribe(self, code):
        """Returns None if enough streams are already open - each one costs
        a thread, and the machine does not have unlimited threads."""
        q = queue.Queue(maxsize=100)
        with self._lock:
            if sum(len(r["subs"]) for r in self._rooms.values()) >= MAX_SUBS_TOTAL:
                return None
            r = self._room(code)
            if r is None or len(r["subs"]) >= MAX_SUBS_PER_ROOM:
                return None
            r["subs"].append(q)
        return q

    def unsubscribe(self, code, q):
        with self._lock:
            r = self._rooms.get(code)
            if r and q in r["subs"]:
                r["subs"].remove(q)

    def sweep(self):
        """Forget rooms with neither an agent nor a browser attached."""
        with self._lock:
            self._drop_dead(time.time())

    def count(self):
        with self._lock:
            return len(self._rooms)


class Lobbies:
    """One meeting point per lobby code for two browsers.

    Unlike the agent rooms, this is not about a board but about the game
    state: whoever is throwing sends it, the other one receives it.

    Two things are kept and replayed straight away to a newly joining stream
    (each marked replay=True so the browser can tell them apart from fresh
    messages):

      * the **last game state** - otherwise a joining or freshly reloaded
        browser would see nothing until the next dart;
      * the **chat history** of the last CHAT_KEEP lines - an F5 should not
        wipe the conversation.

    The two are kept apart: a chat line must not push out the game state,
    otherwise after some chatting the state would no longer be replayed.

    On top of that the lobby announces every change in presence to everyone
    on its own (presence). Without it the host would only learn at the next
    dart that the other player is there at all."""

    SWEEP = 1800

    def __init__(self):
        self._l = {}
        self._lock = threading.Lock()

    def _new(self, now):
        # who: the browser's id per stream - so the host sees who is there
        # right now, not only how many. seats: the last seat assignment.
        # owner: the ID that may hand out seats - the one who sent the first
        # seat assignment, i.e. whoever opened the lobby.
        return {"msg": None, "seats": None, "chat": [], "seen": now, "subs": [],
                "who": {}, "seq": 0, "owner": ""}

    def _drop_dead(self, now):
        for code in [c for c, v in self._l.items()
                     if not v["subs"] and (now - v["seen"]) > self.SWEEP]:
            del self._l[code]

    @staticmethod
    def _fan(subs, msg):
        """Distribute to all listeners. A full bucket is skipped - that stream
        is stuck anyway, and we must not block here."""
        for q in subs:
            try:
                q.put_nowait(msg)
            except queue.Full:
                pass

    def send(self, code, msg):
        """Store a message and distribute it to all listeners.

        Returns the number of listeners and the sequence number. The number
        goes back to the sender and to everyone in the stream: the browser
        uses it to spot duplicates when a dropped SSE stream reconnects and
        receives the history a second time."""
        now = time.time()
        kind = msg["payload"].get("kind") if isinstance(msg.get("payload"), dict) else None
        with self._lock:
            v = self._l.get(code)
            if v is None:
                if len(self._l) >= MAX_ROOMS:
                    self._drop_dead(now)
                    if len(self._l) >= MAX_ROOMS:
                        raise RoomsFull()
                v = self._new(now)
                self._l[code] = v
            # Seats: the owner hands them out. Someone else only while the
            # owner has no stream open - then they take over: the host who
            # closed the tab and came back with a new one, or a restarted
            # server. A stranger with the code cannot reassign the seats under
            # a connected host.
            if kind == "seats" and v["owner"] and v["owner"] != msg.get("from") \
                    and v["owner"] in v["who"].values():
                raise NotOwner()
            v["seq"] += 1
            v["seen"] = now
            msg = dict(msg, seq=v["seq"])
            # Only what a newly joining stream needs is kept: the last game
            # state and the chat. Everything else (such as the short
            # "this is my name" introduction) is passed through and forgotten -
            # otherwise it would push the game state out of its single slot.
            if kind == "chat":
                v["chat"].append(msg)
                del v["chat"][:-CHAT_KEEP]
            elif kind == "state":
                v["msg"] = msg
            elif kind == "seats":
                v["seats"] = msg
                v["owner"] = msg.get("from") or v["owner"]
            subs = list(v["subs"])
        self._fan(subs, msg)
        return len(subs), msg["seq"]

    def subscribe(self, code, who=""):
        """Subscribe. Returns our own bucket, what is kept (last game state,
        seat assignment) and the chat history - all of it may go out
        straight away."""
        q = queue.Queue(maxsize=100)
        with self._lock:
            if sum(len(v["subs"]) for v in self._l.values()) >= MAX_SUBS_TOTAL:
                return None, None, []
            v = self._l.get(code)
            if v is None:
                if len(self._l) >= MAX_ROOMS:
                    return None, None, []
                v = self._new(time.time())
                self._l[code] = v
            if len(v["subs"]) >= MAX_SUBS_PER_ROOM:
                return None, None, []
            v["subs"].append(q)
            v["who"][q] = who
            kept = [m for m in (v["msg"], v["seats"]) if m]
            return q, kept, list(v["chat"])

    def unsubscribe(self, code, q):
        with self._lock:
            v = self._l.get(code)
            if v and q in v["subs"]:
                v["subs"].remove(q)
                v["who"].pop(q, None)

    def announce(self, code):
        """Tell everyone how many are listening right now. Called after
        subscribing and after unsubscribing; a stream that only notices on
        its next write that its browser is gone corrects itself this way."""
        with self._lock:
            v = self._l.get(code)
            subs = list(v["subs"]) if v else []
            ids = self._ids(v)
        self._fan(subs, {"presence": True, "peers": len(subs), "ids": ids})

    @staticmethod
    def _ids(v):
        """The connected ids, each once - a browser that reloads briefly has
        two streams until the old one drops off at the next keep-alive."""
        if not v:
            return []
        out = []
        for q in v["subs"]:
            w = v["who"].get(q) or ""
            if w and w not in out:
                out.append(w)
        return out

    def peers(self, code):
        with self._lock:
            v = self._l.get(code)
            return len(v["subs"]) if v else 0

    def ids(self, code):
        with self._lock:
            return self._ids(self._l.get(code))


rooms = Rooms()
lobbies = Lobbies()


def valid_code(code):
    return bool(code) and bool(CODE_RE.match(code))


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    # Don't reveal which Python version runs here.
    server_version = "Darts Minigames"
    sys_version = ""

    # Python's guess for these is missing or too vague on some systems.
    extensions_map = dict(SimpleHTTPRequestHandler.extensions_map, **{
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".mp4": "video/mp4",
    })

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=STATIC, **kw)

    def client_ip(self):
        """The address rate limiting counts against. Behind a known proxy the
        last entry of X-Forwarded-For, otherwise the direct peer - a foreign
        header must not be able to override anything."""
        peer = self.client_address[0]
        if peer in TRUSTED_PROXIES:
            xff = self.headers.get("X-Forwarded-For")
            if xff:
                return xff.split(",")[-1].strip()[:45]
        return peer

    def list_directory(self, path):
        """No directory listings - only the files the page links to."""
        self.send_error(404)
        return None

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    # The report endpoint may be called from the Board Manager's page - that is
    # the only way the bookmark (see docs/CONNECTING.md, option 2) can do
    # without a downloaded script. Everything else stays same-origin: nothing
    # here is meant to be read by a foreign document.
    # This is harmless because the endpoint gives away no secret - it accepts
    # a state, and whoever does that has to know the code anyway. Without
    # credentials (no cookies, no credentials mode) a foreign page cannot
    # impersonate anyone with it either.
    OPEN = ("/api/agent/state",)

    def do_OPTIONS(self):
        """The browser's preflight request for the report endpoint."""
        path = urlparse(self.path).path
        if path not in self.OPEN:
            return self.send_error(404)
        self.send_response(204)
        # end_headers sets Allow-Origin for this path - not again here,
        # otherwise the header appears twice and the browser discards it.
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def end_headers(self):
        if urlparse(self.path).path in self.OPEN:
            self.send_header("Access-Control-Allow-Origin", "*")
        # A versioned file (?v=...) never changes under its URL, so it may stay
        # cached for good. Everything else - the page, the API - must not be
        # cached, otherwise the browser shows stale scores.
        if "?v=" in self.path and not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        else:
            self.send_header("Cache-Control", "no-store, must-revalidate")
        # The site loads nothing from foreign servers and belongs in no
        # foreign frame. The proxy in front is welcome to repeat this.
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; connect-src 'self' http: https:; "
                         "img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
                         "base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        super().end_headers()

    def _too_many(self):
        self._json(429, {"error": "too many requests"})

    def _rate_ok(self):
        if limiter.allow(self.client_ip()):
            return True
        self._too_many()
        return False

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self, limit=MAX_BODY):
        """Reads the body - but only up to MAX_BODY. Without a limit a single
        large request takes the service down; measured and fixed."""
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return None
        if n < 0 or n > limit:
            return None
        if not n:
            return {}
        try:
            d = json.loads(self.rfile.read(n))
        except ValueError:
            return {}
        return d if isinstance(d, dict) else {}

    def _code(self, source):
        return str(source.get("code") or "").strip().upper()

    # --- POST -----------------------------------------------------------
    def do_POST(self):
        path = urlparse(self.path).path
        if not self._rate_ok():
            return
        big = path == "/api/history"
        body = self._body(MAX_HISTORY_BODY if big else MAX_BODY)   # always read it, otherwise keep-alive chokes
        if body is None:
            return self._json(413, {"error": "request too large"})

        if big:
            if not history_limiter.allow(self.client_ip()):
                return self._too_many()
            hid = str(body.get("id") or "")
            blob = str(body.get("blob") or "")
            if not HISTORY_ID_RE.match(hid) or not HISTORY_BLOB_RE.match(blob):
                return self._json(400, {"error": "invalid"})
            try:
                ip = self.client_ip()
                code, ver = history_put(hid, blob, str(body.get("base") or ""),
                                        lambda: history_new_limiter.allow(ip))
            except OSError:
                return self._json(503, {"error": "saving failed"})
            if code == 507:
                return self._json(507, {"error": "server is full"})
            if code == 429:
                return self._too_many()
            return self._json(code, {"ok": code == 200, "ver": ver})

        if path == "/api/agent/state":
            code = self._code(body)
            if not valid_code(code):
                return self._json(400, {"error": "invalid Agent ID"})
            state = body.get("state")
            if state is not None and not isinstance(state, dict):
                return self._json(400, {"error": "state must be an object"})
            rooms.sweep()
            board = str(body.get("board") or "")[:40]
            message = str(body.get("message") or "")[:200]
            try:
                cmds, watched = rooms.push(code, state, board, message)
            except RoomsFull:
                return self._json(503, {"error": "server is busy"})
            return self._json(200, {"ok": True, "cmds": cmds, "watched": watched})

        if path == "/api/lobby/send":
            code = self._code(body)
            if not valid_code(code):
                return self._json(400, {"error": "invalid lobby code"})
            payload = body.get("payload")
            if not isinstance(payload, dict):
                return self._json(400, {"error": "payload must be an object"})
            if payload.get("kind") == "chat":
                # A chat line stays in memory, a game state does not. So it is
                # rebuilt here instead of passed through: only the three
                # fields, both trimmed, and the time from the server - the
                # sender's clock will otherwise be wrong or missing at some point.
                text = str(payload.get("text") or "").strip()[:MAX_CHAT_TEXT]
                if not text:
                    return self._json(400, {"error": "empty message"})
                payload = {"kind": "chat", "text": text,
                           "name": str(payload.get("name") or "")[:MAX_CHAT_NAME],
                           "i": payload.get("i") if payload.get("i") in (0, 1, 2, 3) else 0,
                           "t": time.time()}
            # The sender is whoever holds the key - not what the body claims.
            key = str(body.get("key") or "")
            if not KEY_RE.match(key):
                return self._json(400, {"error": "missing key - reload the page"})
            who = id_of(key)
            try:
                n, seq = lobbies.send(code, {"from": who, "payload": payload})
            except NotOwner:
                return self._json(403, {"error": "only the host hands out seats"})
            except RoomsFull:
                return self._json(503, {"error": "server is busy"})
            return self._json(200, {"ok": True, "peers": n, "seq": seq})

        if path == "/api/cmd":
            code = self._code(body)
            cmd = str(body.get("cmd") or "").strip()
            if not valid_code(code):
                return self._json(400, {"error": "invalid Agent ID"})
            if cmd not in COMMANDS:
                return self._json(400, {"error": "unknown command"})
            if not rooms.command(code, cmd):
                return self._json(409, {"error": "no agent for this Agent ID"})
            return self._json(200, {"ok": True})

        self._json(404, {"error": "unknown"})

    # --- GET ------------------------------------------------------------
    def do_GET(self):
        u = urlparse(self.path)
        if u.path in ("/", "/index.html"):
            return self._index()
        if u.path.startswith("/api/") and not self._rate_ok():
            return
        if u.path == "/api/lobby/stream":
            qs = parse_qs(u.query)
            code = str((qs.get("code") or [""])[0]).strip().upper()
            if not valid_code(code):
                return self._json(400, {"error": "invalid lobby code"})
            me = str((qs.get("me") or [""])[0])
            me = me if ID_RE.match(me) else ""
            return self._lobby_stream(code, me)
        if u.path == "/api/history":
            hid = str((parse_qs(u.query).get("id") or [""])[0])
            if not HISTORY_ID_RE.match(hid):
                return self._json(400, {"error": "invalid"})
            blob = history_get(hid)
            if blob is None:
                return self._json(200, {"blob": "", "ver": ""})
            return self._json(200, {"blob": blob, "ver": history_ver(blob)})
        if u.path.startswith("/download/"):
            return self._download(u.path[len("/download/"):])
        if u.path.endswith(".js") and ".." not in u.path:
            # Without the leading slash, so it stays under STATIC.
            if self._js(u.path.lstrip("/")):
                return
        if u.path in ("/api/state", "/api/stream"):
            code = str((parse_qs(u.query).get("code") or [""])[0]).strip().upper()
            if not valid_code(code):
                return self._json(400, {"error": "invalid Agent ID"})
            if u.path == "/api/state":
                return self._json(200, rooms.snapshot(code))
            return self._stream(code)
        super().do_GET()

    def do_HEAD(self):
        """Only for /download/: the page asks whether the Windows package is
        there before offering it. Everything else as usual."""
        u = urlparse(self.path)
        if not u.path.startswith("/download/"):
            return super().do_HEAD()
        name = u.path[len("/download/"):]
        ok = name in self.DOWNLOADS and os.path.isfile(os.path.join(AGENT, name))
        self.send_response(200 if ok else 404)
        self.send_header("Content-Length", "0")
        self.end_headers()

    # "from './x.js'" or "from '../x.js'" in a JS file.
    JS_IMPORT = re.compile(r'(from\s+["\'])(\.{1,2}/[^"\']+\.js)(["\'])')

    def _js(self, rel):
        """Serve JS and append the target's file time to every import.

        index.html has had this treatment for a long time; the modules among
        themselves had not - and that is exactly where a proxy got stuck,
        serving the old core/players.js while index.html was new. With the
        time in the URL, every changed file is a new URL."""
        full = os.path.realpath(os.path.join(STATIC, rel))
        # Never leave static/: on Windows os.path.join takes "C:/..." as absolute.
        if not full.startswith(os.path.realpath(STATIC) + os.sep):
            return False
        try:
            with open(full, encoding="utf-8") as f:
                src = f.read()
        except OSError:
            return False
        base = os.path.dirname(full)

        def stamp(m):
            target = os.path.normpath(os.path.join(base, m.group(2)))
            try:
                v = int(os.path.getmtime(target))
            except OSError:
                return m.group(0)
            return "%s%s?v=%d.%d%s" % (m.group(1), m.group(2), v, BUILD, m.group(3))

        body = self.JS_IMPORT.sub(stamp, src).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        return True

    # The files a player needs for the agent. They live next to server.py,
    # not under static/ - hence this explicit list instead of a directory:
    # anything not listed here is not served.
    DOWNLOADS = {
        "agent.py": "text/x-python",
        "board.py": "text/x-python",
        "agent.ps1": "text/plain",
        "agent.sh": "text/x-shellscript",
        "start-agent.cmd": "text/plain",
        "start-agent-python.cmd": "text/plain",
        "start-agent.command": "text/plain",
        "start-agent-shell.command": "text/plain",
        # Not shipped in the repo, but built on the server:
        # sh tools/build-windows-package.sh
        "darts-minigames-agent-windows.zip": "application/zip",
    }

    def public_origin(self):
        """Under which address does the visitor see this site?

        Behind the proxy the Host header holds the real domain and the way
        there is https; called directly it holds a name with a port and it is
        http. The port tells the two apart - an X-Forwarded-Proto from our own
        proxy takes precedence over this rule of thumb, a foreign header does not."""
        host = (self.headers.get("Host") or "").strip()
        if not host:
            return PLACEHOLDER_ORIGIN
        proto = ""
        if self.client_address[0] in TRUSTED_PROXIES:
            proto = (self.headers.get("X-Forwarded-Proto") or "").strip().lower()
        if proto not in ("http", "https"):
            proto = "http" if ":" in host else "https"
        return "%s://%s" % (proto, host)

    def _download(self, name):
        """Offer the agent files for download.

        Without this every other player would have to get the files from
        somewhere else - and the instructions could not say where from. The
        browser should save them rather than display them, hence
        Content-Disposition."""
        ctype = self.DOWNLOADS.get(name)
        if not ctype:
            return self.send_error(404, "unknown file")
        try:
            with open(os.path.join(AGENT, name), "rb") as f:
                body = f.read()
        except OSError:
            return self.send_error(404, "file missing")
        # Swap the default address for the real one. This affects the line in
        # the agents and every example in the instructions - but only in text:
        # in a compressed file search-and-replace would not replace, it would
        # destroy. That is why the Windows package gets its address at build
        # time (tools/build-windows-package.sh).
        origin = self.public_origin()
        if ctype.startswith("text/") and origin != PLACEHOLDER_ORIGIN:
            body = body.replace(PLACEHOLDER_ORIGIN.encode(), origin.encode())
        self.send_response(200)
        # Charset only on text - on a ZIP it would be meaningless.
        self.send_header("Content-Type",
                         ctype + "; charset=utf-8" if ctype.startswith("text/") else ctype)
        self.send_header("Content-Disposition", 'attachment; filename="%s"' % name)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.end_headers()
        self.wfile.write(body)

    def _index(self):
        """Serve index.html and append the file time to every js/css reference,
        so the browser is sure to reload after a change."""
        p = os.path.join(STATIC, "index.html")
        with open(p, encoding="utf-8") as f:
            html = f.read()

        def stamp(m):
            f = m.group(2)
            try:
                v = int(os.path.getmtime(os.path.join(STATIC, f)))
            except OSError:
                return m.group(0)
            return '%s%s?v=%d.%d"' % (m.group(1), f, v, BUILD)

        html = re.sub(r'(src=")([^"?]+\.js)"', stamp, html)
        html = re.sub(r'(href=")([^"?]+\.css)"', stamp, html)
        body = html.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _stream(self, code):
        q = rooms.subscribe(code)
        if q is None:
            return self._json(503, {"error": "too many open streams"})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")    # nginx: don't buffer this stream
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self._sse(rooms.snapshot(code))
            while True:
                try:
                    self._sse(q.get(timeout=10))
                except queue.Empty:
                    # Nothing from the agent: keep the connection open and let
                    # the browser know whether the agent is still reporting.
                    snap = rooms.snapshot(code)
                    if not snap["agent"]:
                        self._sse(snap)
                    else:
                        self.wfile.write(b": ping\n\n")
                        self.wfile.flush()
        except Exception:
            pass
        finally:
            rooms.unsubscribe(code, q)

    def _lobby_stream(self, code, me=""):
        """SSE for a lobby. The last state goes out straight away, so a
        joining browser does not have to wait for the next dart."""
        q, kept, chat = lobbies.subscribe(code, me)
        if q is None:
            return self._json(503, {"error": "lobby full or server busy"})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self._sse({"hello": True, "code": code, "peers": lobbies.peers(code),
                       "ids": lobbies.ids(code)})
            # Replay what the lobby has kept. replay=True tells the browser:
            # this is the past - so it may accept its own messages here (after
            # an F5 it no longer knows them), and whatever it has already seen
            # by sequence number it discards.
            #
            # Sorted by sequence number, and that is not cosmetic: the browser
            # discards anything not greater than the highest number it has
            # already seen. If the chat came first - it is usually newer than
            # the last dart - the game state would fall off the end and the
            # match would be gone after the reload.
            for m in sorted(chat + kept, key=lambda m: m["seq"]):
                self._sse(dict(m, replay=True))
            lobbies.announce(code)
            while True:
                try:
                    self._sse(q.get(timeout=4))
                except queue.Empty:
                    # The ping does not just keep the connection open, it is
                    # also the only place where a stream notices that its
                    # browser is gone - nothing writes here before that. Until
                    # then it counts as present and takes one of the
                    # MAX_SUBS_PER_ROOM slots. Hence short: someone reloading
                    # several times in a row should not lock themselves out.
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
        except Exception:
            pass
        finally:
            lobbies.unsubscribe(code, q)
            lobbies.announce(code)

    def _sse(self, obj):
        self.wfile.write(("data: %s\n\n" % json.dumps(obj)).encode())
        self.wfile.flush()


class Server(ThreadingHTTPServer):
    # The default of 5 is too small for a publicly reachable service: even a
    # handful of simultaneous connections makes the rest bounce off.
    request_queue_size = 128
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    bind = os.environ.get("BIND", "0.0.0.0")
    print("Darts Minigames running on http://%s:%d" % (bind, PORT))
    if TRUSTED_PROXIES != {"127.0.0.1"}:
        print("trusted proxies: %s" % ", ".join(sorted(TRUSTED_PROXIES)))
    try:
        Server((bind, PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
