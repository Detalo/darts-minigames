#!/usr/bin/env python3
"""Darts-Minigames-Agent – verbindet ein Autodarts-Board mit der Webseite.

Laeuft im Heimnetz neben dem Board. Er haelt die WebSocket-Verbindung zum
Board-Manager (das macht board.py) und meldet den Zustand ausgehend per HTTPS
an Darts Minigames. Nach aussen wird kein Port geoeffnet und kein Zertifikat
gebraucht – die Verbindung geht immer von hier los.

Befehle aus dem Browser (start/stop/reset) kommen als Antwort auf die eigene
Meldung zurueck und werden dann lokal ans Board geschickt.

    python3 agent.py --board 192.168.0.10

Ohne --board fragt er danach; die Adresse der Webseite steht oben in SERVER.

Der Code, den die Webseite braucht, steht beim Start auf dem Bildschirm. Er
wird neben dem Skript in .darts-minigames-code gemerkt, bleibt also gleich.

Gebraucht werden genau zwei Dateien: agent.py und board.py.
Nur Standardbibliothek, laeuft ab Python 3.7.
"""
import argparse
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request

from board import BoardLink

# Adresse der Webseite. Laedt man dieses Skript dort herunter, traegt der Server
# hier die Adresse ein, unter der er gerade erreicht wurde - eintragen muss man
# also nur noch sein eigenes Board. Mit --server laesst sie sich uebergehen.
SERVER = "https://darts.example.org"

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"      # ohne I/O/0/1
CODE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".darts-minigames-code")
COMMANDS = {"start": "PUT", "stop": "PUT", "reset": "POST"}


def load_code():
    try:
        code = open(CODE_FILE).read().strip().upper()
        if code:
            return code
    except OSError:
        pass
    # 8 Zeichen aus 32 sind rund 1e12 Moeglichkeiten - zusammen mit der
    # Ratenbegrenzung im Server ist Durchprobieren damit aussichtslos.
    code = "".join(random.SystemRandom().choice(ALPHABET) for _ in range(8))
    try:
        open(CODE_FILE, "w").write(code + "\n")
    except OSError:
        pass          # nicht schreibbar: Code gilt nur fuer diesen Lauf
    return code


def board_http(host, path, method):
    """Befehl ans Board im eigenen Netz – derselbe Weg, den der Server frueher ging."""
    if ":" not in host:
        host += ":3180"
    req = urllib.request.Request("http://%s/api/%s" % (host, path), method=method)
    with urllib.request.urlopen(req, timeout=5) as r:
        return r.status


def report(server, code, state, board, message, timeout=10):
    """Zustand melden und die offenen Befehle einsammeln.

    board/message reichen durch, wie es dem Agenten mit dem Board geht – sonst
    saehe der Browser bei einem stummen Board nur "kein Zustand". """
    body = json.dumps({"code": code, "state": state,
                       "board": board, "message": message}).encode()
    req = urllib.request.Request(
        server.rstrip("/") + "/api/agent/state", data=body, method="POST",
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        d = json.loads(r.read())
    # watched fehlt bei aelteren Servern – dann lieber im schnellen Takt bleiben.
    return d.get("cmds") or [], d.get("watched", True)


def ask(frage):
    """Eine Zeile vom Benutzer holen. Kein Terminal da? Dann leer zurueck."""
    try:
        return input(frage + ": ").strip()
    except (EOFError, KeyboardInterrupt):
        return ""


def normalize_server(value):
    """https davor, Schraegstrich hinten weg - beides tippt man leicht falsch."""
    v = value.strip().rstrip("/")
    return v if "://" in v else "https://" + v


def normalize_board(value):
    """Port ergaenzen und ein kopiertes http:// wieder abschneiden."""
    v = value.strip().rstrip("/")
    for vorsatz in ("http://", "https://"):
        if v.startswith(vorsatz):
            v = v[len(vorsatz):]
    return v if ":" in v else v + ":3180"


def main():
    # Ohne das steht der Code erst spaet da, wenn jemand in eine Datei umleitet.
    try:
        sys.stdout.reconfigure(line_buffering=True)
    except AttributeError:
        pass
    p = argparse.ArgumentParser(description="Darts-Minigames-Agent")
    p.add_argument("--server", help="andere Adresse von Darts Minigames (Vorgabe: %s)" % SERVER)
    p.add_argument("--board", help="Board-Manager im Heimnetz, z. B. 192.168.0.10:3180; fehlt er, wird danach gefragt")
    p.add_argument("--code", help="fester Code statt des gemerkten")
    p.add_argument("--interval", type=float, default=0.25, help="Takt in Sekunden (Standard 0.25)")
    p.add_argument("--idle", type=float, default=5.0,
                   help="Takt in Sekunden, solange niemand zusieht (Standard 5)")
    args = p.parse_args()

    # Wer das Skript doppelklickt, hat keine Kommandozeile und bekaeme sonst nur
    # eine Fehlermeldung zu sehen, die im selben Augenblick wieder verschwindet.
    # Darum hier fragen statt abbrechen.
    if not args.server:
        args.server = SERVER
    if not args.board:
        args.board = ask("Adresse deines Board-Managers (z. B. 192.168.0.10)")
    if not args.board:
        print("Ohne die Adresse des Boards geht es nicht. Abbruch.", file=sys.stderr)
        return 1

    code = (args.code or load_code()).strip().upper()
    server = normalize_server(args.server)
    args.board = normalize_board(args.board)

    print("")
    print("  Darts-Minigames-Agent")
    print("  Board   %s" % args.board)
    print("  Server  %s" % server)
    print("")
    print("  Code fuer die Webseite:   %s" % code)
    print("")
    print("  Im Board-Fenster \"Ueber den Agenten\" waehlen und diesen Code eintragen.")
    print("  Beenden mit Strg+C.")
    print("")

    link = BoardLink()
    link.connect(args.board)

    last_state = None
    last_link = None
    last_sent = 0.0
    warned = None
    watched = True      # bis der Server sagt, dass niemand zusieht

    try:
        while True:
            snap = link.snapshot()
            state = snap.get("state")
            now = time.time()
            # Haengt ein Browser am Raum, wird jede Aenderung sofort gemeldet und
            # sonst einmal je Sekunde – damit Befehle schnell ankommen, denn sie
            # reisen als Antwort auf genau diese Meldung zurueck.
            # Sieht niemand zu, reicht der langsame Takt: es wartet ja keiner.
            changed = state != last_state or snap.get("link") != last_link
            due = (now - last_sent) >= (1.0 if watched else args.idle)
            if (watched and changed) or due:
                try:
                    cmds, watched = report(server, code, state,
                                           snap.get("link"), snap.get("message"))
                    if warned is not None:
                        print("verbunden mit %s" % server)
                        warned = None
                    last_state, last_link, last_sent = state, snap.get("link"), now
                except urllib.error.HTTPError as e:
                    msg = "Server antwortet mit HTTP %s" % e.code
                    if msg != warned:
                        print(msg, file=sys.stderr)
                        warned = msg
                    time.sleep(2)
                    continue
                except Exception as e:
                    msg = "Server nicht erreichbar: %s" % e
                    if msg != warned:
                        print(msg, file=sys.stderr)
                        warned = msg
                    time.sleep(2)
                    continue

                for cmd in cmds:
                    method = COMMANDS.get(cmd)
                    if not method:
                        continue
                    try:
                        board_http(args.board, cmd, method)
                        print("Befehl %s ans Board" % cmd)
                    except Exception as e:
                        print("Befehl %s fehlgeschlagen: %s" % (cmd, e), file=sys.stderr)

            time.sleep(args.interval)
    except KeyboardInterrupt:
        pass
    finally:
        link.disconnect()
        print("\nAgent beendet.")
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
