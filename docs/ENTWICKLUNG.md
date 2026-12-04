# Entwicklung

Wie Darts Minigames aufgebaut ist, wie es sich bedient und wo man schraubt.

Schlanker Prototyp, nur Python-Standardbibliothek (laeuft mit dem System-Python 3.9 des Macs)
und ES-Module im Browser – kein Build, kein Paketmanager.

## Starten
```
python3 server.py            # http://localhost:8080  (PORT=... zum Aendern)
```
Beim ersten Oeffnen fragt die Seite nach den Spielernamen (spaeter ueber **Lobby**
in der Leiste zu aendern). Alles zum Board – Weg, Adresse, Verbinden/Trennen, Zustand
und die Befehle Start/Stop/Reset – steckt hinter dem Knopf **Board** links in der Leiste.

## Ohne Board spielen
**Ein Autodarts-Board ist nicht noetig.** Im Fenster **Board** steht ganz oben
*Ohne Board – von Hand*; damit wird jeder Modus ganz normal spielbar, die Pfeile
kommen per Klick auf die Scheibe statt aus der Erkennung:

* **Tippen** setzt einen Pfeil. Zweimal dieselbe Stelle antippen setzt zwei Pfeile –
  dreimal T20 geht also, ohne zu zielen.
* **Ziehen** verschiebt einen liegenden Pfeil (Tippen und Ziehen unterscheidet die
  Basis an der zurueckgelegten Strecke, `DRAG_MIN` in core/game.js).
* **Knapp neben die Scheibe** tippen ist ein Fehlwurf und zaehlt als Pfeil; weit
  daneben passiert nichts, das ist ein Vertipper.
* **zurueck** raeumt den zuletzt gesetzten Pfeil wieder ab.
* **weiter** schliesst ab – auch den Wurf beim Ausbullen. Mit Board uebernimmt das
  der Takeout; von Hand gibt es keinen, und ohne diesen Knopf steckte jedes Spiel
  schon beim Ausbullen fest. Genau das war lange der Fall.

Ton, Zoom auf den Treffer und die Zwischenmeldungen ("BUST", "Gesperrt", …) gibt es
dabei genauso wie mit Board – ein von Hand gesetzter Pfeil laeuft durch dieselben
Stellen wie ein erkannter.

Beides geht auch gemischt: der eine spielt online mit Board, der andere von Hand.

## Board anbinden
Der Browser holt den Board-Zustand selbst, entweder direkt vom Board-Manager oder
ueber einen Agenten im Heimnetz des Spielers. Welcher Weg wann passt und was er
braucht, steht in **[ANBINDUNG.md](ANBINDUNG.md)** – das ist auch die Seite, die man Mitspielern gibt.

Kurz:
- **Von Hand** (Transport `manual`): gar keine Verbindung, siehe oben.
- **Direkt** (`static/core/link.js`, Transport `direct`): Der Browser fragt
  `http://IP:3180/api/state` im Takt von `UI.pollMs` ab. Laeuft Darts Minigames ueber https,
  blockt der Browser das als Mixed Content – dann braucht es entweder Chrome mit
  seiner Nachfrage oder ein https-Zertifikat vor dem Board.
- **Lesezeichen** (`static/bruecke.js`, Transport `agent`): derselbe Handel wie
  der Agent, aber ohne Datei. Der Text wird im Board-Fenster geholt, Code und
  Zieladresse werden eingesetzt, und das Ganze haengt als `javascript:`-Adresse
  an einem Verweis zum Hineinziehen in die Lesezeichenleiste. Angeklickt wird er
  **auf der Seite des Board-Managers** - dort ist er gleicher Ursprung wie das
  Board, deshalb greift weder Mixed Content noch die Erlaubnisfrage, und es geht
  auch in Firefox und Safari. Dafuer ist `/api/agent/state` der einzige Pfad mit
  `Access-Control-Allow-Origin: *` (siehe `Handler.OFFEN`).
- **Agent** (Transport `agent`): Laeuft beim Spieler neben dem Board und meldet
  den Zustand ausgehend an den Server. Es gibt ihn dreimal, mit gleichem
  Verhalten (und fuer Windows zusaetzlich als fertiges Paket mit eigener
  Python-Laufzeit, siehe `tools/build-windows-paket.sh`) – so kommt jedes System ohne Nachinstallieren aus:
  `agent.py` (Python, haelt die WS-Verbindung zum Board und erfaehrt jeden Wurf
  sofort), `agent.ps1` (PowerShell, Windows ohne Python) und `agent.sh`
  (POSIX-Shell mit curl, macOS und Linux ohne Python). Die beiden letzten
  fragen das Board viermal je Sekunde ab statt zu lauschen: einen WebSocket
  von Hand zu sprechen ist dort heikel bis unmoeglich, und im Heimnetz kostet
  Nachfragen nichts.
  Der Browser liest ihn dort per SSE unter einem Code ab. Kein Port, kein
  Zertifikat, jeder Browser.
  Befehle reisen als Antwort auf die Agenten-Meldung zurueck – darum meldet der
  Agent im Sekundentakt, solange ein Browser am Raum haengt. Haengt keiner
  (`watched` in der Serverantwort), faellt er auf `--idle` Sekunden zurueck.

## Online spielen

Zwei Spieler, zwei Boards, eine Partie. Das Fenster **Lobby** in der Leiste
fragt zuerst das Einzige, worauf es ankommt: zu zweit an einem Board oder online
gegeneinander? Wer "online" waehlt, hat zwei Wege vor sich – **Lobby eroeffnen**
oder den Code des Gastgebers eintragen. Beide bleiben dabei mit ihrem eigenen
Autodarts-Board verbunden; an der Anbindung (core/link.js) aendert sich nichts.
Gastgeber ist Spieler A, wer beitritt ist Spieler B.

Am bequemsten ist der **Einladungslink**: der Gastgeber kopiert ihn aus dem
Lobby-Fenster, der Mitspieler oeffnet ihn und ist drin, ohne etwas abzutippen
(`?lobby=CODE`, ausgewertet in main.js). Der Parameter wird danach sofort aus der
Adresse genommen, sonst landet man nach jedem Neuladen wieder in dieser Lobby.

Online zaehlt nur der **eigene** Name: man traegt ihn in sein eigenes Feld ein,
und wie der andere heisst, sagt dessen Seite – mit dem Spielstand, und schon
vorher mit der ersten Chatzeile.

**Neuladen mitten im Spiel** kostet nichts. Dass es das einmal tat, lag an zwei
Dingen, die beide behoben sind: `restore()` loeschte den gemerkten Eintrag ueber
`leave()` und schrieb ihn nie zurueck (die Lobby ueberlebte genau ein F5), und
beim Wiederaufbau der Ansicht legte `enter()` ein frisches Spiel an und schickte
es dem Mitspieler, bevor der echte Stand ankam – der stand damit schlagartig
wieder bei 501. Die Gegenmittel stehen bei `adopt()` in core/game.js und im Kopf
von core/lobby.js.

Uebertragen wird der **Spielzustand**, nicht die einzelnen Wuerfe. Der Grund:
`this.g` haelt den kompletten Stand und wird fuer "Aufnahme zurueck" ohnehin
schon geklont, ist also vollstaendig serialisierbar. Wuerden nur die Wuerfe
uebertragen und beide Seiten rechneten selbst weiter, liefen sie auseinander,
sobald ein Modus wuerfelt – sechs der zehn tun das – oder die Einstellungen der
beiden Browser sich unterscheiden.

Es sendet immer die Seite, die gerade wirft. Die andere uebernimmt und
**ignoriert solange ihr eigenes Board**; sonst wuerde der eigene Takeout die
Aufnahme des Mitspielers beenden. Wer am Zug ist, steht in `g` (`thrower` bzw.
`bullPlayer`), und weil beide denselben `g` lesen, sind sie sich darueber immer
einig.

**Die Einblendungen reisen mit.** Gerechnet wird nur auf der Seite, die gerade
wirft – und dort lief lange auch nur die Einblendung. Der Mitspieler bekam den
neuen Stand, aber niemand sagte ihm, dass er dran ist: Wer nicht zufaellig auf
die Spielerkarten schaute, stand vor seinem Board und wartete. Darum haengt
`next()` bzw. `finish()` die Meldung an den naechsten veroeffentlichten Stand
(`mark()` in core/game.js), und die Gegenseite zeigt sie einmal mitsamt Ton
(`showNote()`, gerufen aus main.js, sobald die Ansicht steht). Die Kennung
enthaelt die eigene Spielernummer – sonst hielte der eine die erste Meldung des
anderen fuer seine eigene, schon gezeigte. Nachgeliefertes nach einem Neuladen
wird nur abgehakt, nicht gezeigt.

Eine Feinheit, die man beim Bauen leicht uebersieht: Gerade der Zustand, der den
Zug *uebergibt*, entsteht in dem Augenblick, in dem man die Kontrolle verliert.
Wer nur sendet, solange er am Zug ist, sendet ihn nie – und der Mitspieler
erfaehrt nicht, dass er dran ist. Darum darf nach dem Verlust der Kontrolle noch
genau eine Meldung raus (`_drove` in core/game.js).

### Wer darf was

Online haengen zwei verschiedene Rechte am Spiel, und man verwechselt sie leicht:

| | Gastgeber | wer beitritt |
|---|---|---|
| Spiel aus dem Menue waehlen | ja | nein |
| Einstellungen, "Spiel starten", "Neues Spiel", "Neues Leg" | ja | nein |
| eigene Pfeile setzen, verschieben, abraeumen | in seiner Aufnahme | in seiner Aufnahme |
| "weiter" (Aufnahme abschliessen) | in seiner Aufnahme | in seiner Aufnahme |

In `core/game.js` sind das `mayConfigure()` (gehoert dem Gastgeber) und
`inControl()` (haengt an der Reihe). Wo eines von beiden fehlt, ist der Knopf
**gesperrt** statt stillschweigend wirkungslos – sonst drueckt man und wundert
sich. Steht eine Entscheidung an, die nur der Gastgeber treffen kann, steht
**"Warte auf Host"** da: im Einstellpanel ueber der Scheibe an der Stelle der
Felder, am Spielende klein am Ende der Knopfzeile.

**"zurueck" endet online an der laufenden Aufnahme.** Die eigenen Pfeile lassen
sich abraeumen, solange sie liegen; einen Schritt weiter zurueck holte einen
Stand von vor dem Zug des Mitspielers und loeschte damit dessen Wuerfe. Dazu
kommt, dass `undos` nur lokal liegt – jede Seite sichert nur ihre eigenen
Aufnahmen, der oberste Eintrag ist nach einer Runde also ohnehin veraltet.
Praktisch heisst das: eine falsch erkannte Zahl korrigiert man, **bevor** man
"weiter" drueckt. Offline bleibt alles wie gehabt.

Dateien: `core/lobby.js` (Verbindung), `/api/lobby/send` und
`/api/lobby/stream` im Server, Bedienung in `core/players.js`.

## Chat

Solange man in einer Online-Lobby ist, sitzt unten rechts eine Sprechblase; ein
Klick klappt das Chatfenster auf. Lokal ist sie nicht da – da steht der andere
ja daneben.

Kommt etwas herein, **waehrend das Fenster zu ist**, poppt die Nachricht ueber
der Blase auf und steht dort `UI.chatPopMs` lang (Standard 10 s, im
Einstellungsfenster unter "Einblendungen"). Der Grund: wer auf die Scheibe
schaut, sieht die kleine Zahl an der Blase nicht. Ein Klick darauf oeffnet das
Fenster. Mehrere kurz hintereinander stapeln sich (hoechstens drei) und laufen
jede fuer sich ab – die neueste zu nehmen und die davor zu ueberschreiben wuerde
Nachrichten verschlucken. Bei offenem Fenster poppt nichts, da steht die Zeile
ja schon.

Das Fenster waechst beim Oeffnen aus der Blase heraus und faellt beim Schliessen
dorthin zurueck; die Blase dreht dabei Sprechblase und Kreuz ineinander. Damit
das Zuklappen ueberhaupt zu sehen ist, haengt das Fenster **absolut** ueber der
Blase und wird nur unsichtbar geschaltet – mit `display:none` gaebe es das
Element im Moment des Schliessens schon nicht mehr, und was es nicht gibt, kann
nicht hinausfahren. Alles Bewegte steht im Abschnitt "Bewegung" in `style.css`
und ist damit ueber **Bewegung und Animationen** abschaltbar.

Der Chat nimmt denselben Weg wie der Spielstand und wird vom Server getrennt
davon aufgehoben: die letzten 40 Zeilen je Lobby, damit ein Neuladen das
Gespraech nicht kostet. Getrennt deshalb, weil der Server nur **einen** letzten
Spielstand vorhaelt – laege der Chat im selben Fach, wuerde nach dem Plaudern
der Stand nicht mehr nachgeliefert.

Nachgeliefertes ist mit `replay` markiert und nach laufender Nummer sortiert;
der Browser erkennt daran Doppeltes und weiss, was Vergangenheit ist (es klopft
also nicht und zaehlt nicht als ungelesen). Die eigene Zeile erscheint erst,
wenn sie ueber den Strom zurueckkommt – so steht im Fenster nur, was der Server
wirklich angenommen hat. Dateien: `core/chat.js`, Aussehen unter `.chat` in
`style.css`.

## Aufbau
```
server.py            HTTP-Server: Frontend und Agenten-Vermittlung
                     (/api/agent/state, /api/cmd, /api/state, /api/stream (SSE)).
                     Spricht selbst nie mit einem Board.
static/              das Frontend (ES-Module, Aufbau weiter unten)
static/bruecke.js    das Lesezeichen (siehe oben): laeuft im Browser des
                     Spielers auf der Seite des Board-Managers

agent/               alles, was beim Spieler neben dem Board laeuft; der Server
                     bietet es unter /download/ an
  agent.py           meldet den Zustand ausgehend an den Server, holt von dort
                     die Befehle ab. Ohne Argumente fragt er danach.
  board.py           eigener WebSocket-Client (RFC 6455) zum Board-Manager
                     (ws://IP:3180/api/events?type=state), Auto-Reconnect.
                     Wird nur von agent.py gebraucht.
  agent.ps1          derselbe Agent fuer Windows ohne Python. Fragt das Board
                     per HTTP ab statt per WebSocket.
  agent.sh           derselbe Agent als POSIX-Shell-Skript: nur curl (oder
                     wget) noetig.
  start-agent*.cmd / start-agent*.command
                     Doppelklick-Starter fuer Windows bzw. macOS

tools/build-windows-paket.sh
                     baut agent/darts-minigames-agent-windows.zip: eingebettete
                     Python-Laufzeit von python.org (Pruefsumme im Skript)
                     plus agent.py, board.py und einen Starter. Nicht im Repo,
                     einmal auf dem Server bauen reicht.
deploy/              systemd-Unit fuer den Server, siehe ../deploy/README.md
docs/ANBINDUNG.md    Anleitung fuer Mitspieler: alle Wege zum Board
docs/NEUER-SPIELMODUS.md
                     Kontext fuer eine KI, die einen Spielmodus entwirft
docs/Caddyfile.beispiel
                     TLS-Proxy vor den Board-Manager (Weg 4)

static/
  config.js          ALLE Einstellungen: Radien, Farben, Spielerfarben, Toene,
                     Standardwerte je Spielmodus. Hier wird geschraubt – und ganz
                     unten werden die im Browser gespeicherten Abweichungen
                     (Einstellungsfenster) wieder hineingeschrieben.
  index.html         nur Geruest: Navileiste, Menue, Modale
  main.js            baut Menue und Spielansichten, verdrahtet Navigation und Strom
  core/
    Bausteine, die jedes Spiel nutzt:
    board.js         Scheibe zeichnen, Geometrie, Segmente, Marker, Zoom, Trefferton
    sound.js         Signale aus config.js abspielen
    lobby.js         Online-Lobby: Spielstand und Chat zwischen zwei Browsern
                     teilen, Wiederaufnahme nach dem Neuladen
    chat.js          Chatfenster unten rechts – nur waehrend einer Online-Lobby
    link.js          Anbindung des Boards: Transporte "direct" und "agent",
                     dahinter identisches onState/onLink fuer alle Spiele
    game.js          Basis aller Spielmodi (Ausbullen, Aufnahmen, Anzeige, Eingabe)
    layout.js        erzeugt Menue-Kachel und Spielansicht aus der Beschreibung
    icons.js         Zeichen der Menue-Kacheln (Inline-SVG, spec.icon nennt den Namen)
    area.js          Bausatz fuer Flaechen-Spiele (Farbschlacht, Eroberung)
    players.js       das Lobby-Fenster: Spielernamen und das Online-Spiel
                     (Knopf "Lobby" in der Leiste)
    prompt.js        Prompt-Vorlage fuer einen neuen Modus
    settings.js      Einstellungsfenster (Zahnrad in der Navileiste)
    theme.js         Designs: Liste, Scheiben-, Spieler- und Markerfarben
  games/
    index.js         Liste aller Modi (= Reihenfolge im Menue) und die Menue-Gruppen
    x01.js sperre.js boccia.js farbe.js erobern.js fight.js golf.js tower.js
    ansage.js finish.js
```

Die Spiele wissen nichts davon, woher der Board-Zustand kommt: `core/link.js` liefert
ueber `onState()` immer dasselbe state-Objekt des Board-Managers, egal ob es direkt aus
dem Heimnetz oder ueber den Agenten kam. Ein weiterer Transport waere dort einzuhaengen,
ohne ein Spiel anzufassen. Der Weg "von Hand" ist der Grenzfall davon: er liefert nie
einen Zustand, die Pfeile entstehen im Spiel selbst.

## Neues Mini-Spiel hinzufuegen
**Eine Datei in `games/` plus eine Zeile in `games/index.js`.** Kein HTML, kein CSS,
keine Aenderung an `main.js`: Menue-Kachel, Spielansicht, Setup-Panel, Spielerkarten,
Wurf-Felder und Regeltext entstehen aus der Beschreibung im Modul.

```js
import { defineGame, OTHER } from "../core/game.js";

export default defineGame({
  id: "meinspiel",            // zugleich Praefix aller Element-Ids
  title: "Mein Spiel",
  icon: "dart",               // Zeichen der Kachel, Namen in core/icons.js
  group: "mini",              // Menue-Gruppe: "klassisch" | "mini" | "werkzeug"
  blurb: "Kurztext auf der Menue-Kachel.",
  rules: ["Zeile 1", "Zeile 2"],
  setup: [{ key: "rounds", type: "select", label: "Runden", options: [3, 5], def: 3 }],
  stats: [{ key: "score", kind: "big" }, { key: "info", kind: "small" }],
  side:  { title: "Aufnahmen", kind: "list" },   // oder kind: "table"

  newState(cfg) { return { score: [0, 0] }; },   // cfg = GAME[id] aus config.js
  onTurnEnd(darts) { /* ... */ },                // volle Kontrolle
  // oder: onTurn(darts) + onRound(turns, msg) fuer "beide werfen, dann Auswertung"
  phaseText() {}, turnText() {}, stat(p) {}, box(t, i) {},
});
```

Die Basis erledigt: Setup-Panel einlesen, Ausbullen, Pfeile aus dem Board-Strom,
Takeout als Aufnahmeende, manuelles Setzen/Verschieben per Klick, Zoom auf den Treffer,
Toene, Einblendungen (`this.flash` / `this.next` / `this.finish`), Spielernamen,
Sieger-Ermittlung (`this.leader`, `this.winnerText`, `this.versus`) und den Knopf **zurueck**.

> **Wichtig fuer neue Modi:** Der ganze Spielstand muss in `this.g` liegen. Vor jeder
> Wertung sichert die Basis davon eine tiefe Kopie; "zurueck" stellt sie wieder
> her. Was ein Modus stattdessen in einer Modulvariablen oder auf `this` ablegt, kommt
> beim Zurueckholen nicht mit. Ausnahme sind Arbeitsmittel ohne Spielstand wie ein
> Canvas (siehe `init()` in farbe.js).

Der Knopf **Prompt** in der Navileiste kopiert eine ausfuellbare Vorlage mit genau
diesen Angaben in die Zwischenablage.

## Designs
Vier Anmutungen, umschaltbar im Einstellungsfenster: **Klassisch (dunkel)**, **Neon**,
**Sonnenuntergang** und **Minze (hell)**. Ein Design ist nichts weiter als ein Satz
CSS-Tokens in `style.css` unter `[data-theme="..."]` – Layout und Regeln bleiben gleich.

Drei Farbgruppen kann CSS nicht erreichen, weil sie in `config.js` stehen und ins
gezeichnete SVG wandern: Scheibe, Spielerfarben und Pfeil-Markierung. Die liegen
darum in `core/theme.js` und werden beim Umschalten uebernommen – eigene Farben aus
dem Einstellungsfenster werden dabei ueberschrieben.

Ein neues Design: Eintrag in `THEMES` (core/theme.js) plus ein `[data-theme]`-Block
in `style.css`. Mehr ist nicht noetig, das Auswahlfeld baut sich aus der Liste.

Die Bewegung (Hereinfahren der Ansichten, huepfende Wurf-Felder, Zahlen, die beim
Aendern aufpoppen, wandernder Farbverlauf, Leuchten des aktiven Spielers, das
Auf- und Zuklappen des Chats) laesst sich
mit **Bewegung und Animationen** abschalten; ein System mit `prefers-reduced-motion`
bekommt sie ohnehin nicht zu sehen.

## Einstellungen
Das Zahnrad in der Navileiste oeffnet ein Fenster mit den Stellschrauben aus `config.js`:
Design und Bewegung, Dauer der Einblendungen, Zoom auf den Treffer, Pfeile je Aufnahme, Reichweite von
"zurueck", Fangradius, Lautstaerke und die einzelnen Toene, Spielerfarben,
Scheibenfarben und die Standardwerte der Spielmodi.

Jedes Tonsignal laesst sich aufklappen und Note fuer Note aendern – Hz, Startzeit,
Dauer, Wellenform, Lautstaerke, Glide-Ziel und Vibrato, also genau die Werte aus
`SOUND.cues`. Noten kommen mit **+** dazu und mit **−** weg, **▶** spielt vor, **↺**
setzt nur dieses eine Signal zurueck. Jede Aenderung wird sofort vorgespielt (der
Notenknopf in der Leiste muss dafuer an sein).

Gespeichert wird nur, was vom Standard abweicht – als `{"UI.flashMs": 6000, ...}` im
localStorage des Browsers. `config.js` schreibt das beim Laden zurueck in seine Objekte,
noch bevor ein anderes Modul liest; **Alles auf Standard** leert den Speicher wieder.
Wann etwas greift, steht an der Zeile:

| Abzeichen | Wirkung |
| --- | --- |
| (keins) | sofort, die Anzeige wird neu gezeichnet |
| Scheibe neu | die Scheibe wird neu gezeichnet – der Spielstand bleibt |
| ab naechstem Spiel | der laufende Stand bleibt unveraendert |

Eine neue Stellschraube braucht zwei Zeilen: den Wert in `config.js` und einen Eintrag
in `GROUPS` in `core/settings.js`. Wichtig dabei: ein Modul darf den Wert nicht beim
Laden in eine eigene Konstante kopieren, sonst bleibt die Aenderung wirkungslos
(siehe `rgbOf()` in `games/erobern.js`).

## Zurueck in die laufende Partie
**Uebersicht** in der Leiste liegt neben den anderen Knoepfen und ist schnell
verklickt. Wer einmal draussen war, kam frueher nicht mehr hinein: ein Klick auf
die Kachel beginnt ein neues Spiel, der Stand waere weg. Darum steht in der
Uebersicht mittig und gross **"Zurueck zu &lt;Spiel&gt;"**, solange eine Partie
laeuft – das heisst: das Spiel hat einen Stand und ist noch nicht entschieden.
Nach dem Spielende verschwindet der Knopf, da gibt es nichts fortzusetzen.

Der Abstecher kostet nichts: Punkte, Runde, Werfer und sogar die Pfeile, die
gerade auf dem Brett liegen, stehen danach wieder da. Sie lagen die ganze Zeit
in `this.g` bzw. `this.pending` des Moduls – die Ansicht war nur ausgeblendet.

## Die zwei Knoepfe: weiter und zurueck
**weiter** schliesst die Aufnahme ab und beim Ausbullen den einen Wurf (ein Takeout
am Board tut dasselbe von allein).

**zurueck** geht immer genau einen Schritt zurueck: liegen Pfeile der laufenden
Aufnahme auf dem Brett, faellt der letzte davon weg; ist keiner mehr da, holt der
Knopf die vorige Aufnahme zurueck. Punkte, Runden, ausgeloste Ziele und Felder stehen
dann wieder wie vorher, die Pfeile liegen zur Korrektur auf dem Brett (Klicken/Ziehen)
und lassen sich mit weiteren Klicks genauso einzeln abraeumen. Mehrfach hintereinander
geht bis zurueck ins Ausbullen; wie weit, steht in `config.js` unter `UI.undoSteps`.

**Online endet "zurueck" an der laufenden Aufnahme** – siehe "Wer darf was" unten.

## Stand und offene Punkte
Zuletzt geaendert (September 2026):

* **Lobby neu gebaut**: der Knopf heisst jetzt **Lobby**, das Fenster fragt zuerst
  "zu zweit hier oder online" und zeigt erst danach, was der Weg braucht. Jeder
  Knopf tut genau eine Sache, Namen werden im Tippen gespeichert. Dazu ein
  **Einladungslink**, und der Gastgeber sieht sofort, wenn sein Mitspieler da ist
  (der Server meldet die Anwesenheit von sich aus).
* **Neuladen wirft niemanden mehr aus der Lobby** – und reisst auch dem
  Mitspieler nicht mehr den Spielstand weg. Die zwei Ursachen stehen oben unter
  "Online spielen".
* **Chat** in der Online-Lobby, Sprechblase unten rechts; eingehende
  Nachrichten poppen bei geschlossenem Fenster kurz auf.
* **"Zurueck zu &lt;Spiel&gt;"** in der Uebersicht, solange eine Partie laeuft.
* **Spielerwechsel wird auf beiden Seiten eingeblendet** – vorher sah nur der,
  der gerade geworfen hatte, dass der andere dran ist.
* **Ohne Board spielbar**: "weiter" schliesst jetzt auch den Bull-Wurf ab (vorher
  steckte jedes Spiel dort fest), Tippen und Ziehen sind getrennt, knapp daneben
  ist ein Fehlwurf, und von Hand gesetzte Pfeile geben dieselbe Rueckmeldung wie
  erkannte.

* **Golf-Scorecard** liegt untereinander, zwei Neuner-Bloecke nebeneinander
  (`sideHtml()` in `games/golf.js`, Stil `.scorecard.golfcard`).
* **Knopfzeile** nur noch **weiter** und **zurueck**; "zurueck" nimmt genau einen
  Schritt zurueck (`stepBack()` in `core/game.js`).
* **Einstellungsfenster** (Zahnrad) mit Designs, Zeiten, Spielablauf, Toenen,
  Farben und den Standardwerten der Spielmodi.
* **Vier Designs** mit Bewegung, abschaltbar.

Was bewusst offen geblieben ist – als Merkzettel fuer spaeter:

* **Scheibengeometrie** (`BOARD.r`, `mm`, `viewBox`) steht absichtlich *nicht* im
  Einstellungsfenster: daran haengt die Trefferauswertung, das ist Kalibrierung.
* **Kontrast im hellen Design**: die Scorecard ist in "Minze" zarter als im dunklen
  Design. Falls es stoert, `--mut` in `[data-theme="minze"]` abdunkeln.
* **Toene** sind nur geprueft, nicht gehoert – die Notenwerte wurden am Board noch
  nicht abgenommen.
* **Geloeschter Pfeil und das Board**: `boardCount` bleibt beim Loeschen absichtlich
  stehen, sonst meldet das Board denselben Pfeil sofort wieder. Folge: erst ein
  *neuer* Pfeil ueber dem alten Stand zaehlt wieder mit; beim Takeout setzt sich das
  von selbst zurueck (`stepBack()` in `core/game.js`).
* **Spielstand ueberlebt kein Neuladen** – nur Einstellungen liegen im localStorage.

## Ohne Board testen
In der Browser-Konsole:
```js
darts.show("golf");
darts.feed({ throws: [{ segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
                        coords: { x: 0.1, y: 0.5 } }] });
darts.feed({ throws: [] });          // Takeout = Aufnahme beenden
```
