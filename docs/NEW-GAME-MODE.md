# Inventing a new game mode – context for an AI

This file is meant to be handed in full to an AI coding assistant so that it
**comes up with a new game concept of its own that doesn't exist yet** for this
darts platform and builds it completely – not to implement a game idea that has
already been fully worked out 1:1. The "Inspiration" section below is optional
and meant loosely: a few keywords, not a specification.

If you instead want a precisely defined game idea of your own implemented, you are
better off with **Settings → Your own game → Prompt template** (it copies a
short fill-in template from `core/prompt.js`). This file is for the
opposite case: the freedom lies with the AI, and this document only supplies the
tools and the platform's rules, so that the result is playable and really fits
in with the rest.

---

## Inspiration (optional, loose – not a specification)

A few keywords can go here for the AI to build on – themes, mechanics or moods
that would be welcome. Doesn't have to be filled in; empty means a free hand.

- <e.g. "something with time pressure", "co-operative instead of a duel", "something
  like poker/roulette with darts", "a building/construction mechanic", "short and
  silly rather than tactically deep" – or just leave empty>

Existing modes for reference, to show what already exists (don't invent them again):
`x01` (the classic, counting down), `lockout`
(501, but each round one number is locked), `golf` (18 holes, low is good), `fight`
(two segments per player, duel for lives), `paint`/`conquest` (colouring in/conquering
area on the board), `boccia` (as close as possible to a target), `tower`
(co-op tower defence, the bull is the castle, see pattern B below), `callshot`
(the first dart calls a segment, the remaining ones must confirm it,
hit segments burn out), `finish` (checkout training: everyone
gets the same remaining score and one visit to finish it), `highscore` (most points
win), `halveit` (nine fixed targets, missing one halves your score), `clock`
(1 to 20 in order), `shanghai` (round N aims at N), `campaign` (conquer neighbouring
numbers from your own), `vault` (bring a code to exactly zero with three darts),
`connect4` (each dart drops a disc, four in a row), `tictactoe` (hit a field's number
to place your mark), `billiards` (seven own balls in order, then the eight in the
bull), `snooker` (red, then a colour), `ladder` (snakes and ladders, the ring decides
how far you move), `quiz` (three darts fill the pot, a question decides who gets it),
`horserace` (your number drives your horse), `tugofwar` (every point pulls the rope
your way), `testmatch` (cricket: runs over 40, wickets in the bull), `blockparty`
(falling blocks: shape, rotation and column with three darts), `zombies` (hit their
target before they reach the base), `kaiju` (wreck the city as a giant monster),
`bubbles` (pop floating bubbles against the clock), `bomb` (three wires, three darts,
one clock).

---

## Project (know the current state, don't reinvent it)

Folder: this repository. Start: `python3 server.py` (port 8080,
Python standard library only). `server.py` serves the app and relays
the board state that an agent reports, streaming it via SSE on `/api/stream`. Depending on the
connection, the browser reads the board itself or through that stream; the server never talks to a board.

The frontend is ES modules without a build step:

```
config.js        ALL settings: radii, colours, player colours, sounds,
                  defaults per game mode (GAME.<id>)
index.html       skeleton only: nav bar, menu, modals
main.js          builds menu + game views, wires up navigation and stream
style.css        all looks, the themes as [data-theme] blocks
bridge.js        the bookmark that runs on the Board Manager's page
core/
  board.js       drawing the board, geometry, segments, markers, zoom, hit sound
  sound.js       plays cues from config.js (play("hit") etc.)
  dom.js         tiny DOM helpers: $(id), svg(), esc()
  link.js        board connection: by hand, direct, bookmark, agent
  game.js        base of all game modes (defineGame, GameBase) – see below
  layout.js      creates menu tile and game view from the description
  icons.js       menu tile icons (inline SVG); icon: "<name>" picks one
  area.js        kit for area games (Paint Battle, Conquest)
  players.js     the Lobby window: number of players, names, seats ("Lobby" in the bar)
  lobby.js       online lobby: game state, seats and chat between the browsers
  chat.js        chat window, only during an online lobby
  history.js     game history, encrypted in the browser, synced via /api/history
  statsview.js   the Statistics page
  qr.js          QR code as SVG (for the history code)
  prompt.js      prompt template for a new mode
  settings.js    Settings window (cog), GROUPS = list of knobs
  theme.js       themes: list, board, player and marker colours
games/
  index.js       list of all modes (= order in the menu) – register here!
                 The menu groups (MENU_GROUPS) are there too
  x01.js, lockout.js, golf.js, finish.js, highscore.js, halveit.js, clock.js,
  shanghai.js, paint.js, conquest.js, campaign.js, fight.js, boccia.js,
  callshot.js, vault.js, connect4.js, tictactoe.js, ladder.js, snooker.js,
  billiards.js, horserace.js, tugofwar.js, testmatch.js, quiz.js,
  quiz-questions.js (the questions for quiz.js, not a mode), blockparty.js,
  zombies.js, bubbles.js, bomb.js, kaiju.js, tower.js
```

**A new mode is exactly one file in `games/` plus one entry in
`games/index.js`.** No HTML, no CSS, no change to `main.js` or
`layout.js`: menu tile, game view, setup panel, player cards, throw boxes
and rules text are generated automatically from the description in the module.

---

## Structure of a module file

```js
import { defineGame, OTHER } from "../core/game.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "mygame",                    // prefix of all element ids, must be unique
  title: "My Game",
  icon: "dart",                    // tile icon – names are in core/icons.js
  group: "mini",                   // menu group, see MENU_GROUPS in games/index.js
  players: [1, 4],                 // how many can play (min, max)
  blurb: "Short text on the menu tile.",
  rules: ["Line 1", "Line 2"],      // for the "i"/Rules button

  setup: [                          // panel before the bull-off (optional)
    { key: "rounds", type: "select", label: "Rounds", options: [3, 5], def: GAME.mygame.rounds },
  ],
  stats: [                          // values on the player cards (optional)
    { key: "score", kind: "big" }, { key: "info", kind: "small" },
  ],
  side: { title: "Visits", kind: "list" },      // log/table alongside (optional)

  newState(cfg) { return { score: this.arr(0) }; },  // cfg = GAME[id] from config.js
  onStart(p) { /* bull-off decided, p starts (optional) */ },

  onTurnEnd(darts) { /* full control over a completed visit */ },
  // OR: onTurn(darts) + onRound(turns, msg)  for "both throw, then evaluate"

  onDart(t) { /* right after a detected dart, e.g. for an in-between sound */ },
  phaseText() {}, turnText() {}, stat(p) {}, box(t, i) {}, paint(layer) {}, sideHtml() {},
});
```

And in `games/index.js`:
```js
import mygame from "./mygame.js";
export const games = [
  x01, lockout, /* … */
  paint, conquest, /* … */ mygame,
  /* … */
];
```
(Put it in the block of its menu group; the order in the list is the order in the menu.)

### Full contract of `defineGame` (from `core/game.js`)

Required:
- `id` – prefix of all element ids (`"golf"` -> `golfBoard` etc.)
- `title`, `blurb`, `rules[]` – heading, menu tile, rules text
- `phaseText()`, `turnText()` – the two lines below the board
- `onTurnEnd(darts)` **or** `onTurn(darts)` + `onRound(turns, msg)`

Optional:
- `icon` – name of an icon from `core/icons.js` for the menu tile (e.g.
  `"castle"`). If missing or unknown, the tile shows the dart;
  a new icon is added in `core/icons.js` (24x24, strokes only).
- `group` – which heading the tile appears under in the menu: `"classic"`
  (scoring, doubles, finishes), `"mini"` (invented head-to-head games), `"table"`
  (well-known games played with darts) or `"arcade"` (against the clock, with
  action). Default: `"mini"`. The list of groups is in `games/index.js` (MENU_GROUPS).
- `players` – `[min, max]` number of players, default `[1, 4]`. If the chosen number
  doesn't fit, the tile is faded.
- `isOut(p)` – is `p` out? Such players are skipped when taking turns.
- `setup[]` – `{key, type: "check"|"select"|"number", label, def, options?, suffix?, min?, max?}`.
  `key` automatically ends up in `this.g` (`this.g[key]`).
- `stats[]` – `{key, kind: "big"|"small"|"nums", init?, color?}` for the player cards;
  `color: true` allows colouring via `"<key>Color"` in `stat(p)` (see `fight.js`).
- `stat(p)` – returns the current values as `{key: value}`
- `side` + `sideHtml()` – log (`kind:"list"`, uses `this.li(p, html)`) or table
  (`kind:"table"`) beside the board
- `buttons[]` – extra buttons `{key, label, hidden?, on()}`
- `newState(cfg)` – own starting values, `cfg` are the *defaults* from `config.js`,
  NOT the ones the player chose in the setup panel (those are only in `this.g` afterwards)
- `init()` – once, on first entering (e.g. own canvas, see `paint.js`)
- `afterRender()`, `afterSetup()`
- `onStart(p)` – bull-off decided, `p` starts
- `startNote()` – extra text in the message after the bull-off
- `onDart(t)` – right after a detected dart (see warning below!)
- `turnDarts()` – darts per visit, if not always three
- `box(t, i)` – a throw box: `{main, sub, cls}` (`cls: "dead"` = doesn't count)
- `paint(layer)` – own SVG drawing BENEATH the dart markers (see below)
- `markerFill()` – colour of the markers of the current visit

What the base (`GameBase`) already does without a mode having to do anything:
reading the setup panel, bull-off, taking darts from the board stream, takeout
detects the end of a visit, manually placing/moving a dart by click/drag,
zoom on the hit, sounds, overlays (`this.flash`, `this.next`, `this.finish`),
player names (`this.name(p)`, `this.col(p)`), the players (`this.seats()`, one entry
per player with `this.arr(v)`, whose turn is next with `this.after(p)`), determining
the winner (`this.leader`, `this.rank`, `this.winnerText`, `this.versus`, `this.stand`),
`this.hits(darts)`, the entry in the game history at the end, and the **Undo** button
(`this.stepBack()`/`this.undo()` – saves a deep copy of `this.g` before every
scoring step and puts the darts back for correction).

> **The entire game state must live in `this.g`**, otherwise it doesn't come back
> with the "Undo" button. Exception: working material without game state,
> e.g. a canvas (see `init()` in `paint.js`).

> **One to four players.** `this.g.n` is the number of players of this match.
> Taking turns always means `this.after(p)` (follows the bull-off order `g.order`
> and skips players who are out) – never compute `1 - p` or use `OTHER(p)`, that
> is only right for two.

---

## Helpers you don't need to rebuild

From `core/board.js`: `scoreOf(t)`, `nameOf(t)`, `segOf(t)`, `coordsOf(t)`, `distTo`,
`radius`, `onBoard`, `mm`, `segmentAt(x,y)`, `wedge()`, `numberWedge(num, r0, r1, fill, opacity)`
(colour a whole number segment, see `fight.js`), `bedWedge(num, mult, fill, attrs)`
(exactly one bed: number AND ring, including bull/bullseye, see `callshot.js`/`finish.js`), `hitMarker()`, `pt(r, deg)`
(point on the board, `deg 0` = top, clockwise), `ORDER` (the 20 numbers in
clockwise order from the top), `R` (the radii: `R.bull, R.obull, R.tIn, R.tOut,
R.dIn, R.dOut`).

From `core/sound.js`: `play("hit"|"turn"|"win"|"hurt"|"heal"|"miss")`.

From `core/dom.js`: `svg(tag, attrs, html?)` builds an SVG element (for `paint()`),
`esc(s)` for HTML text, `$(id)`.

From `core/players.js`: `playerName(p)` (use `this.name(p)` instead).

A throw looks like this (comes from the board; `segmentAt()` returns the same for
manually placed darts):
```js
{ segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
  coords:  { x: 0.12, y: 0.48 } }
```
`coords` are normalised: `0,0` = bull, `1.0` = outer edge of the double, `y` points
up. `bed` is `"Triple" | "Double" | "SingleInner" | "SingleOuter" | "Bull" |
"Outside"`. A miss (board missed completely) has `number: 0, multiplier: 0`.
Bull is `number: 25`, `multiplier` 1 (outer) or 2 (bullseye) – not 0 like a
miss!

New numbers, colours or defaults belong in `config.js` (section `GAME`),
not in the game code. If you want them to appear in the Settings window, also add
them to `GROUPS` in `core/settings.js` – and in the game read them fresh from
`config.js`/`this.g` on every access, never copy them once on load into a
module constant (otherwise a change in the Settings window never takes effect).

---

## Two patterns for the game logic – important before you start

### Pattern A: simple scoring games (most modes)

If the effect of a dart depends only on the **current game state** (remaining points,
own segments, lives – see `x01.js`, `fight.js`, `golf.js`), the standard
approach is enough: leave `this.g` unchanged during the visit, in `box(t)`/`stat(p)`
compute a pure preview function from `this.pending` + `this.g` (see
`preview()` in `fight.js`), and **only** in `onTurnEnd`/`onRound` actually write to
`this.g`. That is the preview-and-commit-only-at-the-end rule that
the base assumes: corrections (dragging/re-placing a dart) only change
`this.pending`, and because `box()`/`stat()` recompute from `this.pending` on every
render, corrections automatically take effect correctly – you don't have to do
anything for it, as long as the preview function is **pure** (no randomness, no side effects).

### Pattern B: modes whose state builds up dart by dart (like Tower Defence)

Some ideas need more: several targets/enemies/segments whose state changes with
**every single** dart of a visit (not only at the end), and possibly even
randomness (e.g. where a new target appears). For that, **never**
use `onDart(t)` to write permanently into `this.g` – `onDart` only fires
for darts detected by the board, NOT for manually placed ones or ones corrected by
dragging (that was a real bug in `tower.js`: corrections never took effect).

Instead, the pattern from `games/tower.js`:

1. `this.g` only holds the **last committed** state (start of the visit).
2. A function `simulate(darts)` clones the relevant fields from `this.g`,
   applies `darts` (i.e. `this.pending`) in order (own helper function,
   e.g. `applyOne(st, t, thrower)`, which changes `st`) and returns the result
   WITHOUT touching `this.g`.
3. A function `live()` calls `simulate(this.pending)` while a visit
   is in progress, otherwise it just returns `this.g`. `paint()`, `stat(p)`,
   `phaseText()`, `turnText()`, `box(t)` **always** read via `live()`, never `this.g`
   directly, while a visit is in progress.
4. `onTurnEnd(darts)` calls `simulate(darts)` exactly once and commits the
   result to `this.g` for good (`Object.assign(g, {...})`).
5. **If randomness is involved** (e.g. a new lane/target is chosen at
   random): `live()` must cache the result of `simulate()` for as long as the
   dart list is unchanged (key e.g. from a number incremented on every
   `onTurnEnd` + the segment names of the `pending` list).
   Otherwise every read (paint, stat, turnText happen several times per
   render!) re-rolls the randomness, and the display contradicts itself
   within the same visit.

In short: **pattern A is almost always enough.** Only reach for pattern B if the idea
really needs "several targets with their own progress that changes with every dart".
If in doubt, take `games/tower.js` as a template and read its comments.

---

## Own drawing on the board (`paint(layer)`)

The board is an SVG, `layer` is a `<g>` layer above it that is cleared before every
call. `paint()` only runs outside the bull-off/setup. Examples:
`numberWedge()` for colouring whole segments (`fight.js`), or own markers with
`svg("circle", {...})`/`svg("text", {...})` at a position computed with
`pt(radius, angle)` (`tower.js` – enemies on their number, radius = progress
towards the bull). Short self-playing effects (e.g. an enemy dies)
can be built entirely without JS timers using SVG's own `<animate>` elements (see
`drawDeath()` in `tower.js`).

---

## Testing without a board

In the browser console (also meant for an AI testing its own work):
```js
darts.show("mygame");                // jump straight into the game view
darts.feed({ throws: [{ segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
                        coords: { x: 0.1, y: 0.5 } }] });
darts.feed({ throws: [] });          // takeout = end the visit/bull-off step
darts.games.mygame.g                 // current game state for inspection
```
For a whole visit: several `darts.feed({throws:[...]})` with a growing
`throws` list (1, then 2, then 3 entries), then `darts.feed({throws:[]})`
for the takeout. For the bull-off: one throw per player, with a takeout in between/after.

---

## Finally

Come up with a game concept of your own for this platform that is coherent and
doesn't exist yet (see the list of existing modes above) – the inspiration
above is at most a loose starting point, not a requirements document. It may well
be unusual; more important than originality is that it plays well with real
darts throws (not too dead, not too chaotic) and fits the reality of one to four
players at the same board (see pattern A/B above, depending on how the idea
works).

Then implement the mode completely (one file in `games/` + entry in
`games/index.js`, if needed defaults in `config.js` and an entry in
`GROUPS` in `core/settings.js`), test it in the browser against simulated throws
(including: what happens with a manually corrected/dragged dart? with
bull/bullseye? with a complete miss?) and at the end explain briefly:
the game idea itself, why it plays well with real darts, and
which rule decisions were made along the way.
