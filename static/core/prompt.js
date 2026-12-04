/* Template that a new game mode fills in. The "Prompt" button copies it. */
export const PROMPT_TEMPLATE = `I want to add a new game mode to my darts platform.

## The game mode
Name: <NAME>
The idea in one sentence: <WHAT IT IS ABOUT>
Players: <from–to, at most 4 (Player A to D)>

How it plays:
- <how a round / visit works>
- <how many darts, how many rounds, when the players switch>

Scoring:
- <how hits are scored, what counts and what does not>
- <special cases: Bull, missing the board, Bust, bonuses>

Win: <who wins>

Settings before the game: <e.g. rounds, lives, target – or "none">

## Project (learn what is there, do not reinvent it)
Folder: this repository.
Server: server.py (Python standard library only, system Python 3.9), keeps the
WebSocket connection to the Autodarts board via board.py and streams the state via SSE to /api/stream.
Start: python3 server.py (port 8080).

The frontend is ES modules:
  config.js        all settings (radii, colours, sounds, defaults per mode)
  core/settings.js settings window – shows values from config.js for adjusting
  core/theme.js    themes (CSS tokens in style.css + board and player colours)
  core/            board.js (board, geometry, zoom), sound.js, link.js (SSE),
                   game.js (base of all modes), layout.js (HTML generation),
                   area.js (kit for area games), players.js, icons.js
  games/           one module per game mode + index.js as the list

A NEW MODE IS EXACTLY ONE FILE in games/ plus one entry in games/index.js.
No HTML, no CSS, no change to app/main.js – the menu tile, game view,
setup panel, player cards, dart boxes and rules are all built from the description.

Structure of the file (see games/golf.js or games/fight.js as a template):

  import { defineGame } from "../core/game.js";
  export default defineGame({
    id, title, blurb, rules: [...],
    players: [min, max],   // number of players, 1–4; shown on the menu tile
    setup: [{key, type:"select"|"check"|"number", label, options, def}],
    stats: [{key, kind:"big"|"small"|"nums"}],     // values on the player cards
    side: {title, kind:"list"|"table"},            // log/table beside the board (optional)
    newState(cfg)          your own starting values; cfg comes from config.js GAME[id]
    onStart(p)             bull-off decided (optional)
    onTurnEnd(darts)       full control over the visit
      OR onTurn(darts) + onRound(turns, msg)   for "everyone throws, then scoring"
    isOut(p)               is p out? (skipped in turn order, optional)
    onDart(t)              right after a detected dart (optional)
    phaseText(), turnText(), stat(p), box(t, i), paint(layer), sideHtml()
  });

Knobs belong in config.js; to show them in the settings window, also add them
to GROUPS in core/settings.js (and read them fresh in the game on every
access, not once on load into a constant).

The base already handles: reading the setup panel, the bull-off, darts from the stream,
detecting the end of a visit on takeout, placing/moving darts by hand with a click,
zooming on the hit, sounds, overlays (this.flash / this.next / this.finish), player names,
determining the winner (this.leader / this.rank / this.winnerText / this.versus / this.stand),
turn order (this.after(p) instead of "1 - p", this.startRound(p), this.arr(v) for values
per player, this.seats()) and the
"Undo" button (it saves the whole state before every scoring step and puts the darts
back for correction – works without extra effort as long as the game state lives
only in this.g and not secretly somewhere else).

Helpers: scoreOf, nameOf, segOf, coordsOf, distTo, radius, onBoard, mm,
segmentAt, wedge, numberWedge, hitMarker, link from core/board.js;
play("hit"|"turn"|"win"|"hurt"|"heal"|"miss") from core/sound.js.
New numbers and colours belong in config.js, not in the game code.

Please implement the game completely, test it in the browser against simulated throws,
and tell me at the end which rule decisions you made yourself.`;
