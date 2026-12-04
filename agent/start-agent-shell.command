#!/bin/sh
#  Darts-Minigames-Agent (Shell) starten - zum Doppelklicken unter macOS.
#
#  Das Gegenstueck zu start-agent.command, nur fuer den Shell-Agenten: der
#  braucht kein Python, sondern nur curl - und das ist auf jedem Mac dabei.
#
#  Die Endung .command sorgt dafuer, dass der Finder ein Terminal oeffnet und
#  das Skript darin ausfuehrt. Einmal noetig, damit das geht:
#
#      chmod +x start-agent-shell.command
#
#  Beim ersten Start meldet sich die Gatekeeper-Warnung ("stammt nicht aus dem
#  App Store"). Rechtsklick auf die Datei -> Oeffnen, dann einmal bestaetigen.
#
#  Diese Datei muss neben agent.sh liegen.
#
#  Unter Linux gibt es keinen Doppelklick-Starter: dort ruft man den Agenten
#  direkt auf, mit  sh agent.sh --board 192.168.0.10

cd "$(dirname "$0")" || exit 1

if [ ! -f agent.sh ]; then
    echo
    echo "  agent.sh fehlt - sie muss neben dieser Datei liegen."
    echo "  Herunterladen: https://darts.example.org/download/agent.sh"
    echo
    read -r _ 2>/dev/null
    exit 1
fi

#  Die Adresse der Webseite steht schon in agent.sh - sie wird beim
#  Herunterladen dort eingetragen. Fehlt hier nur noch das Board.
#
#  Wer nicht bei jedem Start antworten will, traegt seine Board-Adresse
#  zwischen die Anfuehrungszeichen ein, z. B.:  BOARD="192.168.0.10"
BOARD=""

set --
[ -n "$BOARD" ] && set -- --board "$BOARD"

sh agent.sh "$@"

echo
echo "  Der Agent wurde beendet. Fenster kann zu."
read -r _ 2>/dev/null
