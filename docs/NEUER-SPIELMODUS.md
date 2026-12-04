# Neuen Spielmodus erfinden – Kontext fuer eine KI

Diese Datei ist dafuer gedacht, komplett an eine KI uebergeben
zu werden, damit sie sich **selbst ein neues, noch nicht vorhandenes Spielprinzip**
fuer diese Darts-Plattform ausdenkt und fertig baut – nicht, um eine bereits fertig
ausformulierte Spielidee 1:1 umzusetzen. Der Abschnitt "Inspiration" unten ist
optional und locker gemeint: ein paar Stichworte, keine Spezifikation.

Wer stattdessen eine genau festgelegte, eigene Spielidee umsetzen lassen will,
nutzt besser den Knopf **Prompt** in der Navileiste der App (kopiert eine
ausfuellbare Kurzvorlage aus `core/prompt.js`). Diese Datei hier ist fuer den
umgekehrten Fall: der Freiraum liegt bei der KI, dieses Dokument liefert nur das
Handwerkszeug und die Regeln der Plattform, damit dabei etwas Spielbares entsteht,
das wirklich zum Rest passt.

---

## Inspiration (optional, locker – keine Spezifikation)

Hier koennen ein paar Stichworte stehen, auf die die KI aufbauen kann – Themen,
Mechaniken oder Stimmungen, die gefallen wuerden. Muss nicht ausgefuellt sein;
leer bedeutet freie Hand.

- <z. B. "etwas mit Zeitdruck", "kooperativ statt Duell", "sowas wie Poker/Roulette
  mit Darts", "ein Baustein-/Aufbau-Mechanismus", "kurz und albern statt taktisch
  tief" – oder einfach leer lassen>

Vorhandene Modi zur Einordnung, was es schon gibt (nicht nochmal erfinden):
`x01` (Klassiker, runterzaehlen), `sperre`
(501, aber jede Runde ist eine Zahl gesperrt), `golf` (18 Loecher, wenig ist gut), `fight`
(zwei Felder pro Spieler, Duell auf Leben), `farbe`/`erobern` (Flaeche auf der
Scheibe einfaerben/erobern), `boccia` (moeglichst nah an ein Ziel), `tower`
(Koop-Tower-Defense, Bull ist die Burg, siehe Muster B unten), `ansage`
(der erste Pfeil sagt ein Feld an, die restlichen muessen es bestaetigen,
getroffene Felder verbrennen), `finish` (Checkout-Training zu zweit: beide
bekommen dieselbe Restzahl und eine Aufnahme, um sie auszumachen).

---

## Projekt (Stand kennen, nicht neu erfinden)

Ordner: dieses Repository. Start: `python3 server.py` (Port 8080,
nur Python-Standardbibliothek). `server.py` haelt per `board.py` die WebSocket-Verbindung
zum Autodarts-Board und streamt den Zustand per SSE an `/api/stream`. Der Browser
spricht nie direkt mit dem Board.

Frontend sind ES-Module ohne Build-Schritt:

```
config.js        ALLE Einstellungen: Radien, Farben, Spielerfarben, Toene,
                  Standardwerte je Spielmodus (GAME.<id>)
index.html       nur Geruest: Navileiste, Menue, Modale
main.js          baut Menue + Spielansichten, verdrahtet Navigation und Strom
core/
  board.js       Scheibe zeichnen, Geometrie, Segmente, Marker, Zoom, Trefferton
  sound.js       Signale aus config.js abspielen (play("hit") usw.)
  link.js        SSE-Strom und /api-Befehle
  game.js        Basis aller Spielmodi (defineGame, GameBase) – s.u.
  layout.js      erzeugt Menue-Kachel und Spielansicht aus der Beschreibung
  icons.js       Zeichen der Menue-Kacheln (Inline-SVG); icon: "<name>" waehlt eines aus
  area.js        Bausatz fuer Flaechen-Spiele (Farbschlacht, Eroberung)
  players.js     Spielernamen (Fenster beim Start, Knopf "Spieler" in der Leiste)
  settings.js    Einstellungsfenster (Zahnrad), GROUPS = Liste der Stellschrauben
  theme.js       Designs: Liste, Scheiben-, Spieler- und Markerfarben
games/
  index.js       Liste aller Modi (= Reihenfolge im Menue) – hier eintragen!
                 Dort stehen auch die Menue-Gruppen (MENU_GROUPS)
  x01.js, sperre.js, boccia.js, farbe.js, erobern.js, fight.js, golf.js,
  tower.js, ansage.js, finish.js
```

**Ein neuer Modus ist genau eine Datei in `games/` plus ein Eintrag in
`games/index.js`.** Kein HTML, kein CSS, keine Aenderung an `main.js` oder
`layout.js`: Menue-Kachel, Spielansicht, Setup-Panel, Spielerkarten, Wurf-Felder
und Regeltext entstehen automatisch aus der Beschreibung im Modul.

---

## Aufbau einer Modul-Datei

```js
import { defineGame, OTHER } from "../core/game.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "meinspiel",                 // Praefix aller Element-Ids, muss einmalig sein
  title: "Mein Spiel",
  icon: "dart",                    // Zeichen der Kachel – Namen stehen in core/icons.js
  group: "mini",                   // Menue-Gruppe, siehe MENU_GROUPS in games/index.js
  blurb: "Kurztext auf der Menue-Kachel.",
  rules: ["Zeile 1", "Zeile 2"],    // fuer den "i"/Regeln-Knopf

  setup: [                          // Panel vor dem Ausbullen (optional)
    { key: "rounds", type: "select", label: "Runden", options: [3, 5], def: GAME.meinspiel.rounds },
  ],
  stats: [                          // Werte auf den Spielerkarten (optional)
    { key: "score", kind: "big" }, { key: "info", kind: "small" },
  ],
  side: { title: "Aufnahmen", kind: "list" },   // Log/Tabelle daneben (optional)

  newState(cfg) { return { score: [0, 0] }; },  // cfg = GAME[id] aus config.js
  onStart(p) { /* Ausbullen entschieden, p beginnt (optional) */ },

  onTurnEnd(darts) { /* volle Kontrolle ueber eine fertige Aufnahme */ },
  // ODER: onTurn(darts) + onRound(turns, msg)  fuer "beide werfen, dann Auswertung"

  onDart(t) { /* direkt nach einem erkannten Pfeil, z. B. fuer einen Zwischenton */ },
  phaseText() {}, turnText() {}, stat(p) {}, box(t, i) {}, paint(layer) {}, sideHtml() {},
});
```

Und in `games/index.js`:
```js
import meinspiel from "./meinspiel.js";
export const games = [x01, farbe, golf, fight, erobern, boccia, tower, meinspiel];
```

### Vollstaendiger Vertrag von `defineGame` (aus `core/game.js`)

Pflicht:
- `id` – Praefix aller Element-Ids (`"golf"` -> `golfBoard` usw.)
- `title`, `blurb`, `rules[]` – Ueberschrift, Menue-Kachel, Regeltext
- `phaseText()`, `turnText()` – die zwei Zeilen unter der Scheibe
- `onTurnEnd(darts)` **oder** `onTurn(darts)` + `onRound(turns, msg)`

Optional:
- `icon` – Name eines Zeichens aus `core/icons.js` fuer die Menue-Kachel (z. B.
  `"castle"`). Fehlt er oder ist er unbekannt, steht der Pfeil auf der Kachel;
  ein neues Zeichen wird in `core/icons.js` angelegt (24x24, nur Striche).
- `group` – unter welcher Ueberschrift die Kachel im Menue steht: `"klassisch"`
  (Zaehlen, Doppel, Finishes) oder `"mini"` (Ausgedachtes). Ohne Angabe: `"mini"`.
  Die Liste der Gruppen steht in `games/index.js` (MENU_GROUPS).
- `setup[]` – `{key, type: "check"|"select"|"number", label, def, options?, suffix?, min?, max?}`.
  `key` landet automatisch in `this.g` (`this.g[key]`).
- `stats[]` – `{key, kind: "big"|"small"|"nums", init?, color?}` fuer die Spielerkarten;
  `color: true` erlaubt Einfaerben ueber `"<key>Color"` in `stat(p)` (siehe `fight.js`).
- `stat(p)` – liefert die aktuellen Werte als `{key: wert}`
- `side` + `sideHtml()` – Log (`kind:"list"`, nutzt `this.li(p, html)`) oder Tabelle
  (`kind:"table"`) neben der Scheibe
- `buttons[]` – zusaetzliche Knoepfe `{key, label, hidden?, on()}`
- `newState(cfg)` – eigene Startwerte, `cfg` sind die *Standardwerte* aus `config.js`,
  NICHT die vom Spieler im Setup-Panel gewaehlten (die stehen erst danach in `this.g`)
- `init()` – einmalig beim ersten Betreten (z. B. eigenes Canvas, siehe `farbe.js`)
- `afterRender()`, `afterSetup()`
- `onStart(p)` – Ausbullen entschieden, `p` beginnt
- `startNote()` – Zusatztext in der Meldung nach dem Ausbullen
- `onDart(t)` – direkt nach einem erkannten Pfeil (siehe Warnung unten!)
- `turnDarts()` – Pfeile je Aufnahme, falls nicht immer drei
- `box(t, i)` – ein Wurf-Feld: `{main, sub, cls}` (`cls: "dead"` = zaehlt nicht)
- `paint(layer)` – eigene SVG-Zeichnung UNTER die Pfeil-Marker (siehe unten)
- `markerFill()` – Farbe der Marker der laufenden Aufnahme

Was die Basis (`GameBase`) schon kann, ohne dass ein Modus etwas dafuer tun muss:
Setup-Panel einlesen, Ausbullen, Pfeile aus dem Board-Strom uebernehmen, Takeout
erkennt das Aufnahmeende, manuelles Setzen/Verschieben eines Pfeils per Klick/Ziehen,
Zoom auf den Treffer, Toene, Einblendungen (`this.flash`, `this.next`, `this.finish`),
Spielernamen (`this.name(p)`, `this.col(p)`), Sieger-Ermittlung (`this.leader`,
`this.winnerText`, `this.versus`), `this.hits(darts)`, und der Knopf **zurueck**
(`this.stepBack()`/`this.undo()` – sichert vor jeder Wertung eine tiefe Kopie von
`this.g` und legt die Pfeile zur Korrektur zurueck).

> **Der ganze Spielstand muss in `this.g` liegen**, sonst kommt er beim
> "zurueck"-Knopf nicht mit zurueck. Ausnahme: Arbeitsmittel ohne Spielstand,
> z. B. ein Canvas (siehe `init()` in `farbe.js`).

---

## Helfer, die man nicht neu bauen muss

Aus `core/board.js`: `scoreOf(t)`, `nameOf(t)`, `segOf(t)`, `coordsOf(t)`, `distTo`,
`radius`, `onBoard`, `mm`, `segmentAt(x,y)`, `wedge()`, `numberWedge(num, r0, r1, fill, opacity)`
(ein ganzes Zahlenfeld einfaerben, siehe `fight.js`), `bedWedge(num, mult, fill, attrs)`
(genau ein Feld: Zahl UND Ring, inklusive Bull/Bullseye, siehe `ansage.js`/`finish.js`), `hitMarker()`, `pt(r, deg)`
(Punkt auf der Scheibe, `deg 0` = oben, im Uhrzeigersinn), `ORDER` (die 20 Zahlen in
Uhrzeigersinn-Reihenfolge ab oben), `R` (die Radien: `R.bull, R.obull, R.tIn, R.tOut,
R.dIn, R.dOut`).

Aus `core/sound.js`: `play("hit"|"turn"|"win"|"hurt"|"heal"|"miss")`.

Aus `core/dom.js`: `svg(tag, attrs, html?)` baut ein SVG-Element (fuer `paint()`),
`esc(s)` fuer HTML-Text, `$(id)`.

Aus `core/players.js`: `playerName(p)` (nutzt `this.name(p)` stattdessen).

Ein Wurf sieht so aus (kommt vom Board, `segmentAt()` liefert dasselbe fuer
manuell gesetzte Pfeile):
```js
{ segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
  coords:  { x: 0.12, y: 0.48 } }
```
`coords` sind normiert: `0,0` = Bull, `1.0` = Aussenkante Double, `y` zeigt nach
oben. `bed` ist `"Triple" | "Double" | "SingleInner" | "SingleOuter" | "Bull" |
"Outside"`. Ein Fehlwurf (Board komplett verfehlt) hat `number: 0, multiplier: 0`.
Bull ist `number: 25`, `multiplier` 1 (aussen) oder 2 (Bullseye) – nicht 0 wie ein
Fehlwurf!

Neue Zahlen, Farben oder Standardwerte gehoeren nach `config.js` (Abschnitt `GAME`),
nicht in den Spielcode. Wer sie im Einstellungsfenster sehen will, traegt sie
zusaetzlich in `GROUPS` in `core/settings.js` ein – und muss sie im Spiel bei jedem
Zugriff frisch aus `config.js`/`this.g` lesen, nie einmal beim Laden in eine
Modulkonstante kopieren (sonst wirkt eine Aenderung im Einstellungsfenster nie).

---

## Zwei Muster fuer die Spiellogik – wichtig, bevor man anfaengt

### Muster A: einfache Score-Spiele (die meisten Modi)

Wenn die Wirkung eines Pfeils nur vom **aktuellen Spielstand** abhaengt (Restpunkte,
eigene Felder, Leben – siehe `x01.js`, `fight.js`, `golf.js`), reicht das Standard-
Vorgehen: `this.g` waehrend der Aufnahme unveraendert lassen, in `box(t)`/`stat(p)`
eine reine Vorschau-Funktion aus `this.pending` + `this.g` berechnen (siehe
`preview()` in `fight.js`), und **erst** in `onTurnEnd`/`onRound` wirklich in
`this.g` schreiben. Das ist die Vorschau-und-erst-am-Ende-Festschreiben-Regel, die
die Basis voraussetzt: Korrekturen (Ziehen/erneut Setzen eines Pfeils) aendern nur
`this.pending`, und weil `box()`/`stat()` bei jeder Anzeige neu aus `this.pending`
rechnen, wirken sich Korrekturen automatisch richtig aus – man muss nichts dafuer
tun, so lange die Vorschau-Funktion **rein** ist (kein Zufall, keine Seiteneffekte).

### Muster B: Modi mit Zustand, der sich Pfeil-fuer-Pfeil aufbaut (wie Turmverteidigung)

Manche Ideen brauchen mehr: mehrere Ziele/Gegner/Felder, deren Zustand sich mit
**jedem einzelnen** Pfeil einer Aufnahme veraendert (nicht nur am Ende), und dabei
vielleicht sogar Zufall (z. B. wo ein neues Ziel erscheint). Fuer sowas **niemals**
`onDart(t)` benutzen, um dauerhaft in `this.g` zu schreiben – `onDart` feuert nur
fuer vom Board erkannte Pfeile, NICHT fuer manuell gesetzte oder per Ziehen
korrigierte (das war ein echter Bug in `tower.js`: Korrigieren wirkte sich nie aus).

Stattdessen das Muster aus `games/tower.js`:

1. `this.g` haelt nur den **zuletzt festgeschriebenen** Stand (Beginn der Aufnahme).
2. Eine Funktion `simulate(darts)` klont die relevanten Felder aus `this.g`,
   wendet `darts` (also `this.pending`) der Reihe nach an (eigene Hilfsfunktion,
   z. B. `applyOne(st, t, thrower)`, die `st` veraendert) und gibt das Ergebnis
   zurueck, OHNE `this.g` anzufassen.
3. Eine Funktion `live()` ruft `simulate(this.pending)` auf, wenn eine Aufnahme
   laeuft, sonst gibt sie einfach `this.g` zurueck. `paint()`, `stat(p)`,
   `phaseText()`, `turnText()`, `box(t)` lesen **immer** ueber `live()`, nie direkt
   `this.g`, waehrend eine Aufnahme laeuft.
4. `onTurnEnd(darts)` ruft `simulate(darts)` genau einmal auf und uebernimmt das
   Ergebnis endgueltig in `this.g` (`Object.assign(g, {...})`).
5. **Falls Zufall im Spiel ist** (z. B. eine neue Spur/Ziel wird zufaellig
   ausgewuerfelt): `live()` muss das Ergebnis von `simulate()` fuer die Dauer einer
   unveraenderten Pfeil-Liste cachen (Schluessel z. B. aus einer bei jedem
   `onTurnEnd` hochgezaehlten Nummer + den Segment-Namen der `pending`-Liste).
   Sonst wuerfelt jeder Lesezugriff (paint, stat, turnText passieren mehrfach pro
   Anzeige!) den Zufall neu aus, und die Anzeige widerspricht sich selbst
   innerhalb derselben Aufnahme.

Kurz: **Muster A reicht fast immer.** Nur zu Muster B greifen, wenn die Idee
wirklich "mehrere Ziele mit eigenem Fortschritt, der sich jeden Pfeil aendert"
braucht. Im Zweifel `games/tower.js` als Vorlage nehmen und Kommentare lesen.

---

## Eigene Zeichnung auf der Scheibe (`paint(layer)`)

Die Scheibe ist ein SVG, `layer` ist eine `<g>`-Ebene darueber, die vor jedem
Aufruf geleert wird. `paint()` laeuft nur ausserhalb von Ausbullen/Setup. Beispiele:
`numberWedge()` zum Einfaerben ganzer Felder (`fight.js`), oder eigene Marker mit
`svg("circle", {...})`/`svg("text", {...})` an einer per `pt(radius, winkel)`
berechneten Position (`tower.js` – Gegner auf ihrer Zahl, Radius = Fortschritt
Richtung Bull). Kurze, sich selbst abspielende Effekte (z. B. ein Gegner stirbt)
lassen sich ganz ohne JS-Timer ueber SVG-eigene `<animate>`-Elemente bauen (siehe
`drawDeath()` in `tower.js`).

---

## Ohne Board testen

In der Browser-Konsole (auch fuer eine KI beim Selbst-Testen gedacht):
```js
darts.show("meinspiel");             // direkt in die Spielansicht springen
darts.feed({ throws: [{ segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
                        coords: { x: 0.1, y: 0.5 } }] });
darts.feed({ throws: [] });          // Takeout = Aufnahme/Ausbullen-Schritt beenden
darts.games.meinspiel.g              // aktueller Spielstand zum Nachschauen
```
Fuer eine ganze Aufnahme: mehrere `darts.feed({throws:[...]})` mit wachsender
`throws`-Liste (1, dann 2, dann 3 Eintraege), danach `darts.feed({throws:[]})`
fuer den Takeout. Zum Ausbullen: je ein Wurf pro Spieler, dazwischen/danach Takeout.

---

## Zum Schluss

Denk dir ein eigenes, in sich stimmiges Spielprinzip fuer diese Plattform aus, das
es so noch nicht gibt (siehe Liste der vorhandenen Modi oben) – die Inspiration
oben ist hoechstens ein loser Ausgangspunkt, kein Pflichtenheft. Es darf ruhig
ungewoehnlich sein; wichtiger als Originalitaet ist, dass es sich mit echten
Dartwuerfen gut spielt (nicht zu tot, nicht zu chaotisch) und zur Zwei-Spieler-am-
selben-Brett-Realitaet passt (siehe Muster A/B oben, je nachdem wie die Idee
tickt).

Dann den Modus fertig umsetzen (eine Datei in `games/` + Eintrag in
`games/index.js`, bei Bedarf Standardwerte in `config.js` und einen Eintrag in
`GROUPS` in `core/settings.js`), im Browser gegen simulierte Wuerfe testen
(inklusive: was passiert bei einem manuell korrigierten/gezogenen Pfeil?, was bei
Bull/Bullseye?, was bei einem kompletten Fehlwurf?) und am Ende kurz erklaeren:
die Spielidee selbst, warum sie sich gut mit echten Darts spielen laesst, und
welche Regelentscheidungen unterwegs getroffen wurden.
