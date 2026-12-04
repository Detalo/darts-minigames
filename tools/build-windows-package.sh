#!/bin/sh
#  Builds the portable Windows package: darts-minigames-agent-windows.zip
#
#  It contains its own Python runtime (the "embeddable package" from
#  python.org), plus agent.py and board.py and a double-click starter.
#  Unzip, start, done - nothing is installed, nothing is written to the
#  registry, and any Python already on the computer is left untouched.
#
#      sh tools/build-windows-package.sh [https://your.address]
#
#  The finished ZIP lands in agent/ and is served from there as
#  /download/darts-minigames-agent-windows.zip.
#
#  ------------------------------------------------------------------------
#  Why agent.py sits next to python.exe and not one level up:
#  The embedded runtime ships a python314._pth file, which fixes sys.path
#  for good - the directory of the script being run is then NOT added
#  automatically. The _pth contains "." (the directory of python.exe). If
#  agent.py and board.py sit exactly there, "import board" is certain to find
#  them. Anything else depends on subtleties of path resolution that have
#  already changed between Python versions.
#  ------------------------------------------------------------------------

set -e

PYVER="3.14.7"
PYSHA="d297e5ff019966817ad8502465176139f2d3d840fa4ed84b13bed399a6ab1f15"
SERVER="${1:-https://darts.example.org}"

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BUILD="$ROOT/.build-windows"
TARGET="$ROOT/agent/darts-minigames-agent-windows.zip"
EMBED="$BUILD/python-$PYVER-embed-amd64.zip"

# python3 itself does the unzipping and zipping (zipfile). That saves needing
# zip/unzip - a fresh Debian does not have them.
for W in curl python3; do
    command -v "$W" >/dev/null 2>&1 || { echo "$W is required." >&2; exit 1; }
done

mkdir -p "$BUILD"

# ---------------------------------------------------- Fetch the runtime ----
if [ ! -f "$EMBED" ]; then
    echo "  fetching Python $PYVER (embeddable package, amd64) ..."
    curl -fsS --max-time 300 -o "$EMBED" \
        "https://www.python.org/ftp/python/$PYVER/python-$PYVER-embed-amd64.zip"
fi

ACTUAL=$(python3 -c "import hashlib,sys;print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())" "$EMBED")
if [ "$ACTUAL" != "$PYSHA" ]; then
    echo "Checksum of the Python runtime does not match." >&2
    echo "  expected: $PYSHA" >&2
    echo "  got:      $ACTUAL" >&2
    echo "Either the file was altered in transit, or python.org has replaced it." >&2
    echo "Do not just adjust PYSHA without finding out why." >&2
    exit 1
fi
echo "  Checksum matches."

# ---------------------------------------------------- Build the package ----
PACKAGE="$BUILD/darts-minigames-agent"
rm -rf "$PACKAGE"
mkdir -p "$PACKAGE/runtime"
python3 -c "import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$EMBED" "$PACKAGE/runtime"

# agent.py with the right address, board.py unchanged - both next to
# python.exe, see above.
python3 - "$ROOT/agent/agent.py" "$PACKAGE/runtime/agent.py" "$SERVER" <<'PY'
import sys
source, target, server = sys.argv[1], sys.argv[2], sys.argv[3]
text = open(source, encoding="utf-8").read()
old = 'SERVER = "https://darts.example.org"'
if old not in text:
    raise SystemExit("The SERVER line is no longer where it used to be: " + source)
text = text.replace(old, 'SERVER = "%s"' % server, 1)
open(target, "w", encoding="utf-8", newline="\n").write(text)
PY
cp "$ROOT/agent/board.py" "$PACKAGE/runtime/board.py"

# ------------------------------------------------------------- Starter ----
# CRLF, otherwise the command prompt trips over the line endings.
cat > "$BUILD/starter.txt" <<CMD
@echo off
rem  Start the Darts Minigames agent - portable package, nothing is installed.
rem
rem  This folder brings its own Python runtime (subfolder "runtime"). A Python
rem  already installed on the computer is neither used nor changed.
rem
rem  If you don't want to be asked for the board address on every start,
rem  put it between the quotes here, e.g.:
rem      set "BOARD=192.168.0.10"

setlocal
cd /d "%~dp0"

if not exist "runtime\python.exe" goto missing
if not exist "runtime\agent.py"   goto missing

set "BOARD="

set "ARGS="
if not "%BOARD%"=="" set "ARGS= --board %BOARD%"

runtime\python.exe runtime\agent.py%ARGS%

echo.
echo   The agent has stopped.
pause
exit /b 0

:missing
echo.
echo   The "runtime" folder is missing or incomplete.
echo.
echo   This happens when you start this file straight from the ZIP.
echo   Windows shows ZIP files like folders but does not unpack them.
echo   Please unpack it first with right-click - "Extract All" and then
echo   run the starter from the unpacked folder.
echo.
pause
exit /b 1
CMD
python3 -c "
import sys
raw = open(sys.argv[1], encoding='utf-8').read()
open(sys.argv[2], 'w', encoding='utf-8', newline='\r\n').write(raw)
" "$BUILD/starter.txt" "$PACKAGE/start darts-minigames agent.cmd"

# -------------------------------------------------------------- README ----
cat > "$BUILD/readme.txt" <<TXT
Darts Minigames agent for Windows - portable package
====================================================

What this is
------------
The link between your Autodarts board and $SERVER.
It runs at your home, reads the board's state and reports it outbound to
the website. No port is opened to the outside.

Nothing is installed. This folder brings its own Python runtime; a Python
already on the computer is neither used nor changed. Deleting the folder
removes everything without a trace.

How to start
------------
1. Unpack this ZIP completely (right-click - "Extract All").
   It does not run straight from the ZIP.
2. Double-click "start darts-minigames agent.cmd".
3. You are asked for the address of your Board Manager, e.g. 192.168.0.10
   (port 3180 is added if none is given).
4. The window shows an Agent ID, e.g. K7M2QX5B.
5. On $SERVER, in the "Board" window, choose the agent
   connection, enter the Agent ID and connect.

The black window has to stay open while you play.

Setting the address permanently
-------------------------------
Open "start darts-minigames agent.cmd" in Notepad and fill in the line
    set "BOARD="
e.g.  set "BOARD=192.168.0.10"

About the Agent ID
------------------
It is remembered in runtime\.darts-minigames-code and so stays the same.
Anyone who knows it sees your darts and can start, stop and reset your
board - so it does not belong in public chats. Deleting the file creates a
new Agent ID.

If Windows warns you
--------------------
On first start the SmartScreen filter may kick in because the files are not
signed with a purchased certificate. "More info" - "Run anyway".

Third-party software included
-----------------------------
runtime\ is the unmodified embeddable package of Python $PYVER,
obtained from python.org. Its licence is in runtime\LICENSE.txt.

Instructions and the other ways to connect the board:
https://github.com/Detalo/darts-minigames/blob/main/docs/CONNECTING.md
TXT
python3 -c "
import sys
raw = open(sys.argv[1], encoding='utf-8').read()
open(sys.argv[2], 'w', encoding='utf-8', newline='\r\n').write(raw)
" "$BUILD/readme.txt" "$PACKAGE/README.txt"

# ------------------------------------------------------------- Zip it up ----
rm -f "$TARGET"
python3 - "$BUILD" "$TARGET" <<'PY'
import os, sys, zipfile
root, target = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
    for path, _, files in os.walk(os.path.join(root, "darts-minigames-agent")):
        for f in sorted(files):
            full = os.path.join(path, f)
            z.write(full, os.path.relpath(full, root))
PY

echo "  done: $TARGET"
python3 - "$TARGET" <<'PY'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
unpacked = sum(i.file_size for i in z.infolist())
print("  %d files, %.1f MB compressed, %.1f MB unpacked"
      % (len(z.infolist()), len(open(sys.argv[1], "rb").read()) / 1048576, unpacked / 1048576))
PY
