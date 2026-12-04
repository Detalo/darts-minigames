"""Minimaler WebSocket-Client (RFC 6455) fuer den Autodarts Board-Manager.

Nur Standardbibliothek. Haelt genau eine Verbindung zum Board, parst die
State-Events und verteilt sie an angemeldete Queues (fuer SSE).
"""
import base64
import json
import os
import queue
import socket
import struct
import threading
import time
import urllib.request

_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


class WSError(Exception):
    pass


class WSClient:
    def __init__(self, host, path, timeout=10):
        if ":" in host:
            h, p = host.rsplit(":", 1)
            self.host, self.port = h, int(p)
        else:
            self.host, self.port = host, 3180
        self.path = path
        self.sock = socket.create_connection((self.host, self.port), timeout)
        self.sock.settimeout(timeout)
        self._buf = b""
        self._handshake()
        self.sock.settimeout(None)

    def _handshake(self):
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            "GET %s HTTP/1.1\r\nHost: %s:%d\r\nUpgrade: websocket\r\n"
            "Connection: Upgrade\r\nSec-WebSocket-Key: %s\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        ) % (self.path, self.host, self.port, key)
        self.sock.sendall(req.encode())
        while b"\r\n\r\n" not in self._buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise WSError("Verbindung beim Handshake beendet")
            self._buf += chunk
        head, self._buf = self._buf.split(b"\r\n\r\n", 1)
        if b"101" not in head.split(b"\r\n")[0]:
            raise WSError("Handshake abgelehnt: %s" % head.split(b"\r\n")[0].decode(errors="replace"))

    def _read(self, n):
        while len(self._buf) < n:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise WSError("Verbindung beendet")
            self._buf += chunk
        out, self._buf = self._buf[:n], self._buf[n:]
        return out

    def _send_frame(self, opcode, payload=b""):
        mask = os.urandom(4)
        n = len(payload)
        head = struct.pack("!BB", 0x80 | opcode, 0x80 | (n if n < 126 else (126 if n < 65536 else 127)))
        if 126 <= n < 65536:
            head += struct.pack("!H", n)
        elif n >= 65536:
            head += struct.pack("!Q", n)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(head + mask + masked)

    def recv_text(self):
        """Liefert die naechste Textnachricht (Control-Frames werden beantwortet)."""
        frags = []
        frag_op = None
        while True:
            b0, b1 = struct.unpack("!BB", self._read(2))
            fin, opcode, masked, ln = b0 & 0x80, b0 & 0x0F, b1 & 0x80, b1 & 0x7F
            if ln == 126:
                ln = struct.unpack("!H", self._read(2))[0]
            elif ln == 127:
                ln = struct.unpack("!Q", self._read(8))[0]
            key = self._read(4) if masked else None
            data = self._read(ln) if ln else b""
            if key:
                data = bytes(b ^ key[i % 4] for i, b in enumerate(data))
            if opcode == 0x8:
                raise WSError("Board hat die Verbindung geschlossen")
            if opcode == 0x9:
                self._send_frame(0xA, data)
                continue
            if opcode == 0xA:
                continue
            if opcode in (0x1, 0x2):
                frags, frag_op = [data], opcode
            elif opcode == 0x0:
                frags.append(data)
            if fin:
                payload = b"".join(frags)
                if frag_op == 0x1:
                    return payload.decode("utf-8", "replace")
                frags, frag_op = [], None

    def close(self):
        try:
            self._send_frame(0x8)
        except Exception:
            pass
        try:
            self.sock.close()
        except Exception:
            pass


def _fetch_state(host):
    if ":" not in host:
        host += ":3180"
    try:
        with urllib.request.urlopen("http://%s/api/state" % host, timeout=5) as r:
            d = json.loads(r.read())
        return d if isinstance(d, dict) else None
    except Exception:
        return None


class BoardLink:
    """Haelt die Board-Verbindung und verteilt Events an Abonnenten."""

    def __init__(self):
        self.host = None
        self.link = "disconnected"   # disconnected | connecting | connected | error
        self.message = ""
        self.state = None
        self._subs = []
        self._lock = threading.Lock()
        self._ws = None
        self._gen = 0

    # --- Abonnenten -----------------------------------------------------
    def subscribe(self):
        q = queue.Queue(maxsize=100)
        with self._lock:
            self._subs.append(q)
        return q

    def unsubscribe(self, q):
        with self._lock:
            if q in self._subs:
                self._subs.remove(q)

    def _publish(self):
        payload = self.snapshot()
        with self._lock:
            subs = list(self._subs)
        for q in subs:
            try:
                q.put_nowait(payload)
            except queue.Full:
                pass

    def snapshot(self):
        return {"link": self.link, "host": self.host, "message": self.message, "state": self.state}

    # --- Verbindung -----------------------------------------------------
    def connect(self, host):
        self.disconnect()
        self._gen += 1
        self.host, self.link, self.message, self.state = host, "connecting", "", None
        self._publish()
        threading.Thread(target=self._run, args=(self._gen, host), daemon=True).start()

    def disconnect(self):
        self._gen += 1
        ws, self._ws = self._ws, None
        if ws:
            ws.close()
        self.link, self.message, self.state = "disconnected", "", None
        self._publish()

    def _run(self, gen, host):
        while gen == self._gen:
            try:
                ws = WSClient(host, "/api/events?type=state")
                self._ws = ws
                if gen != self._gen:
                    ws.close()
                    return
                self.link, self.message = "connected", ""
                self.state = _fetch_state(host)   # Startzustand, das Board pusht erst beim naechsten Event
                self._publish()
                while gen == self._gen:
                    msg = ws.recv_text()
                    try:
                        obj = json.loads(msg)
                    except ValueError:
                        continue
                    if obj.get("type") == "state" and isinstance(obj.get("data"), dict):
                        self.state = obj["data"]
                        self._publish()
            except Exception as e:
                if gen != self._gen:
                    return
                self.link, self.message = "error", str(e) or e.__class__.__name__
                self._publish()
                time.sleep(3)
