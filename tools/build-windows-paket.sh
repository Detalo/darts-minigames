#!/bin/sh
#  Baut das portable Windows-Paket: darts-minigames-agent-windows.zip
#
#  Darin steckt eine eigene Python-Laufzeit ("embeddable package" von
#  python.org), dazu agent.py und board.py und ein Starter zum Doppelklicken.
#  Entpacken, starten, fertig - installiert wird nichts, in die Registry wird
#  nichts geschrieben, und ein vorhandenes Python auf dem Rechner bleibt
#  unberuehrt.
#
#      sh tools/build-windows-paket.sh [https://deine.adresse]
#
#  Das fertige ZIP landet in agent/ und wird von dort unter
#  /download/darts-minigames-agent-windows.zip ausgeliefert.
#
#  ------------------------------------------------------------------------
#  Warum agent.py neben python.exe liegt und nicht eine Ebene hoeher:
#  Die eingebettete Laufzeit bringt eine Datei python314._pth mit, und die legt
#  sys.path abschliessend fest - das Verzeichnis des aufgerufenen Skripts kommt
#  dann NICHT mehr von selbst dazu. In der _pth steht "." (das Verzeichnis von
#  python.exe). Liegen agent.py und board.py genau dort, findet "import board"
#  sie mit Sicherheit. Alles andere haengt an Feinheiten der Pfadaufloesung,
#  die sich zwischen Python-Fassungen schon geaendert haben.
#  ------------------------------------------------------------------------

set -e

PYVER="3.14.7"
PYSHA="d297e5ff019966817ad8502465176139f2d3d840fa4ed84b13bed399a6ab1f15"
SERVER="${1:-https://darts.example.org}"

HIER=$(cd "$(dirname "$0")/.." && pwd)
BAU="$HIER/.bau-windows"
ZIEL="$HIER/agent/darts-minigames-agent-windows.zip"
EMBED="$BAU/python-$PYVER-embed-amd64.zip"

# Aus- und Einpacken macht python3 selbst (zipfile). Das erspart zip/unzip als
# Voraussetzung - auf einem frischen Debian sind sie naemlich nicht dabei.
for W in curl python3; do
    command -v "$W" >/dev/null 2>&1 || { echo "$W wird gebraucht." >&2; exit 1; }
done

mkdir -p "$BAU"

# ---------------------------------------------------- Laufzeit besorgen ----
if [ ! -f "$EMBED" ]; then
    echo "  hole Python $PYVER (eingebettete Fassung, amd64) ..."
    curl -fsS --max-time 300 -o "$EMBED" \
        "https://www.python.org/ftp/python/$PYVER/python-$PYVER-embed-amd64.zip"
fi

IST=$(python3 -c "import hashlib,sys;print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())" "$EMBED")
if [ "$IST" != "$PYSHA" ]; then
    echo "Pruefsumme der Python-Laufzeit stimmt nicht." >&2
    echo "  erwartet: $PYSHA" >&2
    echo "  bekommen: $IST" >&2
    echo "Entweder wurde die Datei unterwegs veraendert, oder python.org hat sie" >&2
    echo "ersetzt. Nicht einfach PYSHA anpassen, ohne nachzusehen warum." >&2
    exit 1
fi
echo "  Pruefsumme stimmt."

# ------------------------------------------------------ Paket aufbauen ----
PAKET="$BAU/darts-minigames-agent"
rm -rf "$PAKET"
mkdir -p "$PAKET/laufzeit"
python3 -c "import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])" "$EMBED" "$PAKET/laufzeit"

# agent.py mit der richtigen Adresse, board.py unveraendert - beide neben
# python.exe, siehe oben.
python3 - "$HIER/agent/agent.py" "$PAKET/laufzeit/agent.py" "$SERVER" <<'PY'
import sys
quelle, ziel, server = sys.argv[1], sys.argv[2], sys.argv[3]
text = open(quelle, encoding="utf-8").read()
alt = 'SERVER = "https://darts.example.org"'
if alt not in text:
    raise SystemExit("Die SERVER-Zeile steht nicht mehr da, wo sie stand: " + quelle)
text = text.replace(alt, 'SERVER = "%s"' % server, 1)
open(ziel, "w", encoding="utf-8", newline="\n").write(text)
PY
cp "$HIER/agent/board.py" "$PAKET/laufzeit/board.py"

# ------------------------------------------------------------ Starter ----
# CRLF, sonst stolpert die Eingabeaufforderung ueber die Zeilenenden.
cat > "$BAU/starter.txt" <<CMD
@echo off
rem  Darts-Minigames-Agent starten - portables Paket, es wird nichts installiert.
rem
rem  Dieser Ordner bringt seine eigene Python-Laufzeit mit (Unterordner
rem  "laufzeit"). Ein Python, das auf dem Rechner schon installiert ist, wird
rem  weder benutzt noch veraendert.
rem
rem  Wer nicht bei jedem Start nach der Board-Adresse gefragt werden will,
rem  traegt sie hier zwischen die Anfuehrungszeichen ein, z. B.:
rem      set "BOARD=192.168.0.10"

setlocal
cd /d "%~dp0"

if not exist "laufzeit\python.exe" goto fehlt
if not exist "laufzeit\agent.py"   goto fehlt

set "BOARD="

set "ARGS="
if not "%BOARD%"=="" set "ARGS= --board %BOARD%"

laufzeit\python.exe laufzeit\agent.py%ARGS%

echo.
echo   Der Agent wurde beendet.
pause
exit /b 0

:fehlt
echo.
echo   Der Ordner "laufzeit" fehlt oder ist unvollstaendig.
echo.
echo   Das passiert, wenn man diese Datei direkt aus dem ZIP heraus startet.
echo   Windows zeigt ZIP-Dateien wie Ordner an, entpackt sie aber nicht.
echo   Bitte erst mit Rechtsklick - "Alle extrahieren" auspacken und den
echo   Starter dann aus dem entpackten Ordner aufrufen.
echo.
pause
exit /b 1
CMD
python3 -c "
import sys
roh = open(sys.argv[1], encoding='utf-8').read()
open(sys.argv[2], 'w', encoding='utf-8', newline='\r\n').write(roh)
" "$BAU/starter.txt" "$PAKET/darts-minigames-agent starten.cmd"

# ----------------------------------------------------------- LIESMICH ----
cat > "$BAU/liesmich.txt" <<TXT
Darts-Minigames-Agent fuer Windows - portables Paket
==============================================

Was das ist
-----------
Das Bindeglied zwischen deinem Autodarts-Board und $SERVER.
Es laeuft bei dir zuhause, liest den Zustand des Boards und meldet ihn
ausgehend an die Webseite. Nach aussen wird kein Port geoeffnet.

Es wird nichts installiert. Dieser Ordner bringt seine eigene Python-Laufzeit
mit; ein Python, das auf dem Rechner schon vorhanden ist, wird weder benutzt
noch veraendert. Loeschen des Ordners entfernt alles restlos.

So startest du
--------------
1. Dieses ZIP vollstaendig entpacken (Rechtsklick - "Alle extrahieren").
   Direkt aus dem ZIP heraus laeuft es nicht.
2. Doppelklick auf "darts-minigames-agent starten.cmd".
3. Nach der Adresse deines Board-Managers wird gefragt, z. B. 192.168.0.10
   (Port 3180 wird ergaenzt, wenn keiner dabeisteht).
4. Das Fenster zeigt einen Code, z. B. K7M2QX5B.
5. Auf $SERVER im Fenster "Board" den Weg
   "Ueber den Agenten" waehlen, den Code eintragen, "Verbinden".

Das schwarze Fenster muss offen bleiben, solange ihr spielt.

Adresse fest eintragen
----------------------
"darts-minigames-agent starten.cmd" mit dem Editor oeffnen und die Zeile
    set "BOARD="
ausfuellen, z. B.  set "BOARD=192.168.0.10"

Zum Code
--------
Er wird in laufzeit\.darts-minigames-code gemerkt und bleibt deshalb gleich.
Wer ihn kennt, sieht deine Wuerfe und kann dein Board starten, stoppen und
zuruecksetzen - er gehoert also nicht in oeffentliche Chats. Die Datei
loeschen erzeugt einen neuen Code.

Wenn Windows warnt
------------------
Beim ersten Start kann der SmartScreen-Filter anspringen, weil die Dateien
nicht von einem gekauften Zertifikat unterschrieben sind. "Weitere
Informationen" - "Trotzdem ausfuehren".

Enthaltene Fremdsoftware
------------------------
laufzeit\ ist die unveraenderte eingebettete Fassung von Python $PYVER,
bezogen von python.org. Die Lizenz steht in laufzeit\LICENSE.txt.

Anleitung und die uebrigen Wege zum Board:
https://github.com/Detalo/darts-minigames/blob/main/docs/ANBINDUNG.md
TXT
python3 -c "
import sys
roh = open(sys.argv[1], encoding='utf-8').read()
open(sys.argv[2], 'w', encoding='utf-8', newline='\r\n').write(roh)
" "$BAU/liesmich.txt" "$PAKET/LIESMICH.txt"

# ---------------------------------------------------------- einpacken ----
rm -f "$ZIEL"
python3 - "$BAU" "$ZIEL" <<'PY'
import os, sys, zipfile
wurzel, ziel = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(ziel, "w", zipfile.ZIP_DEFLATED) as z:
    for pfad, _, dateien in os.walk(os.path.join(wurzel, "darts-minigames-agent")):
        for d in sorted(dateien):
            voll = os.path.join(pfad, d)
            z.write(voll, os.path.relpath(voll, wurzel))
PY

echo "  fertig: $ZIEL"
python3 - "$ZIEL" <<'PY'
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
gross = sum(i.file_size for i in z.infolist())
print("  %d Dateien, %.1f MB gepackt, %.1f MB entpackt"
      % (len(z.infolist()), len(open(sys.argv[1], "rb").read()) / 1048576, gross / 1048576))
PY
