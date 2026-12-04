#!/bin/sh
#  Darts-Minigames-Agent starten - zum Doppelklicken unter macOS.
#
#  Die Endung .command sorgt dafuer, dass der Finder ein Terminal oeffnet und
#  das Skript darin ausfuehrt. Einmal noetig, damit das geht:
#
#      chmod +x start-agent.command
#
#  Beim ersten Start meldet sich die Gatekeeper-Warnung ("stammt nicht aus dem
#  App Store"). Rechtsklick auf die Datei -> Oeffnen, dann einmal bestaetigen.
#
#  Diese Datei muss neben agent.py und board.py liegen.

cd "$(dirname "$0")" || exit 1

if [ ! -f agent.py ] || [ ! -f board.py ]; then
    echo
    echo "  agent.py oder board.py fehlt - beide muessen neben dieser Datei liegen."
    echo "  Herunterladen:"
    echo "    https://darts.example.org/download/agent.py"
    echo "    https://darts.example.org/download/board.py"
    echo
    read -r _ 2>/dev/null
    exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
    echo
    echo "  python3 ist nicht da. Unter macOS kommt es mit den Entwicklerwerkzeugen:"
    echo "    xcode-select --install"
    echo
    read -r _ 2>/dev/null
    exit 1
fi

#  Die Adresse der Webseite steht schon in agent.py - sie wird beim
#  Herunterladen dort eingetragen. Fehlt hier nur noch das Board.
#
#  Wer nicht bei jedem Start antworten will, traegt seine Board-Adresse
#  zwischen die Anfuehrungszeichen ein, z. B.:  BOARD="192.168.0.10"
BOARD=""

set --
[ -n "$BOARD" ] && set -- --board "$BOARD"

python3 agent.py "$@"

echo
echo "  Der Agent wurde beendet. Fenster kann zu."
read -r _ 2>/dev/null
