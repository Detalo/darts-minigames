#!/usr/bin/env python3
"""Darts Minigames agent – connects an Autodarts board to the website.

Runs on the home network next to the board. It holds the WebSocket connection
to the Board Manager (board.py does that) and reports the state outbound over
HTTPS to Darts Minigames. No port is opened to the outside and no certificate
is needed – the connection always starts from here.

Commands from the browser (start/stop/reset) come back as the reply to its own
report and are then sent to the board locally.

    python3 agent.py --board 192.168.0.10

Without --board it asks for it; the website's address is in SERVER at the top.

The Agent ID the website needs is shown on screen at startup. It is
remembered next to the script in .darts-minigames-code, so it stays the same.

Exactly two files are needed: agent.py and board.py.
Standard library only, runs on Python 3.7 and later.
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

# The website's address. If you download this script from there, the server
# fills in the address it was just reached under - so all you have to enter is
# your own board. --server overrides it.
SERVER = "https://darts.example.org"

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"      # without I/O/0/1
CODE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".darts-minigames-code")
COMMANDS = {"start": "PUT", "stop": "PUT", "reset": "POST"}


def load_code():
    try:
        code = open(CODE_FILE).read().strip().upper()
        if code:
            return code
    except OSError:
        pass
    # 8 characters from 32 give about 1e12 possibilities - together with the
    # server's rate limiting, guessing is hopeless.
    code = "".join(random.SystemRandom().choice(ALPHABET) for _ in range(8))
    try:
        open(CODE_FILE, "w").write(code + "\n")
    except OSError:
        pass          # not writable: the code only holds for this run
    return code


def board_http(host, path, method):
    """Command to the board on the local network – the same route the server used to take."""
    if ":" not in host:
        host += ":3180"
    req = urllib.request.Request("http://%s/api/%s" % (host, path), method=method)
    with urllib.request.urlopen(req, timeout=5) as r:
        return r.status


def report(server, code, state, board, message, timeout=10):
    """Report the state and collect the pending commands.

    board/message pass on how the agent is getting on with the board – otherwise
    the browser would only see "no state" for a silent board. """
    body = json.dumps({"code": code, "state": state,
                       "board": board, "message": message}).encode()
    req = urllib.request.Request(
        server.rstrip("/") + "/api/agent/state", data=body, method="POST",
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        d = json.loads(r.read())
    # Older servers don't send watched – then better stay at the fast rate.
    return d.get("cmds") or [], d.get("watched", True)


def ask(question):
    """Get a line from the user. No terminal? Then return empty."""
    try:
        return input(question + ": ").strip()
    except (EOFError, KeyboardInterrupt):
        return ""


def normalize_server(value):
    """Add https, drop a trailing slash - both are easy to get wrong."""
    v = value.strip().rstrip("/")
    return v if "://" in v else "https://" + v


def normalize_board(value):
    """Add the port and strip a copied http:// again."""
    v = value.strip().rstrip("/")
    for prefix in ("http://", "https://"):
        if v.startswith(prefix):
            v = v[len(prefix):]
    return v if ":" in v else v + ":3180"


def main():
    # Without this the Agent ID shows up late when output goes to a file.
    try:
        sys.stdout.reconfigure(line_buffering=True)
    except AttributeError:
        pass
    p = argparse.ArgumentParser(description="Darts Minigames agent")
    p.add_argument("--server", help="different Darts Minigames address (default: %s)" % SERVER)
    p.add_argument("--board", help="Board Manager on the home network, e.g. 192.168.0.10:3180; asked for if missing")
    p.add_argument("--code", help="fixed Agent ID instead of the remembered one")
    p.add_argument("--interval", type=float, default=0.25, help="polling interval in seconds (default 0.25)")
    p.add_argument("--idle", type=float, default=5.0,
                   help="interval in seconds while nobody is watching (default 5)")
    args = p.parse_args()

    # Whoever double-clicks the script has no command line and would otherwise
    # only see an error message that vanishes the same instant.
    # So ask here instead of giving up.
    if not args.server:
        args.server = SERVER
    if not args.board:
        args.board = ask("Address of your Board Manager (e.g. 192.168.0.10)")
    if not args.board:
        print("Cannot continue without the board's address. Aborting.", file=sys.stderr)
        return 1

    code = (args.code or load_code()).strip().upper()
    server = normalize_server(args.server)
    args.board = normalize_board(args.board)

    print("")
    print("  Darts Minigames agent")
    print("  Board   %s" % args.board)
    print("  Server  %s" % server)
    print("")
    print("  Agent ID for the website:   %s" % code)
    print("")
    print("  In the Board window, choose the agent connection and enter this Agent ID.")
    print("  Press Ctrl+C to quit.")
    print("")

    link = BoardLink()
    link.connect(args.board)

    last_state = None
    last_link = None
    last_sent = 0.0
    warned = None
    watched = True      # until the server says nobody is watching

    try:
        while True:
            snap = link.snapshot()
            state = snap.get("state")
            now = time.time()
            # If a browser is attached to the room, every change is reported
            # at once and otherwise once a second – so commands arrive quickly,
            # since they ride back as the reply to exactly this report.
            # If nobody is watching, the slow rate is enough: nobody is waiting.
            changed = state != last_state or snap.get("link") != last_link
            due = (now - last_sent) >= (1.0 if watched else args.idle)
            if (watched and changed) or due:
                try:
                    cmds, watched = report(server, code, state,
                                           snap.get("link"), snap.get("message"))
                    if warned is not None:
                        print("connected to %s" % server)
                        warned = None
                    last_state, last_link, last_sent = state, snap.get("link"), now
                except urllib.error.HTTPError as e:
                    msg = "Server answers with HTTP %s" % e.code
                    if msg != warned:
                        print(msg, file=sys.stderr)
                        warned = msg
                    time.sleep(2)
                    continue
                except Exception as e:
                    msg = "Server unreachable: %s" % e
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
                        print("Command %s sent to the board" % cmd)
                    except Exception as e:
                        print("Command %s failed: %s" % (cmd, e), file=sys.stderr)

            time.sleep(args.interval)
    except KeyboardInterrupt:
        pass
    finally:
        link.disconnect()
        print("\nAgent stopped.")
    return 0


if __name__ == "__main__":
    sys.exit(main() or 0)
