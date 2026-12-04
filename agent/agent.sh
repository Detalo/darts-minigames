#!/bin/sh
#  Darts-Minigames-Agent mit Bordmitteln - fuer macOS und Linux ohne Python.
#
#  Laeuft im Heimnetz neben dem Board, fragt dessen Zustand ab und meldet ihn
#  ausgehend an Darts Minigames. Nach aussen wird kein Port geoeffnet und kein
#  Zertifikat gebraucht - die Verbindung geht immer von hier los.
#
#  Befehle aus dem Browser (start/stop/reset) kommen als Antwort auf die eigene
#  Meldung zurueck und werden dann lokal ans Board geschickt.
#
#      sh agent.sh --board 192.168.0.10
#
#  Ohne --board fragt er danach. Die Adresse der Webseite steht unten in SERVER
#  und wird beim Herunterladen von der Seite selbst eingetragen.
#
#  ---------------------------------------------------------------------------
#  Warum das ohne JSON-Werkzeug auskommt: der Zustand des Boards wird gar nicht
#  ausgewertet, sondern unveraendert durchgereicht - die Antwort des Boards
#  wandert als Ganzes in das Feld "state". Auszulesen ist nur die Antwort von
#  Darts Minigames, und die ist so klein und so fest geformt, dass sed genuegt.
#  Deshalb braucht dieses Skript kein jq und kein python.
#
#  Gebraucht werden: eine POSIX-Shell und curl (oder wget). Beides ist auf
#  macOS bzw. jeder Linux-Installation vorhanden. Getestet mit dash und bash.
#  ---------------------------------------------------------------------------

# Adresse der Webseite. Laedt man dieses Skript dort herunter, traegt der Server
# hier die Adresse ein, unter der er gerade erreicht wurde - eintragen muss man
# also nur noch sein eigenes Board. Mit --server laesst sie sich uebergehen.
SERVER="https://darts.example.org"

BOARD=""
CODE=""
INTERVAL="0.25"      # Takt, in dem das Board gefragt wird
IDLE="5"             # Takt, solange niemand zusieht

ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'      # ohne I/O/0/1, die verliest man
ORDNER=$(dirname "$0")
CODE_FILE="$ORDNER/.darts-minigames-code"

# ------------------------------------------------------------- Argumente ----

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
        *) echo "Unbekannte Angabe: $1" >&2; exit 1 ;;
    esac
done

# ------------------------------------------------------------- Werkzeuge ----

# Einmal festlegen, womit gesprochen wird. curl ist auf macOS ab Werk dabei,
# auf Linux fast immer; wget springt ein, wo es fehlt.
if command -v curl >/dev/null 2>&1; then
    WERKZEUG="curl"
elif command -v wget >/dev/null 2>&1; then
    WERKZEUG="wget"
else
    echo "Weder curl noch wget gefunden - eines von beiden wird gebraucht." >&2
    exit 1
fi

hole() {           # hole <url>  -> Rumpf auf die Ausgabe, Rueckgabewert zaehlt
    if [ "$WERKZEUG" = curl ]; then
        curl -fsS --max-time 5 "$1" 2>/dev/null
    else
        wget -q -O - --timeout=5 "$1" 2>/dev/null
    fi
}

melde() {          # melde <url> <json>  -> Antwort auf die Ausgabe
    if [ "$WERKZEUG" = curl ]; then
        printf '%s' "$2" | curl -fsS --max-time 10 \
            -H 'Content-Type: application/json; charset=utf-8' \
            --data-binary @- "$1" 2>/dev/null
    else
        wget -q -O - --timeout=10 \
            --header='Content-Type: application/json; charset=utf-8' \
            --post-data="$2" "$1" 2>/dev/null
    fi
}

verb() {           # verb <methode> <url>  -> nur der Rueckgabewert zaehlt
    if [ "$WERKZEUG" = curl ]; then
        curl -fsS --max-time 5 -X "$1" -o /dev/null "$2" 2>/dev/null
    else
        # --method gibt es erst ab wget 1.15; wo es fehlt, bleibt der Befehl
        # liegen und der Agent sagt das einmal.
        wget -q -O /dev/null --timeout=5 --method="$1" "$2" 2>/dev/null
    fi
}

# -------------------------------------------------------------- Adressen ----

# http:// abschneiden, Schraegstrich hinten weg, Port ergaenzen - alles drei
# tippt man leicht falsch oder kopiert es aus der Adresszeile mit.
aufraeumen_board() {
    b=$(printf '%s' "$1" | sed -e 's#^https\{0,1\}://##' -e 's#/*$##')
    case "$b" in
        *:[0-9]*) : ;;
        *) b="$b:3180" ;;
    esac
    printf '%s' "$b"
}

aufraeumen_server() {
    s=$(printf '%s' "$1" | sed 's#/*$##')
    case "$s" in
        http://*|https://*) : ;;
        *) s="https://$s" ;;
    esac
    printf '%s' "$s"
}

# ------------------------------------------------------------------ Code ----

hole_code() {
    if [ -n "$CODE" ]; then
        printf '%s' "$CODE" | tr 'a-z' 'A-Z'
        return
    fi
    if [ -r "$CODE_FILE" ]; then
        vorhanden=$(tr -d ' \n\r\t' < "$CODE_FILE" | tr 'a-z' 'A-Z')
        if [ -n "$vorhanden" ]; then
            printf '%s' "$vorhanden"
            return
        fi
    fi
    # 8 Zeichen aus 32 sind rund 1e12 Moeglichkeiten. Zusammen mit der
    # Ratenbegrenzung im Server ist Durchprobieren damit aussichtslos - und der
    # Zufall kommt aus /dev/urandom, nicht aus $RANDOM.
    neu=$(LC_ALL=C tr -dc "$ALPHABET" < /dev/urandom 2>/dev/null | head -c 8)
    if [ ${#neu} -ne 8 ]; then
        echo "Konnte keinen Code erzeugen (/dev/urandom nicht lesbar)." >&2
        exit 1
    fi
    if ! printf '%s\n' "$neu" > "$CODE_FILE" 2>/dev/null; then
        echo "Hinweis: Code konnte nicht gemerkt werden - er gilt nur fuer diesen Lauf." >&2
    fi
    printf '%s' "$neu"
}

# ----------------------------------------------------------------- Start ----

if [ -z "$BOARD" ]; then
    printf 'Adresse deines Board-Managers (z. B. 192.168.0.10): '
    read -r BOARD
fi
if [ -z "$BOARD" ]; then
    echo "Ohne die Adresse des Boards geht es nicht. Abbruch." >&2
    exit 1
fi

SERVER=$(aufraeumen_server "$SERVER")
BOARD=$(aufraeumen_board "$BOARD")
CODE=$(hole_code)

# In die Adresse der Befehle geht der Name ein - also nur durchlassen, was
# wirklich ein Rechnername mit Port sein kann.
if printf '%s' "$BOARD" | grep -qv '^[A-Za-z0-9._-]\{1,\}:[0-9]\{1,5\}$'; then
    echo "Das sieht nicht nach einer Board-Adresse aus: $BOARD" >&2
    exit 1
fi

echo ""
echo "  Darts-Minigames-Agent (Shell, ueber $WERKZEUG)"
echo "  Board   $BOARD"
echo "  Server  $SERVER"
echo ""
echo "  Code fuer die Webseite:   $CODE"
echo ""
echo '  Im Board-Fenster "Ueber den Agenten" waehlen und diesen Code eintragen.'
echo "  Beenden mit Strg+C."
echo ""

trap 'echo ""; echo "Agent beendet."; exit 0' INT TERM

# -------------------------------------------------------------- Schleife ----

letzter_zustand=""
letzter_link=""
letzter_ruf=0
gemeldet=""
beobachtet=1        # bis der Server sagt, dass niemand zusieht
verb_gewarnt=0

while :; do
    zustand=$(hole "http://$BOARD/api/state")
    if [ -n "$zustand" ]; then
        link="connected"
        koerper="{\"code\":\"$CODE\",\"state\":$zustand,\"board\":\"connected\",\"message\":\"\"}"
    else
        link="error"
        koerper="{\"code\":\"$CODE\",\"state\":null,\"board\":\"error\",\"message\":\"Board nicht erreichbar ($BOARD)\"}"
    fi

    jetzt=$(date +%s)
    grenze=1
    [ "$beobachtet" -eq 0 ] && grenze="$IDLE"

    geaendert=0
    [ "$zustand" != "$letzter_zustand" ] && geaendert=1
    [ "$link" != "$letzter_link" ] && geaendert=1

    faellig=0
    [ $((jetzt - letzter_ruf)) -ge "$grenze" ] && faellig=1

    # Haengt ein Browser am Raum, wird jede Aenderung sofort gemeldet und sonst
    # einmal je Sekunde - damit Befehle schnell ankommen, denn sie reisen als
    # Antwort auf genau diese Meldung zurueck. Sieht niemand zu, reicht der
    # langsame Takt: es wartet ja keiner.
    if { [ "$beobachtet" -eq 1 ] && [ "$geaendert" -eq 1 ]; } || [ "$faellig" -eq 1 ]; then
        antwort=$(melde "$SERVER/api/agent/state" "$koerper")
        if [ -z "$antwort" ]; then
            meldung="Server nicht erreichbar: $SERVER"
            if [ "$meldung" != "$gemeldet" ]; then
                echo "$meldung" >&2
                gemeldet="$meldung"
            fi
            sleep 2
            continue
        fi
        if [ -n "$gemeldet" ]; then
            echo "verbunden mit $SERVER"
            gemeldet=""
        fi
        letzter_zustand="$zustand"
        letzter_link="$link"
        letzter_ruf="$jetzt"

        # watched fehlt bei aelteren Servern - dann lieber im schnellen Takt
        # bleiben, sonst kaemen Befehle nur noch im Fuenf-Sekunden-Takt an.
        case "$antwort" in
            *'"watched"'*false*) beobachtet=0 ;;
            *) beobachtet=1 ;;
        esac

        # "cmds": ["reset", "stop"]  ->  reset stop
        befehle=$(printf '%s' "$antwort" \
            | sed -n 's/.*"cmds"[[:space:]]*:[[:space:]]*\[\([^]]*\)\].*/\1/p' \
            | tr -d '"' | tr ',' ' ')
        for befehl in $befehle; do
            case "$befehl" in
                start|stop) methode="PUT" ;;
                reset)      methode="POST" ;;
                *)          continue ;;
            esac
            if verb "$methode" "http://$BOARD/api/$befehl"; then
                echo "Befehl $befehl ans Board"
            elif [ "$WERKZEUG" = wget ] && [ "$verb_gewarnt" -eq 0 ]; then
                echo "Start/Stop/Reset brauchen wget 1.15 oder neuer (--method)." >&2
                echo "Die Wuerfe kommen trotzdem an." >&2
                verb_gewarnt=1
            else
                echo "Befehl $befehl fehlgeschlagen" >&2
            fi
        done
    fi

    sleep "$INTERVAL"
done
