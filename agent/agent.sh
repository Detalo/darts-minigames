#!/bin/sh
#  Darts Minigames agent using built-in tools - for macOS and Linux without Python.
#
#  Runs on the home network next to the board, polls its state and reports it
#  outbound to Darts Minigames. No port is opened to the outside and no
#  certificate is needed - the connection always starts from here.
#
#  Commands from the browser (start/stop/reset) come back as the reply to its
#  own report and are then sent to the board locally.
#
#      sh agent.sh --board 192.168.0.10
#
#  Without --board it asks for it. The website's address is in SERVER below
#  and is filled in by the site itself on download.
#
#  ---------------------------------------------------------------------------
#  Why this works without a JSON tool: the board's state is not parsed at all
#  but passed through unchanged - the board's reply goes as a whole into the
#  "state" field. Only the reply from Darts Minigames has to be read, and it
#  is so small and so fixed in shape that sed is enough.
#  That is why this script needs neither jq nor python.
#
#  Required: a POSIX shell and curl (or wget). Both ship with macOS and every
#  Linux installation. Tested with dash and bash.
#  ---------------------------------------------------------------------------

# The website's address. If you download this script from there, the server
# fills in the address it was just reached under - so all you have to enter is
# your own board. --server overrides it.
SERVER="https://darts.example.org"

BOARD=""
CODE=""
INTERVAL="0.25"      # how often the board is polled
IDLE="5"             # interval while nobody is watching

ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'      # without I/O/0/1, easily misread
SCRIPT_DIR=$(dirname "$0")
CODE_FILE="$SCRIPT_DIR/.darts-minigames-code"

# ------------------------------------------------------------- Arguments ----

while [ $# -gt 0 ]; do
    case "$1" in
        --server) SERVER="$2"; shift 2 ;;
        --board)  BOARD="$2";  shift 2 ;;
        --code)   CODE="$2";   shift 2 ;;
        --interval) INTERVAL="$2"; shift 2 ;;
        --idle)   IDLE="$2";   shift 2 ;;
        -h|--help)
            sed -n '2,25p' "$0" | sed 's/^#  \{0,1\}//'
            exit 0 ;;
        *) echo "Unknown option: $1" >&2; exit 1 ;;
    esac
done

# ----------------------------------------------------------------- Tools ----

# Decide once what to talk with. curl ships with macOS and nearly always with
# Linux; wget steps in where it is missing.
if command -v curl >/dev/null 2>&1; then
    TOOL="curl"
elif command -v wget >/dev/null 2>&1; then
    TOOL="wget"
else
    echo "Found neither curl nor wget - one of them is required." >&2
    exit 1
fi

fetch() {          # fetch <url>  -> body to stdout, exit status matters
    if [ "$TOOL" = curl ]; then
        curl -fsS --max-time 5 "$1" 2>/dev/null
    else
        wget -q -O - --timeout=5 "$1" 2>/dev/null
    fi
}

post_report() {    # post_report <url> <json>  -> reply to stdout
    if [ "$TOOL" = curl ]; then
        printf '%s' "$2" | curl -fsS --max-time 10 \
            -H 'Content-Type: application/json; charset=utf-8' \
            --data-binary @- "$1" 2>/dev/null
    else
        wget -q -O - --timeout=10 \
            --header='Content-Type: application/json; charset=utf-8' \
            --post-data="$2" "$1" 2>/dev/null
    fi
}

verb() {           # verb <method> <url>  -> only the exit status matters
    if [ "$TOOL" = curl ]; then
        curl -fsS --max-time 5 -X "$1" -o /dev/null "$2" 2>/dev/null
    else
        # --method only exists from wget 1.15; where it is missing the command
        # is dropped and the agent says so once.
        wget -q -O /dev/null --timeout=5 --method="$1" "$2" 2>/dev/null
    fi
}

# ------------------------------------------------------------- Addresses ----

# Strip http://, drop trailing slashes, add the port - all three are easy to
# get wrong or to copy along from the address bar.
clean_board() {
    b=$(printf '%s' "$1" | sed -e 's#^https\{0,1\}://##' -e 's#/*$##')
    case "$b" in
        *:[0-9]*) : ;;
        *) b="$b:3180" ;;
    esac
    printf '%s' "$b"
}

clean_server() {
    s=$(printf '%s' "$1" | sed 's#/*$##')
    case "$s" in
        http://*|https://*) : ;;
        *) s="https://$s" ;;
    esac
    printf '%s' "$s"
}

# ------------------------------------------------------------------ Code ----

get_code() {
    if [ -n "$CODE" ]; then
        printf '%s' "$CODE" | tr 'a-z' 'A-Z'
        return
    fi
    if [ -r "$CODE_FILE" ]; then
        existing=$(tr -d ' \n\r\t' < "$CODE_FILE" | tr 'a-z' 'A-Z')
        if [ -n "$existing" ]; then
            printf '%s' "$existing"
            return
        fi
    fi
    # 8 characters from 32 give about 1e12 possibilities. Together with the
    # server's rate limiting, guessing is hopeless - and the randomness comes
    # from /dev/urandom, not from $RANDOM.
    new=$(LC_ALL=C tr -dc "$ALPHABET" < /dev/urandom 2>/dev/null | head -c 8)
    if [ ${#new} -ne 8 ]; then
        echo "Could not create an Agent ID (/dev/urandom not readable)." >&2
        exit 1
    fi
    if ! printf '%s\n' "$new" > "$CODE_FILE" 2>/dev/null; then
        echo "Note: the Agent ID could not be saved - it only holds for this run." >&2
    fi
    printf '%s' "$new"
}

# ----------------------------------------------------------------- Start ----

if [ -z "$BOARD" ]; then
    printf 'Address of your Board Manager (e.g. 192.168.0.10): '
    read -r BOARD
fi
if [ -z "$BOARD" ]; then
    echo "Cannot continue without the board's address. Aborting." >&2
    exit 1
fi

SERVER=$(clean_server "$SERVER")
BOARD=$(clean_board "$BOARD")
CODE=$(get_code)

# The name goes into the command URLs - so only let through what can really
# be a host name with a port.
if printf '%s' "$BOARD" | grep -qv '^[A-Za-z0-9._-]\{1,\}:[0-9]\{1,5\}$'; then
    echo "That does not look like a board address: $BOARD" >&2
    exit 1
fi

echo ""
echo "  Darts Minigames agent (shell, using $TOOL)"
echo "  Board   $BOARD"
echo "  Server  $SERVER"
echo ""
echo "  Agent ID for the website:   $CODE"
echo ""
echo "  In the Board window, choose the agent connection and enter this Agent ID."
echo "  Press Ctrl+C to quit."
echo ""

trap 'echo ""; echo "Agent stopped."; exit 0' INT TERM

# ------------------------------------------------------------------ Loop ----

last_state=""
last_link=""
last_sent=0
warned=""
watched=1           # until the server says nobody is watching
verb_warned=0

while :; do
    state=$(fetch "http://$BOARD/api/state")
    if [ -n "$state" ]; then
        link="connected"
        body="{\"code\":\"$CODE\",\"state\":$state,\"board\":\"connected\",\"message\":\"\"}"
    else
        link="error"
        body="{\"code\":\"$CODE\",\"state\":null,\"board\":\"error\",\"message\":\"Board unreachable ($BOARD)\"}"
    fi

    now=$(date +%s)
    limit=1
    [ "$watched" -eq 0 ] && limit="$IDLE"

    changed=0
    [ "$state" != "$last_state" ] && changed=1
    [ "$link" != "$last_link" ] && changed=1

    due=0
    [ $((now - last_sent)) -ge "$limit" ] && due=1

    # If a browser is attached to the room, every change is reported at once
    # and otherwise once a second - so commands arrive quickly, since they
    # ride back as the reply to exactly this report. If nobody is watching,
    # the slow rate is enough: nobody is waiting.
    if { [ "$watched" -eq 1 ] && [ "$changed" -eq 1 ]; } || [ "$due" -eq 1 ]; then
        reply=$(post_report "$SERVER/api/agent/state" "$body")
        if [ -z "$reply" ]; then
            message="Server unreachable: $SERVER"
            if [ "$message" != "$warned" ]; then
                echo "$message" >&2
                warned="$message"
            fi
            sleep 2
            continue
        fi
        if [ -n "$warned" ]; then
            echo "connected to $SERVER"
            warned=""
        fi
        last_state="$state"
        last_link="$link"
        last_sent="$now"

        # Older servers don't send watched - then better stay at the fast
        # rate, otherwise commands would only arrive every five seconds.
        case "$reply" in
            *'"watched"'*false*) watched=0 ;;
            *) watched=1 ;;
        esac

        # "cmds": ["reset", "stop"]  ->  reset stop
        cmds=$(printf '%s' "$reply" \
            | sed -n 's/.*"cmds"[[:space:]]*:[[:space:]]*\[\([^]]*\)\].*/\1/p' \
            | tr -d '"' | tr ',' ' ')
        for cmd in $cmds; do
            case "$cmd" in
                start|stop) method="PUT" ;;
                reset)      method="POST" ;;
                *)          continue ;;
            esac
            if verb "$method" "http://$BOARD/api/$cmd"; then
                echo "Command $cmd sent to the board"
            elif [ "$TOOL" = wget ] && [ "$verb_warned" -eq 0 ]; then
                echo "Start/Stop/Reset need wget 1.15 or newer (--method)." >&2
                echo "Darts still come through." >&2
                verb_warned=1
            else
                echo "Command $cmd failed" >&2
            fi
        done
    fi

    sleep "$INTERVAL"
done
