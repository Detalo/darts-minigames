#!/bin/sh
#  Start the Darts Minigames agent (shell) - double-click it on macOS.
#
#  The counterpart to start-agent.command, just for the shell agent: it needs
#  no Python, only curl - and every Mac has that.
#
#  The .command extension makes the Finder open a Terminal and run the script
#  in it. Needed once for that to work:
#
#      chmod +x start-agent-shell.command
#
#  On first start the Gatekeeper warning appears ("not from the App Store").
#  Right-click the file -> Open, then confirm once.
#
#  This file must sit next to agent.sh.
#
#  There is no double-click starter on Linux: there you run the agent
#  directly with  sh agent.sh --board 192.168.0.10

cd "$(dirname "$0")" || exit 1

if [ ! -f agent.sh ]; then
    echo
    echo "  agent.sh is missing - it must sit next to this file."
    echo "  Download: https://darts.example.org/download/agent.sh"
    echo
    read -r _ 2>/dev/null
    exit 1
fi

#  The website's address is already in agent.sh - it is filled in there on
#  download. All that is missing here is the board.
#
#  If you don't want to answer on every start, put your board address
#  between the quotes, e.g.:  BOARD="192.168.0.10"
BOARD=""

set --
[ -n "$BOARD" ] && set -- --board "$BOARD"

sh agent.sh "$@"

echo
echo "  The agent has stopped. You can close this window."
read -r _ 2>/dev/null
