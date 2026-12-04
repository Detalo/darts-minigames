# Development

How Darts Minigames is built, how it is used and where to tinker.

A lean prototype, Python standard library only (runs with the Mac's system Python 3.9)
and ES modules in the browser – no build, no package manager.

## Starting
```
python3 server.py            # http://localhost:8080  (PORT=... to change)
```
On first opening, the page asks for the player names (changeable later via **Lobby**
in the bar). Everything about the board – connection mode, address, connect/disconnect,
status and the start/stop/reset commands – is behind the **Board** button on the left of the bar.

## Playing without a board
**An Autodarts board is not required.** At the very top of the **Board** window is
*By hand*; with it every mode is playable as normal, the darts come from clicking on
the board instead of from detection:

* **Tapping** places a dart. Tapping the same spot twice places two darts –
  so three times T20 works without aiming.
* **Dragging** moves a placed dart (the base tells tapping and dragging apart by the
  distance moved, `DRAG_MIN` in core/game.js).
* Tapping **just outside the board** is a miss and counts as a dart; far outside
  nothing happens, that is a slip of the finger.
* **Undo** takes the last placed dart off again.
* **Next** completes the visit – and the throw in the bull-off too. With a board the
  takeout does that; by hand there is none, and without this button every game
  would get stuck at the bull-off. That was exactly the case for a long time.

Sound, zoom on the hit and the in-between messages ("BUST", "Locked", …) work just
the same as with a board – a dart placed by hand goes through the same code paths
as a detected one.

The two can be mixed as well: one player online with a board, the other by hand.

## Connecting a board
The browser fetches the board state itself, either directly from the Board Manager or
via an agent on the player's home network. Which option suits when and what it needs
is in **[CONNECTING.md](CONNECTING.md)** – that is also the page you give to fellow players.

In short:
- **By hand** (transport `manual`, "By hand – no board" in the Board window): no
  connection at all, see above.
- **Direct** (`static/core/link.js`, transport `direct`, "Direct – board on the
  same Wi-Fi"): the browser polls
  `http://IP:3180/api/state` at the rate of `UI.pollMs`. If Darts Minigames runs over https,
  the browser blocks that as mixed content – then you need either Chrome with
  its permission prompt or an https certificate in front of the board.
- **Bookmark** (`static/bridge.js`, mode `webtool`, "Bookmark – no download";
  the same transport as the agent): the same deal as
  the agent, but without a file. The text is fetched in the Board window, the code and
  target address are filled in, and the whole thing sits as a `javascript:` URL
  on a link to drag into the bookmarks bar. It is clicked
  **on the Board Manager's page** – there it has the same origin as the
  board, so neither mixed content nor the permission prompt applies, and it works
  in Firefox and Safari too. For this, `/api/agent/state` is the only path with
  `Access-Control-Allow-Origin: *` (see `Handler.OPEN`).
- **Agent** (transport `agent`, "Agent – download"): runs at the player's place next to the board and
  reports the state outbound to the server. It comes in three flavours with the same
  behaviour (and for Windows additionally as a ready-made package with its own
  Python runtime, see `tools/build-windows-package.sh`) – so every system works without installing anything:
  `agent.py` (Python, keeps the WS connection to the board and learns about every throw
  immediately), `agent.ps1` (PowerShell, Windows without Python) and `agent.sh`
  (POSIX shell with curl, macOS and Linux without Python). The last two
  poll the board four times a second instead of listening: speaking WebSocket
  by hand is tricky to impossible there, and on a home network polling costs
  nothing.
  The browser reads it there via SSE under a code. No port, no
  certificate, any browser.
  Commands travel back as the response to the agent's report – that is why the
  agent reports every second while a browser is attached to the room. When none is
  (`watched` in the server response), it drops back to `--idle` seconds.

## Playing online

Up to four players, one or more boards, one match. The **Lobby** window
in the bar first asks the only thing that matters: together at one board
(then: how many, 1–4) or online? Whoever picks online has two ways ahead –
**Open lobby** or enter the host's code. Everyone stays connected to their own
Autodarts board; nothing changes about the connection (core/link.js).

**Seats instead of roles.** Online there are the seats A–D, and the host decides
in the Lobby window which browser has which (one choice per seat). A browser
can own several seats – then several people play at the same board there, and
that board throws for each of them. Whoever joins gets a free seat
automatically, as long as no match is running; mid-game that would change the
number of players. The assignment travels as its own message `seats` and is
kept by the server just like the game state (header of core/lobby.js). If the
number of players changes, the open game starts again.

**Browser gone.** With every presence report the server says which browser ids
are connected (`ids`). If the thrower's browser is gone, the host sees two
buttons above the header: **Skip** (the seats automatically get empty visits
that count as three missed darts until the browser is back) or **Hand over**
to another browser (which then throws on; the seats keep their names). Back
means: the same tab, reloaded – the id lives in sessionStorage. A tab that was
closed and opened again is a new participant; the host gives it its seat back
in the seat assignment.

**Who may move the match on.** Every browser keeps its own copy of the game state
and takes a new one only from the host, or from the browser that owns the seat
throwing in its *current* copy (`senderMayDrive()` in core/game.js, checked in
main.js). A tab that fell behind and thinks it is its turn can no longer
overwrite the match for everyone; the others log "ignored a game state" in the
console. States replayed after a reload are always taken. The host is whoever
sent the last seat assignment.

**Senders cannot be forged.** Each browser keeps a random secret key per tab
(sessionStorage) and sends it with every lobby message. The server derives the
sender's public ID from it (`id_of()` in server.py: the first 12 bytes of
SHA-256 mapped onto the code alphabet) and writes that into the message;
whatever the body claims is ignored, and a message without a key is refused.
The browser computes the same ID itself (`core/sha256.js`, plain JavaScript,
because `crypto.subtle` is missing over plain http). Seat assignments are only
accepted from the lobby's owner – whoever sent the first one – while that owner
has a stream open; once the owner is gone, the next one to send seats takes
over, so a host who closed the tab can come back. Names follow the verified
sender too: a "who" message renames only its own sender, and a chat line only
names a seat its sender owns.

Each game says on its tile how many players it takes (`players: [min, max]` in
the description). If the chosen number doesn't fit, the tile is faded. The
order at the board is set by the bull-off (`g.order`); "taking turns" always
means `after(p)` in core/game.js.

The most convenient is the **invite link**: the host copies it from the
Lobby window, the other player opens it and is in without typing anything
(`?lobby=CODE`, evaluated in main.js). The parameter is removed from the
address straight away, otherwise you would land back in this lobby after every reload.

The name fields always belong to the people at **this** browser: at one board
to everyone, online to your own seats. What the others are called comes from
their browser itself (message `who`) – with the score, and even before that with
the first chat line.

**Reloading mid-game** costs nothing. That it once did was down to two
things, both fixed: `restore()` deleted the stored entry via
`leave()` and never wrote it back (the lobby survived exactly one F5), and
when rebuilding the view `enter()` created a fresh game and sent
it to the other player before the real state arrived – who was then suddenly
back at 501. The remedies are at `adopt()` in core/game.js and in the header
of core/lobby.js.

What is transmitted is the **game state**, not the individual throws. The reason:
`this.g` holds the complete state and is cloned for undoing a visit
anyway, so it is fully serialisable. If only the throws were
transmitted and every side computed on its own, they would drift apart
as soon as a mode rolls dice – many of them do – or the settings of the
browsers differ.

The browser that owns the throwing seat always sends. The others take it over and
**ignore their own board meanwhile**; otherwise their own takeout would end the
other player's visit. Whose turn it is lives in `g` (`thrower` or
`bullPlayer`), and because all of them read the same `g`, they always agree
on it.

**The overlays travel along.** Computing only happens on the side currently
throwing – and for a long time only that side showed the overlay too. The other player got the
new state, but nobody told them it was their turn: unless they happened to look
at the player cards, they stood in front of their board waiting. That is why
`next()` and `finish()` attach the message to the next published state
(`mark()` in core/game.js), and the other side shows it once, sound included
(`showNote()`, called from main.js as soon as the view is up). The identifier
contains the own browser id – otherwise one side would take the other's first
message for its own, already shown one. Anything delivered late after a reload
is only ticked off, not shown.

A subtlety that is easy to overlook when building: precisely the state that
*hands over* the turn is created at the moment you lose control.
If you only send while it is your turn, you never send it – and the other player
never learns it is their turn. That is why exactly one more message may go out
after losing control (`_drove` in core/game.js).

### Who may do what

Online, two different rights hang on the game, and they are easily confused:

| | Host | Guest |
|---|---|---|
| choose a game from the menu | yes | no |
| settings, "Start game", "New game", "New leg" | yes | no |
| place, move, remove own darts | in their visit | in their visit |
| "Next" (complete the visit) | in their visit | in their visit |

In `core/game.js` these are `mayConfigure()` (belongs to the host) and
`mayThrow()` (depends on whose turn it is: do I own the throwing seat?).
`inControl()` says who computes and sends the next state – that is the
same, except for a skipped seat: its empty visit is entered by the
host. Where one of them is missing, the button is
**disabled** rather than silently doing nothing – otherwise you press it and
wonder. When a decision is pending that only the host can make,
**"Waiting for the host"** is shown: in the settings panel above the board in place of the
fields, at the end of the game small at the end of the button row.

**"Undo" stops at the current visit online.** Your own darts can
be removed while they are on the board; one step further back would fetch a
state from before the other player's turn and so delete their throws. On top of
that, `undos` is only local – each side only saves its own
visits, so after a round the top entry is out of date anyway.
In practice that means: you correct a wrongly detected number **before** you press
"Next". Offline everything stays as before.

Files: `core/lobby.js` (connection), `/api/lobby/send` and
`/api/lobby/stream` in the server, UI in `core/players.js`.

## Chat

While you are in an online lobby, a speech bubble sits in the bottom right; a
click opens the chat window. Locally it isn't there – the other player is
standing right next to you.

If something comes in **while the window is closed**, the message pops up above
the bubble and stays there for `UI.chatPopMs` (default 10 s, in the
Settings window under "Overlays"). The reason: if you are looking at the board,
you don't see the small number on the bubble. A click on it opens the
window. Several in quick succession stack up (three at most) and each expires
on its own – taking the newest and overwriting the ones before would
swallow messages. With the window open nothing pops up, the line is
already there.

The window grows out of the bubble when opening and falls back into it when
closing; the bubble meanwhile morphs between speech bubble and cross. So that
closing is visible at all, the window sits **absolutely** above the
bubble and is only made invisible – with `display:none` the
element would already be gone at the moment of closing, and what isn't there can't
slide out. Everything that moves is in the "Motion" section of `style.css`
and can thus be switched off via **Motion and animations**.

The chat takes the same path as the game state and is kept by the server separately
from it: the last 40 lines per lobby, so that a reload doesn't cost the
conversation. Separately because the server only keeps **one** last
game state – if the chat were in the same slot, after chatting the
state would no longer be delivered.

Anything delivered late is marked with `replay` and sorted by sequence number;
the browser uses that to recognise duplicates and to know what is in the past (so it
doesn't knock and doesn't count as unread). Your own line only appears
when it comes back via the stream – so the window only shows what the server
really accepted. Files: `core/chat.js`, looks under `.chat` in
`style.css`.

## History and statistics

Every finished game is recorded as a short summary (game, settings, names,
winner, darts, points and hits per player), so you can look up later who played
how well. **Statistics** in the bar shows it: games and wins per player, the
last games, and the code for backup and other devices.

The history belongs to the device, not the server. On the first game the
browser rolls a secret code (26 characters) and keeps it in its own storage.
Two things are derived from the code with HKDF: an **id**, under which the
block lies on the server, and an **AES-GCM key**, with which the browser
encrypts the block. So the server only sees the id and an unreadable block –
neither names nor games. Whoever enters the code on a second device lands on
the same id and can read the block; that is how you get your history back after
the browser storage was cleared. A QR code with a link makes copying it to a
phone easy. If the code is gone, the history is gone – there is no way back.
The limit: the page comes from this server, so this protects against a look at
the files, not against a server that deliberately delivers different code.

`server.py` keeps one file per id under `STATE_DIRECTORY/history` (systemd sets
`STATE_DIRECTORY`; otherwise `data/history` next to the server). `GET
/api/history?id=…` returns the block and its version, `POST /api/history`
replaces it – but only if the browser knew the version it replaces (`base`);
otherwise the answer is 409 and the browser fetches, merges (per game the newer
entry wins) and tries again. Deleted games stay as a marker, otherwise another
device would bring them back. The history keeps the last 1000 games.

Files: `core/history.js` (code, encryption, sync), `core/statsview.js` (the
page), `core/qr.js` (QR code as SVG, without a third-party library), the entry
is written at the end of a game in `core/game.js`.

## Structure
```
server.py            HTTP server: frontend and agent relay
                     (/api/agent/state, /api/cmd, /api/state, /api/stream (SSE)),
                     lobby (/api/lobby/...) and the encrypted game history
                     (/api/history). Never talks to a board itself.
static/              the frontend (ES modules, structure further down)
static/bridge.js     the bookmark (see above): runs in the player's
                     browser on the Board Manager's page

agent/               everything that runs at the player's place next to the board; the server
                     offers it under /download/
  agent.py           reports the state outbound to the server, collects the
                     commands from there. Without arguments it asks for them.
  board.py           own WebSocket client (RFC 6455) to the Board Manager
                     (ws://IP:3180/api/events?type=state), auto-reconnect.
                     Only needed by agent.py.
  agent.ps1          the same agent for Windows without Python. Polls the board
                     over HTTP instead of WebSocket.
  agent.sh           the same agent as a POSIX shell script: only curl (or
                     wget) needed.
  start-agent*.cmd / start-agent*.command
                     double-click starters for Windows and macOS

tools/build-windows-package.sh
                     builds agent/darts-minigames-agent-windows.zip: embeddable
                     Python runtime from python.org (checksum in the script)
                     plus agent.py, board.py and a starter. Not in the repo,
                     building it once on the server is enough.
deploy/              systemd unit for the server, see ../deploy/README.md
docs/CONNECTING.md   guide for fellow players: all ways to the board
docs/NEW-GAME-MODE.md
                     context for an AI designing a game mode
docs/Caddyfile.example
                     TLS proxy in front of the Board Manager (option 4)

static/
  config.js          ALL settings: radii, colours, player colours, sounds,
                     defaults per game mode. This is where you tinker – and at the very
                     bottom the deviations saved in the browser
                     (Settings window) are written back in.
  index.html         skeleton only: nav bar, menu, modals
  main.js            builds menu and game views, wires up navigation and stream
  core/
    building blocks every game uses:
    board.js         drawing the board, geometry, segments, markers, zoom, hit sound
    sound.js         plays cues from config.js
    dom.js           tiny DOM helpers: $(id), svg(), esc()
    lobby.js         online lobby: shares game state, seats and chat between the
                     browsers, resuming after a reload
    chat.js          chat window bottom right – only during an online lobby
    link.js          board connection: transports "direct" and "agent",
                     behind them identical onState/onLink for all games
    game.js          base of all game modes (bull-off, visits, display, input)
    layout.js        creates menu tile and game view from the description
    icons.js         menu tile icons (inline SVG, spec.icon names the icon)
    area.js          kit for area games (Paint Battle, Conquest)
    players.js       the Lobby window: number of players, names, seat
                     assignment, online game ("Lobby" button in the bar)
    history.js       game history: secret code, encryption, sync with the server
    statsview.js     the Statistics page (games, wins, the code and its QR code)
    qr.js            QR code as SVG, without a third-party library
    prompt.js        prompt template for a new mode
    settings.js      Settings window (cog in the nav bar)
    theme.js         themes: list, board, player and marker colours
  games/
    index.js         list of all modes (= order in the menu) and the menu groups
    classic:  x01.js lockout.js golf.js finish.js highscore.js halveit.js
              clock.js shanghai.js
    mini:     paint.js conquest.js campaign.js fight.js boccia.js callshot.js
              vault.js
    table:    connect4.js tictactoe.js ladder.js snooker.js billiards.js
              horserace.js tugofwar.js testmatch.js quiz.js
              (quiz-questions.js: the questions for Quiz Pot, not a game)
    arcade:   blockparty.js zombies.js bubbles.js bomb.js kaiju.js tower.js
```

The games know nothing about where the board state comes from: `core/link.js` always
delivers the same Board Manager state object via `onState()`, whether it came directly from
the home network or via the agent. Another transport could be plugged in there
without touching a game. The "by hand" mode is the edge case of this: it never
delivers a state, the darts are created in the game itself.

## Adding a new mini-game
**One file in `games/` plus one line in `games/index.js`.** No HTML, no CSS,
no change to `main.js`: menu tile, game view, setup panel, player cards,
throw boxes and rules text are generated from the description in the module.

```js
import { defineGame, OTHER } from "../core/game.js";

export default defineGame({
  id: "mygame",               // also the prefix of all element ids
  title: "My Game",
  icon: "dart",               // tile icon, names in core/icons.js
  group: "mini",              // menu group: "classic" | "mini" | "table" | "arcade"
  players: [1, 4],            // how many can play (min, max)
  blurb: "Short text on the menu tile.",
  rules: ["Line 1", "Line 2"],
  setup: [{ key: "rounds", type: "select", label: "Rounds", options: [3, 5], def: 3 }],
  stats: [{ key: "score", kind: "big" }, { key: "info", kind: "small" }],
  side:  { title: "Visits", kind: "list" },   // or kind: "table"

  newState(cfg) { return { score: this.arr(0) }; },   // cfg = GAME[id] from config.js
  onTurnEnd(darts) { /* ... */ },                // full control
  // or: onTurn(darts) + onRound(turns, msg) for "both throw, then evaluate"
  phaseText() {}, turnText() {}, stat(p) {}, box(t, i) {},
});
```

The base takes care of: reading the setup panel, bull-off, darts from the board stream,
takeout as end of visit, manual placing/moving by click, zoom on the hit,
sounds, overlays (`this.flash` / `this.next` / `this.finish`), player names,
determining the winner (`this.leader`, `this.winnerText`, `this.versus`) and the **Undo** button.

> **Important for new modes:** the entire game state must live in `this.g`. Before every
> scoring step the base saves a deep copy of it; "Undo" restores
> it. Anything a mode keeps in a module variable or on `this` instead doesn't come
> back on undo. The exception is working material without game state, such as a
> canvas (see `init()` in paint.js).

**Settings → Your own game → Prompt template** copies a fill-in template with
exactly this information to the clipboard.

## Themes
Four looks, switchable in the Settings window: **Classic (dark)**, **Neon**,
**Sun** and **Mint**. A theme is nothing more than a set of
CSS tokens in `style.css` under `[data-theme="..."]` – layout and rules stay the same.

Three colour groups are out of CSS's reach because they live in `config.js` and go into
the drawn SVG: board, player colours and dart markers. They therefore
live in `core/theme.js` and are applied when switching – custom colours from
the Settings window are overwritten in the process.

A new theme: an entry in `THEMES` (core/theme.js) plus a `[data-theme]` block
in `style.css`. Nothing more is needed, the selector builds itself from the list.

The motion (views sliding in, bouncing throw boxes, numbers that pop when they
change, moving gradient, glow of the active player, the chat opening and
closing) can be switched off
with **Motion and animations**; a system with `prefers-reduced-motion`
doesn't get to see it anyway.

## Screen: awake, full screen, installable
- **Awake** (`core/awake.js`): `main.js` calls `awake.want(true)` whenever a game view
  is shown and `want(false)` otherwise. It takes a Screen Wake Lock where the browser
  allows one (secure context: https or localhost) and takes it again when the tab
  comes back; anywhere else it plays `keep-awake.mp4`, a 1.5 KB silent black loop,
  which keeps mobile browsers from dimming. `UI.wakeLock` switches it off.
- **Full screen** (`core/screen.js`): the button in the bar, removed where the
  browser has no element full screen (Safari on the iPhone).
- **Installable**: `manifest.webmanifest` plus `icons/`. Chrome and Edge only offer
  "Install app" in a secure context; over plain `http://` from another device a
  home-screen shortcut still works, it just opens with the browser's bars.
  `core/theme.js` sets `<meta name="theme-color">` to the theme's background.

## Settings
The settings button in the nav bar opens a window with the knobs from `config.js`:
theme and motion, keeping the screen on, overlay duration, zoom on the hit, darts per visit, how far
"Undo" reaches, snap radius, volume and the individual sounds, player colours,
board colours and the game modes' defaults.

Each sound cue can be expanded and changed note by note – Hz, start time,
duration, waveform, volume, glide target and vibrato, i.e. exactly the values from
`SOUND.cues`. Notes are added with **+** and removed with **−**, **▶** plays, **↺**
resets just this one cue. Every change is played immediately (the
note button in the bar must be on for that).

Only what differs from the default is saved – as `{"UI.flashMs": 6000, ...}` in the
browser's localStorage. `config.js` writes it back into its objects on load,
before any other module reads them; **All to defaults** clears the storage again.
When something takes effect is shown on its row:

| Badge | Effect |
| --- | --- |
| (none) | immediately, the display is redrawn |
| board redraw | the board is redrawn – the game state stays |
| from next game | the current state stays unchanged |

A new knob needs two lines: the value in `config.js` and an entry
in `GROUPS` in `core/settings.js`. Important: a module must not copy the value
into a constant of its own on load, otherwise the change has no effect
(see `rgbOf()` in `games/conquest.js`).

## Back to the running match
**Overview** in the bar sits next to the other buttons and is easily
clicked by mistake. Once out, you used to be unable to get back in: a click on
the tile starts a new game, and the state would be gone. That is why the
Overview shows **"Back to &lt;game&gt;"** big and centred while a match is
running – meaning: the game has a state and is not yet decided.
After the game ends the button disappears, there is nothing to continue.

The detour costs nothing: points, round, thrower and even the darts currently
on the board are all there again afterwards. They were in the module's
`this.g` and `this.pending` the whole time – the view was only hidden.

## The two buttons: Next and Undo
**Next** completes the visit, and in the bull-off the single throw (a takeout
at the board does the same by itself).

**Undo** always goes back exactly one step: if darts of the current
visit are on the board, the last of them is removed; if none are left, the
button brings back the previous visit. Points, rounds, drawn targets and fields are
then as they were before, the darts lie on the board for correction (click/drag)
and can be removed one by one with further clicks just the same. Repeated presses
go back as far as the bull-off; how far is set in `config.js` under `UI.undoSteps`.

**Online, "Undo" stops at the current visit** – see "Who may do what" above.

## Status and open points
Version 2.0:

* **30 games** in four menu groups: Classic games, Mini-games, Table games and
  Arcade (`MENU_GROUPS` in `games/index.js`).
* **Up to four players**, at one board or online with the seats A–D; the host
  can skip a browser that has gone or hand its seats over to another one.
* **History and statistics**, encrypted in the browser, see above.

Before that (September 2026):

* **Lobby rebuilt**: the button is now called **Lobby**, the window first asks
  "two here or online" and only then shows what that option needs. Each
  button does exactly one thing, names are saved as you type. Plus an
  **invite link**, and the host sees straight away when the other player has arrived
  (the server reports presence by itself).
* **Reloading no longer throws anyone out of the lobby** – nor does it pull the
  game state away from the other player. The two causes are above under
  "Playing online".
* **Chat** in the online lobby, speech bubble bottom right; incoming
  messages pop up briefly when the window is closed.
* **"Back to &lt;game&gt;"** on the Overview while a match is running.
* **Change of player is shown on both sides** – previously only the one
  who had just thrown saw that it was the other's turn.
* **Playable without a board**: "Next" now also completes the bull throw (previously
  every game got stuck there), tapping and dragging are separate, just outside
  is a miss, and darts placed by hand give the same feedback as
  detected ones.

* **Golf scorecard** is laid out vertically, two blocks of nine side by side
  (`sideHtml()` in `games/golf.js`, style `.scorecard.golfcard`).
* **Button row** now only **Next** and **Undo**; "Undo" takes exactly one
  step back (`stepBack()` in `core/game.js`).
* **Settings window** (cog) with themes, timings, game flow, sounds,
  colours and the game modes' defaults.
* **Four themes** with motion, can be switched off.

What has deliberately been left open – as a note for later:

* **Board geometry** (`BOARD.r`, `mm`, `viewBox`) is deliberately *not* in the
  Settings window: hit detection depends on it, that is calibration.
* **Contrast in the light theme**: the scorecard is fainter in "Mint" than in the dark
  theme. If it bothers you, darken `--mut` in `[data-theme="mint"]`.
* **Sounds** have only been checked, not listened to – the note values have not
  yet been signed off at the board.
* **Deleted dart and the board**: `boardCount` deliberately stays put on deletion,
  otherwise the board reports the same dart again straight away. Consequence: only a
  *new* dart beyond the old count counts again; on takeout this resets
  by itself (`stepBack()` in `core/game.js`).
* **A local game doesn't survive a reload** – only settings live in localStorage.
  Online, the lobby hands the game state back after a reload.

## Automated tests
Nothing to install - Node 22 or newer and the Python the server runs on:
```
node --test "tests/js/*.test.mjs"      # game rules
python3 -m unittest discover tests     # server
```
`tests/js/harness.mjs` runs a mode's real rules without a page: `start(spec, { players })`
throws the bull-off, `visit(game, "T20", "D16", "MISS")` plays one visit, and the test
looks at `game.g`. `tests/js/all-games.test.mjs` plays **every** mode with random darts
until it ends, for every allowed number of players - a new mode in `games/index.js` is
covered by it automatically. A mode that cannot end with random darts gets an entry in
`NO_END` there, with the reason. GitHub runs both on every push and pull request.

## Testing without a board
In the browser console:
```js
darts.show("golf");
darts.feed({ throws: [{ segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
                        coords: { x: 0.1, y: 0.5 } }] });
darts.feed({ throws: [] });          // takeout = end the visit
```
