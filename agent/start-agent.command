#!/bin/sh
#  Start the Darts Minigames agent - double-click it on macOS.
#
#  The .command extension makes the Finder open a Terminal and run the script
#  in it. Needed once for that to work:
#
#      chmod +x start-agent.command
#
#  On first start the Gatekeeper warning appears ("not from the App Store").
#  Right-click the file -> Open, then confirm once.
#
#  This file must sit next to agent.py and board.py.

cd "$(dirname "$0")" || exit 1

if [ ! -f agent.py ] || [ ! -f board.py ]; then
    echo
    echo "  agent.py or board.py is missing - both must sit next to this file."
    echo "  Download:"
    echo "    https://darts.example.org/download/agent.py"
    echo "    https://darts.example.org/download/board.py"
    echo
    read -r _ 2>/dev/null
    exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
    echo
    echo "  python3 is not available. On macOS it comes with the developer tools:"
    echo "    xcode-select --install"
    echo
    read -r _ 2>/dev/null
    exit 1
fi

#  The website's address is already in agent.py - it is filled in there on
#  download. All that is missing here is the board.
#
#  If you don't want to answer on every start, put your board address
#  between the quotes, e.g.:  BOARD="192.168.0.10"
BOARD=""

set --
[ -n "$BOARD" ] && set -- --board "$BOARD"

python3 agent.py "$@"

echo
echo "  The agent has stopped. You can close this window."
read -r _ 2>/dev/null
