/* Vorlage, die ein neuer Spielmodus ausfuellt. Der Knopf "Prompt" kopiert sie. */
export const PROMPT_TEMPLATE = `Ich möchte meiner Darts-Plattform einen neuen Spielmodus hinzufügen.

## Der Spielmodus
Name: <NAME>
Idee in einem Satz: <WORUM GEHT ES>
Spieler: 2 (Spieler A und B)

Ablauf:
- <wie läuft eine Runde / Aufnahme ab>
- <wie viele Pfeile, wie viele Runden, wann ist Spielerwechsel>

Wertung:
- <wie werden Treffer gewertet, was zählt, was nicht>
- <Sonderfälle: Bull, Wurf daneben, Bust, Boni>

Sieg: <wer gewinnt>

Einstellbar vor dem Spiel: <z. B. Runden, Leben, Ziel – oder "nichts">

## Projekt (Stand kennen, nicht neu erfinden)
Ordner: dieses Repository.
Server: server.py (nur Python-Standardbibliothek, System-Python 3.9), hält per board.py
die WebSocket-Verbindung zum Autodarts-Board und streamt den Zustand per SSE an /api/stream.
Start: python3 server.py (Port 8080).

Frontend sind ES-Module:
  config.js        alle Einstellungen (Radien, Farben, Töne, Standardwerte je Modus)
  core/settings.js Einstellungsfenster – zeigt Werte aus config.js zum Verstellen
  core/theme.js    Designs (CSS-Tokens in style.css + Scheiben-/Spielerfarben)
  core/            board.js (Scheibe, Geometrie, Zoom), sound.js, link.js (SSE),
                   game.js (Basis aller Modi), layout.js (HTML-Erzeugung),
                   area.js (Bausatz für Flächen-Spiele), players.js, icons.js
  games/           ein Modul je Spielmodus + index.js als Liste

EIN NEUER MODUS IST GENAU EINE DATEI in games/ plus ein Eintrag in games/index.js.
Kein HTML, kein CSS, keine Änderung an app/main.js – Menü-Kachel, Spielansicht,
Setup-Panel, Spielerkarten, Wurf-Felder und Regeln entstehen aus der Beschreibung.

Aufbau der Datei (siehe games/golf.js oder games/fight.js als Vorlage):

  import { defineGame, OTHER } from "../core/game.js";
  export default defineGame({
    id, title, blurb, rules: [...],
    setup: [{key, type:"select"|"check"|"number", label, options, def}],
    stats: [{key, kind:"big"|"small"|"nums"}],     // Werte auf den Spielerkarten
    side: {title, kind:"list"|"table"},            // Log/Tabelle daneben (optional)
    newState(cfg)          eigene Startwerte; cfg kommt aus config.js GAME[id]
    onStart(p)             Ausbullen entschieden (optional)
    onTurnEnd(darts)       volle Kontrolle über die Aufnahme
      ODER onTurn(darts) + onRound(turns, msg)   für "beide werfen, dann Auswertung"
    onDart(t)              direkt nach einem erkannten Pfeil (optional)
    phaseText(), turnText(), stat(p), box(t, i), paint(layer), sideHtml()
  });

Stellschrauben gehören nach config.js; wer sie im Einstellungsfenster sehen will,
trägt sie zusätzlich in GROUPS in core/settings.js ein (und liest sie im Spiel bei
jedem Zugriff frisch, nicht einmal beim Laden in eine Konstante).

Die Basis erledigt schon: Setup-Panel einlesen, Ausbullen, Pfeile aus dem Strom,
Takeout erkennt das Aufnahmeende, manuelles Setzen/Verschieben per Klick, Zoom auf
den Treffer, Töne, Einblendungen (this.flash / this.next / this.finish), Spielernamen,
Sieger-Ermittlung (this.leader / this.winnerText / this.versus) und den Knopf
"zurück" (sichert vor jeder Wertung den ganzen Stand und legt die Pfeile
zur Korrektur zurück – funktioniert ohne Zutun, solange der Spielstand nur in
this.g steht und nicht heimlich woanders).

Hilfsmittel: scoreOf, nameOf, segOf, coordsOf, distTo, radius, onBoard, mm,
segmentAt, wedge, numberWedge, hitMarker, link aus core/board.js;
play("hit"|"turn"|"win"|"hurt"|"heal"|"miss") aus core/sound.js.
Neue Zahlen und Farben gehören nach config.js, nicht in den Spielcode.

Bitte das Spiel fertig umsetzen, im Browser gegen simulierte Würfe testen und
mir am Ende sagen, welche Regelentscheidungen du selbst getroffen hast.`;
