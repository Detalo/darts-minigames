#!/usr/bin/env python3
"""Darts Minigames – Webserver der Minispiel-Plattform (nur Standardbibliothek).

Der Server spricht nie mit einem Board. Er tut zwei Dinge:

- er liefert das Frontend aus static/
- er vermittelt zwischen Agent und Browser: ein Agent im Heimnetz eines
  Spielers meldet den Board-Zustand unter seinem Code an, der Browser
  desselben Spielers liest ihn per SSE wieder aus. Befehle (start/stop/reset)
  gehen den Weg rueckwaerts – sie reisen als Antwort auf die naechste
  Meldung des Agenten, damit im Heimnetz kein Port offen sein muss.

Wer direkt zum Board verbindet (Transport "direct" im Browser), braucht von
hier nur die statischen Dateien.

    python3 server.py            # http://localhost:8080  (PORT=... zum Aendern)

Hinter nginx: proxy_buffering fuer /api/stream ausschalten, sonst kommt der
SSE-Strom nie beim Browser an. Beispiel in docs/ANBINDUNG.md.
"""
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
    """Kennung des ausgelieferten Standes: die juengste Datei im Auslieferungs-
    verzeichnis, server.py eingeschlossen.

    Sie haengt an jeder versionierten Adresse. Der Grund: die Dateizeit allein
    genuegt nicht. Was der Server aus einer JS-Datei macht, haengt auch davon ab,
    was server.py damit tut - aendert sich nur der Server, bleibt die Dateizeit
    gleich, die Adresse gleich, und ein Proxy davor liefert weiter den alten
    Koerper. Genau das ist passiert. Ein blosser Neustart aendert die Kennung
    dagegen nicht, ein Ausrollen schon.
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
COMMANDS = ("start", "stop", "reset")

# Grenzen. Ohne sie kann ein Fremder den Dienst mit einer einzigen grossen
# Anfrage oder mit vielen erfundenen Raeumen umbringen - beides geprueft.
MAX_BODY = 64 * 1024        # ein Board-Zustand ist ein paar hundert Byte
MAX_ROOMS = 200             # so viele gleichzeitige Agenten reichen bei Weitem
MAX_SUBS_TOTAL = 120        # offene SSE-Stroeme insgesamt (je einer ein Thread)
MAX_SUBS_PER_ROOM = 8

# Chat. Der Verlauf liegt im Arbeitsspeicher der Lobby, damit ihn ein Browser
# nach einem Neuladen wiederbekommt - er ist also die einzige Stelle, an der
# der Server Text eines Nutzers aufhebt. Deshalb sind beide Grenzen hart:
# 200 Lobbys * 40 Zeilen * 400 Zeichen sind auch im schlimmsten Fall wenige MB.
CHAT_KEEP = 40              # Zeilen, die eine Lobby vorhaelt
MAX_CHAT_TEXT = 400         # Zeichen je Zeile, laenger wird abgeschnitten
MAX_CHAT_NAME = 20

# In den Agenten und in der Anleitung steht diese Adresse als Vorgabe. Beim
# Herunterladen wird sie durch die Adresse ersetzt, unter der die Seite gerade
# erreicht wird - so passt sie immer, auch wenn die Domain sich aendert, und der
# Mitspieler muss nur noch sein Board eintragen.
PLACEHOLDER_ORIGIN = os.environ.get("PLACEHOLDER_ORIGIN", "https://darts.example.org")

# Wem duerfen wir X-Forwarded-For glauben? Hinter nginx kommen sonst alle
# Anfragen von derselben Adresse und die Ratenbegrenzung waere wirkungslos -
# ungepruefte Uebernahme waere aber genauso falsch, der Kopf ist faelschbar.
TRUSTED_PROXIES = set(
    x.strip() for x in os.environ.get("TRUSTED_PROXIES", "127.0.0.1").split(",") if x.strip()
)


class RateLimit:
    """Ein Eimer je Adresse: rate Anfragen je Sekunde, bis zu burst am Stueck."""

    def __init__(self, rate, burst, cap=5000):
        self.rate, self.burst, self.cap = rate, burst, cap
        self._b = {}
        self._lock = threading.Lock()

    def allow(self, key):
        now = time.time()
        with self._lock:
            if len(self._b) > self.cap:        # nicht selbst zum Speicherleck werden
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


# Ein Agent meldet ~1x/s, ein Browser deutlich seltener. Grosszuegig gewaehlt,
# weil ohne gesetztes TRUSTED_PROXIES alle Anfragen vom Proxy zu kommen scheinen
# und sich das Kontingent dann teilen. Fuer die Sicherheit kostet das nichts:
# gegen 32^8 moegliche Codes ist auch 20/s vollkommen aussichtslos.
limiter = RateLimit(rate=20.0, burst=60)


class RoomsFull(Exception):
    pass


class Rooms:
    """Ein Raum je Agenten-Code: letzter Zustand, offene Befehle, Abonnenten."""

    TTL = 30          # Sekunden ohne Meldung, dann gilt der Agent als weg
    SWEEP = 600       # so lange wird ein toter Raum noch aufgehoben

    def __init__(self):
        self._rooms = {}
        self._lock = threading.Lock()

    def _room(self, code, create=True):
        r = self._rooms.get(code)
        if r is None:
            if not create:
                return None
            if len(self._rooms) >= MAX_ROOMS:
                # Erst die toten wegraeumen, und nur wenn danach Platz ist, anlegen.
                self._drop_dead(time.time())
                if len(self._rooms) >= MAX_ROOMS:
                    return None
            r = {"state": None, "board": "", "message": "", "seen": 0.0, "cmds": [], "subs": []}
            self._rooms[code] = r
        return r

    def _drop_dead(self, now):
        """Raeume ohne Agenten und ohne Zuschauer vergessen. Ruft nur auf, wer
        den Lock haelt."""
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
        """Zustand uebernehmen und verteilen.

        Zurueck gehen die offenen Befehle und die Auskunft, ob ueberhaupt ein
        Browser an diesem Raum haengt. Haengt keiner, darf der Agent sich
        zurueckhalten – niemand wartet auf seine Meldungen."""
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
            if cmd not in r["cmds"]:          # doppelte Klicks nicht stapeln
                r["cmds"].append(cmd)
            return True

    def subscribe(self, code):
        """Gibt None zurueck, wenn schon genug Stroeme offen sind - jeder kostet
        einen Thread, und davon hat die Maschine nicht beliebig viele."""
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
        """Raeume vergessen, an denen weder ein Agent noch ein Browser haengt."""
        with self._lock:
            self._drop_dead(time.time())

    def count(self):
        with self._lock:
            return len(self._rooms)


class Lobbies:
    """Ein Treffpunkt je Lobby-Code fuer zwei Browser.

    Anders als bei den Agenten-Raeumen geht es hier nicht um ein Board, sondern
    um den Spielstand: Wer gerade wirft, schickt ihn, der andere bekommt ihn.

    Zwei Dinge werden aufgehoben und einem neu hinzukommenden Strom sofort
    nachgeliefert (jeweils mit replay=True markiert, damit der Browser sie von
    frischen Nachrichten unterscheiden kann):

      * der **letzte Spielstand** - sonst saehe ein beitretender oder gerade neu
        geladener Browser bis zum naechsten Wurf gar nichts;
      * der **Chatverlauf** der letzten CHAT_KEEP Zeilen - ein F5 soll das
        Gespraech nicht loeschen.

    Beides liegt getrennt: eine Chatzeile darf den Spielstand nicht verdraengen,
    sonst wuerde nach dem Plaudern der Stand nicht mehr nachgeliefert.

    Dazu meldet die Lobby jede Aenderung der Anwesenheit von sich aus an alle
    (presence). Ohne das erfuehre der Gastgeber erst beim naechsten Wurf, dass
    sein Mitspieler ueberhaupt da ist."""

    TTL = 120      # Sekunden ohne Lebenszeichen, dann gilt die Lobby als leer
    SWEEP = 1800

    def __init__(self):
        self._l = {}
        self._lock = threading.Lock()

    def _new(self, now):
        return {"msg": None, "chat": [], "seen": now, "subs": [], "seq": 0}

    def _drop_dead(self, now):
        for code in [c for c, v in self._l.items()
                     if not v["subs"] and (now - v["seen"]) > self.SWEEP]:
            del self._l[code]

    @staticmethod
    def _fan(subs, msg):
        """An alle Zuhoerer verteilen. Ein voller Eimer wird uebergangen - der
        Strom haengt dann ohnehin, und blockieren duerfen wir hier nicht."""
        for q in subs:
            try:
                q.put_nowait(msg)
            except queue.Full:
                pass

    def send(self, code, msg):
        """Nachricht ablegen und an alle Zuhoerer verteilen.

        Gibt die Zahl der Zuhoerer und die laufende Nummer zurueck. Die Nummer
        geht an den Absender zurueck und im Strom an alle: der Browser erkennt
        daran doppelt Zugestelltes, wenn ein abgerissener SSE-Strom sich neu
        verbindet und den Verlauf ein zweites Mal bekommt."""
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
            v["seq"] += 1
            v["seen"] = now
            msg = dict(msg, seq=v["seq"])
            # Aufgehoben wird nur, was ein neu hinzukommender Strom braucht:
            # der letzte Spielstand und der Chat. Alles andere (etwa die kurze
            # Vorstellung "so heisse ich") wird durchgereicht und vergessen -
            # sonst verdraengte es den Spielstand aus seinem einen Fach.
            if kind == "chat":
                v["chat"].append(msg)
                del v["chat"][:-CHAT_KEEP]
            elif kind == "state":
                v["msg"] = msg
            subs = list(v["subs"])
        self._fan(subs, msg)
        return len(subs), msg["seq"]

    def subscribe(self, code):
        """Anmelden. Zurueck kommen der eigene Eimer, der letzte Spielstand und
        der Chatverlauf - beides darf sofort raus."""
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
            return q, v["msg"], list(v["chat"])

    def unsubscribe(self, code, q):
        with self._lock:
            v = self._l.get(code)
            if v and q in v["subs"]:
                v["subs"].remove(q)

    def announce(self, code):
        """Allen sagen, wie viele gerade zuhoeren. Wird nach dem Anmelden und
        nach dem Abmelden gerufen; ein Strom, der erst beim naechsten Schreiben
        merkt, dass sein Browser weg ist, korrigiert sich damit von selbst."""
        with self._lock:
            v = self._l.get(code)
            subs = list(v["subs"]) if v else []
        self._fan(subs, {"presence": True, "peers": len(subs)})

    def peers(self, code):
        with self._lock:
            v = self._l.get(code)
            return len(v["subs"]) if v else 0


rooms = Rooms()
lobbies = Lobbies()


def valid_code(code):
    return bool(code) and bool(CODE_RE.match(code))


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    # Nicht verraten, welche Python-Version hier laeuft.
    server_version = "Darts Minigames"
    sys_version = ""

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=STATIC, **kw)

    def client_ip(self):
        """Die Adresse, auf die die Ratenbegrenzung zaehlt. Hinter einem
        bekannten Proxy der letzte Eintrag aus X-Forwarded-For, sonst der
        direkte Gegenueber - ein fremder Kopf darf nichts aushebeln."""
        peer = self.client_address[0]
        if peer in TRUSTED_PROXIES:
            xff = self.headers.get("X-Forwarded-For")
            if xff:
                return xff.split(",")[-1].strip()[:45]
        return peer

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))

    # Der Melde-Endpunkt darf von der Seite des Board-Managers aus angesprochen
    # werden - nur so kann das Lesezeichen (siehe docs/ANBINDUNG.md, Weg 2) ohne
    # heruntergeladenes Skript auskommen. Alles andere bleibt bei "eigene
    # Herkunft": hier liegt nichts, was ein fremdes Schriftstueck lesen duerfte.
    # Das ist ungefaehrlich, weil der Endpunkt kein Geheimnis herausgibt - er
    # nimmt einen Zustand entgegen, und wer das tut, muss ohnehin den Code
    # kennen. Ohne Anmeldedaten (keine Cookies, kein Credentials-Modus) kann
    # eine fremde Seite damit auch niemanden nachahmen.
    OFFEN = ("/api/agent/state",)

    def do_OPTIONS(self):
        """Vorabfrage des Browsers zum Melde-Endpunkt."""
        pfad = urlparse(self.path).path
        if pfad not in self.OFFEN:
            return self.send_error(404)
        self.send_response(204)
        # Allow-Origin setzt end_headers fuer diesen Pfad - hier nicht noch
        # einmal, sonst steht der Kopf zweimal da und der Browser verwirft ihn.
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def end_headers(self):
        if urlparse(self.path).path in self.OFFEN:
            self.send_header("Access-Control-Allow-Origin", "*")
        # Spielwerkzeug: nie cachen, sonst zeigt der Browser alte Spielstaende an.
        self.send_header("Cache-Control", "no-store, must-revalidate")
        # Die Seite laedt nichts von fremden Servern und gehoert in keinen
        # fremden Rahmen. Der Proxy davor darf das gern wiederholen.
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; connect-src 'self' http: https:; "
                         "img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
                         "base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        super().end_headers()

    def _too_many(self):
        self._json(429, {"error": "zu viele Anfragen"})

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

    def _body(self):
        """Liest den Koerper - aber nur bis MAX_BODY. Ohne Grenze legt eine
        einzige grosse Anfrage den Dienst lahm; gemessen und behoben."""
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return None
        if n < 0 or n > MAX_BODY:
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
        body = self._body()          # immer lesen, sonst verschluckt sich keep-alive
        if body is None:
            return self._json(413, {"error": "Anfrage zu gross"})

        if path == "/api/agent/state":
            code = self._code(body)
            if not valid_code(code):
                return self._json(400, {"error": "ungueltiger Code"})
            state = body.get("state")
            if state is not None and not isinstance(state, dict):
                return self._json(400, {"error": "state muss ein Objekt sein"})
            rooms.sweep()
            board = str(body.get("board") or "")[:40]
            message = str(body.get("message") or "")[:200]
            try:
                cmds, watched = rooms.push(code, state, board, message)
            except RoomsFull:
                return self._json(503, {"error": "Server ist ausgelastet"})
            return self._json(200, {"ok": True, "cmds": cmds, "watched": watched})

        if path == "/api/lobby/send":
            code = self._code(body)
            if not valid_code(code):
                return self._json(400, {"error": "ungueltiger Lobby-Code"})
            payload = body.get("payload")
            if not isinstance(payload, dict):
                return self._json(400, {"error": "payload muss ein Objekt sein"})
            if payload.get("kind") == "chat":
                # Eine Chatzeile bleibt im Speicher stehen, ein Spielstand nicht.
                # Darum wird hier neu gebaut statt durchgereicht: nur die drei
                # Felder, beide gekuerzt, und die Zeit vom Server - die Uhr des
                # Absenders geht sonst irgendwann falsch oder gar nicht.
                text = str(payload.get("text") or "").strip()[:MAX_CHAT_TEXT]
                if not text:
                    return self._json(400, {"error": "leere Nachricht"})
                payload = {"kind": "chat", "text": text,
                           "name": str(payload.get("name") or "")[:MAX_CHAT_NAME],
                           "i": 1 if payload.get("i") == 1 else 0,
                           "t": time.time()}
            who = str(body.get("from") or "")[:40]
            try:
                n, seq = lobbies.send(code, {"from": who, "payload": payload})
            except RoomsFull:
                return self._json(503, {"error": "Server ist ausgelastet"})
            return self._json(200, {"ok": True, "peers": n, "seq": seq})

        if path == "/api/cmd":
            code = self._code(body)
            cmd = str(body.get("cmd") or "").strip()
            if not valid_code(code):
                return self._json(400, {"error": "ungueltiger Code"})
            if cmd not in COMMANDS:
                return self._json(400, {"error": "unbekannter Befehl"})
            if not rooms.command(code, cmd):
                return self._json(409, {"error": "kein Agent zu diesem Code"})
            return self._json(200, {"ok": True})

        self._json(404, {"error": "unbekannt"})

    # --- GET ------------------------------------------------------------
    def do_GET(self):
        u = urlparse(self.path)
        if u.path in ("/", "/index.html"):
            return self._index()
        if u.path.startswith("/api/") and not self._rate_ok():
            return
        if u.path == "/api/lobby/stream":
            code = str((parse_qs(u.query).get("code") or [""])[0]).strip().upper()
            if not valid_code(code):
                return self._json(400, {"error": "ungueltiger Lobby-Code"})
            return self._lobby_stream(code)
        if u.path.startswith("/download/"):
            return self._download(u.path[len("/download/"):])
        if u.path.endswith(".js") and ".." not in u.path:
            # Ohne fuehrenden Schraegstrich, damit es unter STATIC bleibt.
            if self._js(u.path.lstrip("/")):
                return
        if u.path in ("/api/state", "/api/stream"):
            code = str((parse_qs(u.query).get("code") or [""])[0]).strip().upper()
            if not valid_code(code):
                return self._json(400, {"error": "ungueltiger Code"})
            if u.path == "/api/state":
                return self._json(200, rooms.snapshot(code))
            return self._stream(code)
        super().do_GET()

    # "from './x.js'" bzw. "from '../x.js'" in einer JS-Datei.
    JS_IMPORT = re.compile(r'(from\s+["\'])(\.{1,2}/[^"\']+\.js)(["\'])')

    def _js(self, rel):
        """JS ausliefern und an jeden Import die Dateizeit des Ziels haengen.

        index.html bekommt diese Behandlung schon lange; die Module untereinander
        aber nicht - und genau daran ist ein Proxy haengengeblieben, der die alte
        core/players.js weiter auslieferte, waehrend index.html neu war. Mit der
        Zeit in der Adresse ist jede geaenderte Datei eine neue Adresse."""
        full = os.path.join(STATIC, rel)
        try:
            src = open(full, encoding="utf-8").read()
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

    # Die Dateien, die ein Spieler fuer den Agenten braucht. Sie liegen neben
    # server.py und nicht unter static/ - darum diese ausdrueckliche Liste statt
    # eines Verzeichnisses: was hier nicht steht, wird nicht ausgeliefert.
    DOWNLOADS = {
        "agent.py": "text/x-python",
        "board.py": "text/x-python",
        "agent.ps1": "text/plain",
        "agent.sh": "text/x-shellscript",
        "start-agent.cmd": "text/plain",
        "start-agent-python.cmd": "text/plain",
        "start-agent.command": "text/plain",
        "start-agent-shell.command": "text/plain",
        # Wird nicht mitgeliefert, sondern auf dem Server gebaut:
        # sh tools/build-windows-paket.sh
        "darts-minigames-agent-windows.zip": "application/zip",
    }

    def public_origin(self):
        """Unter welcher Adresse sieht der Besucher diese Seite?

        Hinter dem Proxy steht im Host-Kopf die echte Domain und der Weg dorthin
        ist https; direkt aufgerufen steht dort ein Name mit Port und es ist http.
        Beides erkennt man am Port - ein X-Forwarded-Proto vom eigenen Proxy
        zaehlt vor dieser Faustregel, ein fremder Kopf nicht."""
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
        """Agenten-Dateien zum Herunterladen anbieten.

        Ohne das muesste jeder Mitspieler die Dateien irgendwo anders herbekommen
        - und die Anleitung koennte nicht sagen, woher. Der Browser soll sie
        speichern statt anzuzeigen, deshalb Content-Disposition."""
        ctype = self.DOWNLOADS.get(name)
        if not ctype:
            return self.send_error(404, "unbekannte Datei")
        try:
            with open(os.path.join(AGENT, name), "rb") as f:
                body = f.read()
        except OSError:
            return self.send_error(404, "Datei fehlt")
        # Vorgabe-Adresse gegen die echte tauschen. Betrifft die Zeile in den
        # Agenten und jedes Beispiel in der Anleitung - aber nur bei Text:
        # in einer gepackten Datei waere das Suchen-und-Ersetzen kein Ersetzen,
        # sondern Zerstoeren. Das Windows-Paket traegt seine Adresse deshalb
        # schon beim Bauen (tools/build-windows-paket.sh).
        origin = self.public_origin()
        if ctype.startswith("text/") and origin != PLACEHOLDER_ORIGIN:
            body = body.replace(PLACEHOLDER_ORIGIN.encode(), origin.encode())
        self.send_response(200)
        # Zeichensatz nur an Text - an einem ZIP waere die Angabe sinnlos.
        self.send_header("Content-Type",
                         ctype + "; charset=utf-8" if ctype.startswith("text/") else ctype)
        self.send_header("Content-Disposition", 'attachment; filename="%s"' % name)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.end_headers()
        self.wfile.write(body)

    def _index(self):
        """index.html ausliefern und an jede js/css-Referenz die Dateizeit haengen,
        damit der Browser nach einer Aenderung garantiert neu laedt."""
        p = os.path.join(STATIC, "index.html")
        html = open(p, encoding="utf-8").read()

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
            return self._json(503, {"error": "zu viele offene Stroeme"})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")    # nginx: diesen Strom nicht puffern
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self._sse(rooms.snapshot(code))
            while True:
                try:
                    self._sse(q.get(timeout=10))
                except queue.Empty:
                    # Nichts vom Agenten: Verbindung offen halten und den Browser
                    # wissen lassen, ob der Agent noch meldet.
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

    def _lobby_stream(self, code):
        """SSE fuer eine Lobby. Der letzte Stand geht sofort raus, damit ein
        beitretender Browser nicht auf den naechsten Wurf warten muss."""
        q, last, chat = lobbies.subscribe(code)
        if q is None:
            return self._json(503, {"error": "Lobby voll oder Server ausgelastet"})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self._sse({"hello": True, "code": code, "peers": lobbies.peers(code)})
            # Nachliefern, was die Lobby aufgehoben hat. replay=True sagt dem
            # Browser: das ist Vergangenheit - eigene Nachrichten darf er hier
            # also annehmen (nach einem F5 kennt er sie nicht mehr), und was er
            # an der laufenden Nummer schon gesehen hat, wirft er weg.
            #
            # Nach der laufenden Nummer sortiert, und das ist keine Kosmetik:
            # der Browser wirft weg, was nicht groesser ist als die hoechste
            # Nummer, die er schon gesehen hat. Kaeme der Chat zuerst - er ist ja
            # meist juenger als der letzte Wurf -, fiele der Spielstand hinten
            # runter und die Partie waere nach dem Neuladen verschwunden.
            for m in sorted(chat + ([last] if last else []), key=lambda m: m["seq"]):
                self._sse(dict(m, replay=True))
            lobbies.announce(code)
            while True:
                try:
                    self._sse(q.get(timeout=4))
                except queue.Empty:
                    # Der Klopfer haelt nicht nur die Verbindung offen, er ist
                    # auch die einzige Stelle, an der ein Strom merkt, dass sein
                    # Browser weg ist - vorher schreibt hier niemand. Bis dahin
                    # zaehlt er als anwesend und belegt einen der
                    # MAX_SUBS_PER_ROOM Plaetze. Darum kurz: wer mehrfach
                    # hintereinander neu laedt, soll sich nicht selbst aussperren.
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
    # Der Standard von 5 ist fuer einen oeffentlich erreichbaren Dienst zu klein:
    # schon eine Handvoll gleichzeitiger Verbindungen laesst den Rest abprallen.
    request_queue_size = 128
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    bind = os.environ.get("BIND", "0.0.0.0")
    print("Darts Minigames laeuft auf http://%s:%d" % (bind, PORT))
    if TRUSTED_PROXIES != {"127.0.0.1"}:
        print("vertraute Proxys: %s" % ", ".join(sorted(TRUSTED_PROXIES)))
    try:
        Server((bind, PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        pass
