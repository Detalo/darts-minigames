/* Shared base for every game mode.

   This holds everything all games do the same way: reading the settings,
   the bull-off, taking darts from the board stream, ending a visit on takeout,
   placing/moving darts by hand, overlays, sounds and the display.
   A mode only describes its rules and is built with defineGame({...}).

   ---------------------------------------------------------------- A throw ---
   What comes from the board (and what segmentAt() returns for darts placed by hand):

     { segment: { name: "T20", number: 20, multiplier: 3, bed: "Triple" },
       coords:  { x: 0.12, y: 0.48 } }

   coords are normalised: 0,0 = bull, 1.0 = outer edge of the double, y points up.
   bed is "Triple" | "Double" | "SingleInner" | "SingleOuter" | "Bull" | "Outside".
   A dart off the board has multiplier 0. Never access these directly; use the
   helpers from board.js: scoreOf, nameOf, segOf, coordsOf, radius, onBoard.

   ------------------------------------------------------------ Game state ---
   this.g holds the whole state. The base manages these fields:

     phase       "setup" -> "bull" -> "play" -> "done"
     n           number of players in this match (1–4), fixed when it is created
     order       order at the board, decided by the bull-off (seats 0..n-1)
     thrower     who is throwing right now (0..n-1)
     starter     who started the current round
     thrown      in the onTurn/onRound flow: who has already thrown this round
     turns       [[...], ...] every player's darts in this round
     bullDarts   distances to the bull during the bull-off, bullPlayer who is bulling off

   Taking turns always means: move on in g.order, and whoever is out (isOut)
   is skipped. That is what after(p) is for – never compute "1 - p", that is
   only right with two players.

   Everything else belongs to the game: whatever newState() returns and whatever
   config.js has under GAME[id] (that is copied in first, see newGame()).
   this.pending holds the darts of the current visit – not scored yet.

   ------------------------------------------------- What a mode provides ---
   Required:
     id                               prefix of all element ids ("golf" -> golfBoard)
     title, blurb, rules[]            heading, menu card, rules text
     phaseText(), turnText()          header line below the board
     onTurnEnd(darts)                 full control over a finished visit
       OR onTurn(darts) + onRound(turns, msg)  "everyone throws, then score";
                                      onTurn may return {main, sub, cue}, which
                                      is shown and passed on to onRound

   Optional:
     players                          [min, max] number of players, default [1, 4]
     isOut(p)                         is p out? (skipped when taking turns)
     setup[]                          settings fields; end up in this.g automatically
     stats[]                          values on the player cards
     stat(p)                          their values as an object {key: value};
                                      "<key>Color" colours the value (see fight.js)
     side + sideHtml()                log or table next to the board
     buttons[]                        extra buttons: {key, label, hidden, on()}
     newState(cfg)                    own start values; cfg = GAME[id] from config.js
     init()                           once, on first entry (e.g. a canvas)
     afterRender()                    at the end of every render (e.g. own buttons)
     afterSetup()                     after the settings have been applied
     onStart(p)                       bull-off decided, p starts
     startNote()                      extra text in the message after the bull-off
     onDart(t)                        right after a detected dart
     turnDarts()                      darts per visit, if not always three
     box(t, i)                        one dart box: {main, sub, cls} ("dead" = does not count)
     paint(layer)                     draw beneath the darts (SVG group)
     markerFill()                     colour of the current visit's markers

   ---------------------------------------------- What the base provides ---
     this.name(p) / this.col(p)       player name, player colour
     this.flash(main, sub, ms)        overlay above the board
     this.next(main, sub, cue)        render + overlay + sound (game goes on)
     this.finish(main, sub)           game over: phase "done", final message, sound
     this.seats()                   [0, 1, … n-1]
     this.arr(v)                      array with one entry per player (v or v(p))
     this.after(p)                    who is up after p (in turn, skipping players who are out)
     this.startRound(p)               new round, p (or the next active player) starts
     this.leader(values, "high"|"low") winner index, or null on a tie at the top
     this.rank(values, "high"|"low")  all seats, best first
     this.winnerText(values, mode)    "Winner: X" or "Draw"
     this.versus(values, fmt)         "A (Player A) vs B (Player B)", from three on with " · "
     this.stand(values, fmt)          short score: "3 : 5" with two, otherwise "A 3 · B 5 · C 1"
     this.hits(darts)                 "T20 S5 D18"
     this.li(p, html)                 list line in the player colour for the side panel
     this.render()                    rebuild the display (the base does this itself)
     this.stepBack() / this.undo()    one step back, or bring back the last visit
     this.el(suffix)                  element of this game, e.g. this.el("Side")
     this.remountBoard()              redraw the board (after a colour change)
     OTHER(p)                         only for old code now: the other of two

   Sounds come via play("hit"|"turn"|"win"|"hurt"|"heal"|"miss") from sound.js,
   new numbers and colours belong in config.js. If they should be adjustable in
   the settings window, add an entry to GROUPS (core/settings.js) – and the value
   must be read fresh on every access, not copied into a module constant once
   at load time. */

import { GAME, PLAYERS, UI } from "../config.js";
import { $, esc } from "./dom.js";
import { play } from "./sound.js";
import {
  announceHit, boardCoords, buildBoard, coordsOf, hitMarker, mm, nameOf,
  MM, R, radius, scaleOverlay, scoreOf, segmentAt, segOf, zoomHome,
} from "./board.js";
import * as history from "./history.js";
import { nameList, playerCount, playerName } from "./players.js";
import * as lobby from "./lobby.js";
import * as link from "./link.js";
import { cap, statId } from "./layout.js";

export const P_COL = PLAYERS.colors;
export const OTHER = (p) => 1 - p;

/* Pop briefly: restart the animation, even if it is still running. */
function bump(el, cls = "bump") {
  el.classList.remove(cls);
  void el.offsetWidth;                                // forces the restart
  el.classList.add(cls);
}

/* Running id of the overlays that travel along online. It must be unique
   across all browsers - so it includes our own id, otherwise one side
   would take another's first message for its own, already shown one. */
let noteCount = 0;

/* Repeatable random number in [0, 1) from two integers (e.g. visit and
   slot): every browser and every redraw gets the same value, so a
   simulation stays pure without storing the dice. */
export function rnd(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/* Fair shuffle (Fisher-Yates) of a copy. sort(() => Math.random() - 0.5)
   is not fair: some orders come up far more often. */
export function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* Deep copy of the game state – it only holds data, no functions or elements. */
export const clone = (o) => (typeof structuredClone === "function"
  ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

const GameBase = {
  board: null,
  g: null,
  pending: [],        // darts of the current visit
  undos: [],          // saved states for "undo visit"
  boardCount: 0,      // dart count last reported by the board
  drag: null,         // index of the dart being dragged
  dragFrom: null,     // where the drag started – decides tap versus drag
  dragged: false,     // has the pointer moved far enough since then?

  el(suffix) { return $(this.id + suffix); },

  /* ---------- Online: who may do what? ----------
     Three questions that are easy to mix up:

       mayThrow()     May I place, move or remove darts and finish the visit
                      right now? That depends on whose turn it is: only the
                      browser that owns the throwing seat touches darts.
                      Only then does its board count, too.
       inControl()    Do I calculate and send the next state? Usually that is
                      the same - with one exception: if the throwing seat is
                      skipped (its browser is gone), the host enters the
                      empty visit. Placing darts is still not allowed for
                      the host, though.
       mayConfigure() May I choose the game, set it up, restart it or start
                      a new leg? That belongs to the host. Otherwise one player
                      could pull the rug out from under another mid-game.

     Offline all of them are always true. Online everyone reads the same g, so
     they always agree on whose turn it is. */
  seatNow() {
    const g = this.g;
    return g.phase === "bull" ? g.bullPlayer : g.thrower;
  },

  mayThrow() {
    if (!lobby.isOnline()) return true;
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return lobby.isHost();
    return lobby.owns(this.seatNow());
  },

  inControl() {
    if (!lobby.isOnline()) return true;
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return lobby.isHost();
    const p = this.seatNow();
    return lobby.owns(p) || (lobby.isHost() && lobby.isSkipped(p));
  },

  mayConfigure() { return !lobby.isOnline() || lobby.isHost(); },

  /* May "Undo" do anything at all?

     Online the button stops at the **current** visit: it clears your own
     darts while they are on the board, and then stops. One step further would
     bring back a state from before the opponent's turn - their throws would
     be gone, and that is exactly what must not happen.

     There is also a technical reason that is easy to miss: undos is local
     only, so each side saves only its own visits. As soon as the other player
     has thrown once, the top entry is stale - restoring it would overwrite a
     round, not take it back.

     Offline everything works as before: all the way back into the bull-off. */
  canStepBack() {
    if (!this.g || !this.mayThrow()) return false;
    if (this.pending.length) return true;
    return !lobby.isOnline() && this.undos.length > 0;
  },

  /* Send the state to the other players - only if something really changed,
     because render() also runs on every drag of a dart. */
  publish() {
    if (!lobby.isOnline() || !this.g) return;
    // Important: sending only while it is your turn is not enough. The very
    // state that hands the turn over is created at the same moment you lose
    // it - without _drove it would stay behind and the opponent would never
    // see that it is their turn. So: one more message may go out.
    const mine = this.inControl();
    if (!mine && !this._drove) return;
    this._drove = mine;
    const payload = { kind: "state", game: this.id, g: this.g, pending: this.pending,
                      names: nameList(), note: this._note };
    const key = JSON.stringify([payload.g, payload.pending]);
    if (key === this._sent) return;
    this._sent = key;
    lobby.send(payload);
  },

  /* Take over the opponent's state without drawing.

     This has to be separate from drawing because of reloads: if a state
     arrives while the view is not open yet, main.js builds it first - and
     enter() creates a fresh game because this.g is still empty. Its render()
     calls publish(), and since a fresh game is in "setup" and settings belong
     to the host, the host thinks it is in charge and sends the empty game.
     The opponent was suddenly back at 501. Whoever calls adopt() first has
     already set this.g: enter() creates nothing new and publish() sees from
     _sent that there is nothing to report. */
  adopt(payload) {
    this.g = payload.g;
    this.pending = payload.pending || [];
    this.boardCount = this.pending.length;
    this.drag = null;
    this._sent = JSON.stringify([this.g, this.pending]);
    this._drove = false;

    // Take over the other side's overlay - once. Anything delivered late
    // (replay, i.e. after a reload) is only ticked off, not shown:
    // "Tim to throw" in the middle of rebuilding would only confuse.
    const n = payload.note;
    if (n && n.id !== this._seenNote) {
      this._seenNote = n.id;
      if (!payload.replay) this._noteToShow = n;
    }
  },

  /* Take over the opponent's state and show it. Nothing is calculated
     here, the other side has done that. */
  applyRemote(payload) {
    this.adopt(payload);
    this.render();
  },
  stat(p) { return {}; },
  name(p) { return playerName(p); },
  col(p) { return P_COL[p]; },

  /* ---------- Setup ---------- */
  enter() {
    if (!this.wired) {
      const go = this.el("Go");
      if (go) go.onclick = () => this.startGame();
      // Choice buttons in the setup: they set the hidden <select> behind them.
      const setupEl = this.el("Setup");
      if (setupEl) setupEl.addEventListener("click", (ev) => {
        const b = ev.target.closest(".segBtn");
        if (!b || !this.mayConfigure()) return;
        const sel = document.getElementById(b.parentElement.dataset.for);
        sel.value = b.dataset.v;
        this.syncSetup();
      });
      this.el("New").onclick = () => { if (this.mayConfigure()) this.newGame(); };
      this.el("End").onclick = () => this.endInput();
      this.el("Undo").onclick = () => this.stepBack();
      // The modes' extra buttons ("New leg") start a new section - that is
      // the same decision as "New game".
      (this.buttons || []).forEach((b) => {
        this.el(cap(b.key)).onclick = () => { if (this.mayConfigure()) b.on.call(this); };
      });
      const more = this.el("SideMore");
      if (more) more.onclick = () => { this._sideFull = !this._sideFull; this.render(); };
      const swap = this.el("Swap");
      if (swap) swap.onclick = () => this.setSwapped(!this.swapped());
      if (this.init) this.init();
      this.wired = true;
    }
    if (!this.board) this.mountBoard();
    this.applySwap();
    if (!this.g) this.newGame();
    this.render();
  },

  /* ---------- Swap view ----------
     Games with their own playing field (spec.stage) can put it large in the
     middle; the board then moves small to the top right, for corrections.
     The whole board frame is moved; overlay and setup panel move into the
     playing field with it, so they stay large. The browser remembers the
     choice per game (just a convenience, not game state). */
  swapKey() { return "darts.swap." + this.id; },
  swapped() {
    if (!this.stage) return false;
    if (this._swapped === undefined) {
      let v = null;
      try { v = localStorage.getItem(this.swapKey()); } catch (e) {}
      this._swapped = v === null ? !!this.stage.first : v === "1";
    }
    return this._swapped;
  },
  setSwapped(on) {
    this._swapped = on;
    try { localStorage.setItem(this.swapKey(), on ? "1" : "0"); } catch (e) {}
    this.applySwap();
    this.render();
  },
  applySwap() {
    if (!this.stage) return;
    const on = this.swapped();
    const host = this.el("Board"), stage = this.el("Stage"), mini = this.el("Mini");
    const lay = this.el("Layout");
    lay.classList.toggle("swapped", on);
    if (on && host.parentElement !== mini) mini.appendChild(host);
    if (!on && host.parentElement === mini) stage.parentElement.insertBefore(host, stage);
    // Then there is no room for cards on the right: board and control bar
    // need the height. All cards are stacked on the left (A B C D),
    // where the side panel has made room.
    const colL = this.el("Card0").parentElement, colR = mini.parentElement;
    if (on) [1, 2, 3].forEach((p) => colL.insertBefore(this.el("Card" + p), colL.querySelector(".sideBox")));
    else {
      colL.insertBefore(this.el("Card2"), colL.querySelector(".sideBox"));
      [1, 3].forEach((p) => colR.insertBefore(this.el("Card" + p), colR.querySelector(".sideBox")));
    }
    // Overlay and setup panel belong where things are large.
    const big = on ? stage : host;
    [this.el("Flash"), this.el("Setup"), this.box$].forEach((el) => { if (el && el.parentElement !== big) big.appendChild(el); });
    const btn = this.el("Swap");
    if (btn) btn.textContent = on ? "Big board" : "Big field";
  },
  /* What stands large in the middle. Default: the same table as at the side. */
  stageHtml() {
    const s = this.side || {};
    return `<table class="scorecard ${s.cls || ""}">${this.sideHtml ? this.sideHtml() : ""}</table>`;
  },

  /* Build the board and mount it. The pointer events sit on the SVG itself,
     so they are attached here and not once while wiring up. */
  mountBoard() {
    this.board = buildBoard();
    this.flashEl = this.el("Flash");
    // At the front of the frame - the overlay may currently sit in the playing field.
    this.el("Board").prepend(this.board);
    this.board.style.touchAction = "none";
    this.board.addEventListener("pointerdown", (ev) => this.onDown(ev));
    this.board.addEventListener("pointermove", (ev) => this.onMove(ev));
    this.board.addEventListener("pointerup", (ev) => this.onUp(ev));
    this.board.addEventListener("pointercancel", () => { this.drag = null; });
  },

  /* The board colours are baked into the drawn SVG. Changing them in the
     settings therefore gives a fresh board – the game state is left untouched. */
  remountBoard() {
    if (!this.board) return;                 // game never entered: it is built fresh later anyway
    this.board.remove();
    this.mountBoard();
    this.render();
  },

  /* n is only passed by the tests - the page always takes the current count. */
  newGame(n = playerCount()) {
    const cfg = GAME[this.id] || {};             // defaults from the configuration
    // First the skeleton with the number of players, then config and newState -
    // so newState(cfg) can already create per-player arrays via this.arr().
    this.g = { phase: (this.setup && this.setup.length) ? "setup" : "bull",   // setup -> bull -> play -> done
      n, order: Array.from({ length: n }, (_, p) => p),
      bullDarts: [], bullPlayer: 0, starter: 0, thrower: 0,
      thrown: [], turns: Array.from({ length: n }, () => []),
      // For the history: one id per match, and per player the counted
      // darts, points and hits on the board.
      gid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      tally: Array.from({ length: n }, () => ({ d: 0, pts: 0, on: 0 })) };
    Object.assign(this.g, cfg);
    Object.assign(this.g, this.newState ? this.newState(cfg) : {});   // newState(cfg) sees the defaults
    this.fillSetup(cfg);
    (this.buttons || []).forEach((b) => { if (b.hidden) this.el(cap(b.key)).hidden = true; });
    this.undos = [];
    this.clearTurn();
    if (this.g.phase === "bull") this.beginBull();
    else this.render();
  },

  /* Start the bull-off. Playing alone there is nothing to bull off for - then
     the game starts right away. */
  beginBull() {
    const g = this.g;
    if (g.n <= 1) {
      g.order = [0];
      g.starter = g.thrower = 0;
      g.phase = "play";
      if (this.onStart) this.onStart(0);
      this.render();
      this.flash(this.name(0) + " starts", this.startNote ? this.startNote() : "");
      return;
    }
    g.phase = "bull";
    g.bullDarts = [];
    g.bullPlayer = 0;
    this.render();
    this.flashBull();
  },

  /* Set the fields in the start panel to the current defaults. The panel is
     built once when the page loads – without this, a default changed in the
     settings window would never reach it. A value the select list does not
     know is skipped (the list then stays as it is). */
  fillSetup(cfg) {
    (this.setup || []).forEach((f) => {
      const e = this.el(cap(f.key));
      if (!e || !(f.key in cfg)) return;
      if (f.type === "check") { e.checked = !!cfg[f.key]; return; }
      if (f.type === "select" && ![...e.options].some((o) => o.value == cfg[f.key])) return;
      e.value = cfg[f.key];
    });
    this.syncSetup();
  },

  /* The choice buttons show what is in the hidden <select>. */
  syncSetup() {
    const box = this.el("Setup");
    if (!box) return;
    box.querySelectorAll(".seg").forEach((seg) => {
      const sel = document.getElementById(seg.dataset.for);
      seg.querySelectorAll(".segBtn").forEach((b) => b.classList.toggle("on", b.dataset.v == sel.value));
    });
  },

  /* Apply the settings and start with the bull-off. */
  startGame() {
    if (!this.mayConfigure()) return;
    (this.setup || []).forEach((f) => {
      const e = this.el(cap(f.key));
      this.g[f.key] = f.type === "check" ? e.checked
        : f.type === "select" && isNaN(parseFloat(e.value)) ? e.value
        : parseFloat(e.value);
    });
    if (this.afterSetup) this.afterSetup();
    this.beginBull();
  },

  flashBull() { this.flash("Bull-off", `${this.name(0)} first – closest to the bull starts`); },

  clearTurn() {
    this.pending = []; this.boardCount = 0; this.shown = 0;
    this.drag = null; this.dragFrom = null; this.dragged = false;
  },

  /* Big overlay above the board. main and sub are plain text - they often
     carry player names, and online those come from the other browser. */
  flash(main, sub, ms = UI.flashMs) {
    const el = this.flashEl;
    el.innerHTML = `<b>${esc(main)}</b>` + (sub ? `<span>${esc(sub)}</span>` : "");
    el.classList.add("show");
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => el.classList.remove("show"), ms);
  },

  /* Game goes on: render, overlay, sound. */
  next(main, sub, cue = "turn") {
    this.mark(main, sub, cue);
    this.render();
    this.flash(main, sub);
    play(cue);
  },

  /* Game over: leave the final message up. */

  finish(main, sub) {
    // Alone there is nobody to beat: "Sam wins" would read odd.
    if (this.n() === 1 && / wins$/.test(main)) main = "Game over";
    this.g.phase = "done";
    this.g.result = { main, sub: sub || "", at: Date.now() };
    this.mark(main, sub, "win", UI.resultMs);
    this.render();
    this.flash(main, sub, UI.resultMs);
    play("win");
  },

  /* Put a finished game into the history. Runs on every render, but the
     history only accepts one result per match. The winner is whoever's
     name is in the final message - the longest match, so that "Tom" is
     not found in "Tomas wins". */
  remember() {
    const g = this.g, r = g.result;
    if (!g.gid || !r) return;
    const names = this.seats().map((p) => this.name(p));
    let winner = null;
    if (this.n() > 1 && !/\bdraw\b/i.test(r.main)) {
      names.forEach((nm, p) => {
        if (nm && r.main.includes(nm) && (winner === null || nm.length > names[winner].length)) winner = p;
      });
    }
    const big = (this.stats || []).find((s) => s.kind === "big");
    const small = (this.stats || []).find((s) => s.kind === "small");
    const setup = (this.setup || []).map((f) => {
      const v = g[f.key];
      if (f.type === "check") return v ? f.label : "";
      if (f.type === "select") {
        const o = f.options.map((x) => (Array.isArray(x) ? x : [x, x])).find((x) => x[0] == v);
        return o ? String(o[1]) : "";
      }
      return v === undefined ? "" : `${f.label} ${v}`;
    }).filter(Boolean).join(" · ");
    history.record({
      gid: g.gid, at: r.at, game: this.id, title: this.title, setup, names, winner,
      main: r.main, sub: r.sub,
      p: this.seats().map((p) => {
        const st = this.stat(p) || {}, t = (g.tally || [])[p] || { d: 0, pts: 0, on: 0 };
        const v = big ? st[big.key] : undefined, i = small ? st[small.key] : undefined;
        return { v: v === undefined || v === null ? "" : String(v).slice(0, 40),
          i: i === undefined || i === null ? "" : String(i).slice(0, 60), d: t.d, pts: t.pts, on: t.on, hi: t.hi || 0 };
      }),
    });
  },

  /* ---------- Overlays that travel along online ----------
     The scoring only ever runs on the side that is throwing - and that is
     where the overlay used to run too. The opponent saw none of it: they got
     the new state, but nobody told them it was their turn. Anyone not looking
     at the player cards just kept waiting in front of their board.

     So the message hitches a ride on the next published state. The id makes
     sure the other side shows it exactly once. */
  mark(main, sub, cue, ms) {
    noteCount += 1;
    this._note = { main, sub, cue, ms, id: lobby.myId() + "-" + noteCount };
  },

  /* Show a message that travelled along. Called by main.js as soon as the
     view is up - before that there is no element for the overlay. */
  showNote() {
    const n = this._noteToShow;
    if (!n || !this.flashEl) return;
    this._noteToShow = null;
    // The note was written by another browser: show it as text, never as markup.
    this.flash(esc(n.main || ""), esc(n.sub || ""), Math.min(Number(n.ms) || UI.flashMs, UI.resultMs));
    play(n.cue || "turn");
  },

  /* ---------- Players and order ---------- */
  n() { return (this.g && this.g.n) || 2; },
  seats() { return Array.from({ length: this.n() }, (_, p) => p); },
  /* An array with one entry per player. A function is called per player -
     for lists that must not all be the same one. */
  arr(v) { return this.seats().map((p) => (typeof v === "function" ? v(p) : v)); },
  isOut() { return false; },
  active() { return this.seats().filter((p) => !this.isOut(p)); },

  /* Who is up after p? On in the bull-off order, whoever is out is
     skipped. If nobody is left, it stays p. */
  after(p) {
    const order = this.g.order && this.g.order.length === this.n() ? this.g.order : this.seats();
    const i = order.indexOf(p);
    for (let k = 1; k <= order.length; k++) {
      const q = order[(i + k) % order.length];
      if (!this.isOut(q)) return q;
    }
    return p;
  },

  /* Is p the last one of the round? Going round in turn, the round ends
     before the starter's place in the order comes up again. */
  isLast(p) {
    const o = this.g.order, nxt = this.after(p);
    return nxt === p || o.indexOf(nxt) <= o.indexOf(p);
  },

  /* When a dart landed - games with a clock stamp it in onDart (_shape.at). */
  atOf(t) { return (t._shape && t._shape.at) || Date.now(); },

  /* New round: p starts - or, if p is out, the next player. */
  startRound(p) {
    const g = this.g;
    const first = this.isOut(p) ? this.after(p) : p;
    g.starter = g.thrower = first;
    g.thrown = [];
    g.turns = this.arr(() => []);
    return first;
  },

  /* Winner from every player's values. mode "high" (more wins) or
     "low". null if the top spot is shared. */
  leader(v, mode = "high", who = this.seats()) {
    const r = this.rank(v, mode, who);
    if (!r.length) return null;
    if (r.length > 1 && Math.abs(v[r[0]] - v[r[1]]) < 1e-9) return null;
    return r[0];
  },
  /* All seats by value, best first; a tie keeps the order. */
  rank(v, mode = "high", who = this.seats()) {
    return who.slice().sort((a, b) => (mode === "low" ? v[a] - v[b] : v[b] - v[a]));
  },
  /* "Winner: X" or "Draw" – for turnText(). */
  winnerText(v, mode = "high") {
    const w = this.leader(v, mode);
    return w === null ? "Draw" : "Winner: " + this.name(w);
  },
  /* Line "A (Player A) vs B (Player B)"; from three players on with " · ". */
  versus(v, fmt = (x) => x) {
    return this.seats().map((p) => `${fmt(v[p])} (${this.name(p)})`)
      .join(this.n() === 2 ? " vs " : " · ");
  },
  /* Short score for messages: "3 : 5" with two players, otherwise with names. */
  stand(v, fmt = (x) => x) {
    if (this.n() <= 2) return this.seats().map((p) => fmt(v[p])).join(" : ");
    return this.seats().map((p) => `${this.name(p)} ${fmt(v[p])}`).join(" · ");
  },

  /* Exactly one dart is allowed during the bull-off, otherwise UI.dartsPerTurn. */
  maxDarts() {
    if (this.g.phase === "bull") return 1;
    return this.turnDarts ? this.turnDarts() : UI.dartsPerTurn;
  },

  /* ---------- Darts from the board ---------- */
  onState(d) {
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return;
    // Online only the thrower's board counts. Without this, your own
    // takeout would end the opponent's visit.
    if (!this.mayThrow()) return;
    const max = this.maxDarts();
    const th = (d.throws || []).slice(0, max);
    if (th.length > this.boardCount) {
      // only take the newly detected darts – manual corrections are kept
      const added = th.slice(this.boardCount).filter((t) => {
        if (this.pending.length >= max) return false;
        this.pending.push(t);
        return true;
      });
      this.boardCount = th.length;
      this.render();
      announceHit(this.board, th[th.length - 1]);
      // Every new dart gets its onDart, not only the last: the board may report
      // two at once, and games stamp the landing time or shape there.
      if (this.onDart && g.phase === "play") added.forEach((t) => this.onDart(t));
      return;
    }
    this.boardCount = th.length;
    if (th.length === 0 && this.pending.length) {       // takeout
      if (g.phase === "bull") this.endBull(); else this.endTurn();
    }
  },

  /* The "Next" button. With a board connected, a takeout ends the visit by
     itself; by hand there is no takeout, so this button has to do both -
     otherwise every game gets stuck at the bull-off, and that is exactly
     where it used to get stuck. */
  endInput() {
    if (!this.g) return;
    if (this.g.phase === "bull") return this.endBull();
    this.endTurn();
  },

  /* Is there anything to finish right now? The bull-off counts too. */
  canEnd() {
    const g = this.g;
    if (!g || !this.pending.length || !this.mayThrow()) return false;
    return g.phase === "play" || g.phase === "bull";
  },

  endTurn() {
    const g = this.g;
    if (!g || g.phase !== "play" || !this.pending.length) return;
    if (!this.inControl()) return;
    const darts = this.pending;
    this.saveUndo(darts);
    this.clearTurn();
    zoomHome(this.board);
    const t = g.tally && g.tally[g.thrower];
    if (t) {
      darts.forEach((d) => { t.d++; t.pts += scoreOf(d); if (segOf(d).multiplier) t.on++; });
      t.hi = Math.max(t.hi || 0, darts.reduce((s, d) => s + scoreOf(d), 0));   // best visit
    }
    this.onTurnEnd(darts);
  },

  /* ---------- Bringing a visit back ----------
     A misdetection is often only noticed once the darts are out and the next
     player is up. So the complete state is copied before every scoring;
     "undo visit" restores it and puts the darts back on the board for
     correction. Because the whole state is saved, this works for every game
     mode – including drawn targets, fields and round counters. */
  saveUndo(darts) {
    this.undos.push(clone({ g: this.g, darts }));
    if (this.undos.length > UI.undoSteps) this.undos.shift();
  },

  /* The "Undo" button always goes back exactly one step: first the darts of
     the current visit, one by one; once none are left, the previous visit
     comes back – its darts can then be cleared the same way.
     boardCount stays put, otherwise the board would put the deleted dart back. */
  stepBack() {
    if (!this.canStepBack()) return;
    if (this.pending.length) {
      this.pending.pop();
      this.drag = null;
      // Games remember what they have announced this visit (bust, checkout);
      // with a dart gone, the same announcement may be due again.
      if (this.g.said) this.g.said = "";
      return this.render();
    }
    this.undo();
  },

  undo() {
    const last = this.undos.pop();
    if (!last) return;
    this.g = last.g;
    this.pending = last.darts;
    this.boardCount = 0;
    this.drag = null;
    zoomHome(this.board);
    this.render();
    const g = this.g;
    this.flash("Visit undone",
      g.phase === "bull" ? `${this.name(g.bullPlayer)} bulls off again`
        : `${this.name(g.thrower)} – fix the darts, then Next`);
  },

  /* Default flow "everyone throws, then score" – active as soon as onRound exists.
     A round is over when the next player in turn has already thrown.

     Overlays follow the same rule everywhere: large on top, what is NOW
     (whose turn it is, what is happening), small below, what just happened or
     what you need to know for the next throw. So when the player changes, the
     top says "X to throw" and below it is what onTurn reports about the
     previous player's visit (msg.main + msg.sub). */
  onTurnEnd(darts) {
    const g = this.g;
    g.turns[g.thrower] = darts;
    if (!g.thrown) g.thrown = [];
    if (!g.thrown.includes(g.thrower)) g.thrown.push(g.thrower);
    const msg = this.onTurn ? this.onTurn(darts) : null;
    if (g.phase === "done") return;                       // already decided
    const nxt = this.after(g.thrower);
    if (!g.thrown.includes(nxt) && !this.isOut(nxt)) {
      g.thrower = nxt;
      this.next(this.name(g.thrower) + " to throw", this.msgText(msg), (msg && msg.cue) || "turn");
      return;
    }
    g.thrown = [];
    this.onRound(g.turns, msg);   // msg = return value of onTurn
  },

  /* Return value of onTurn as one line: "Sam: 60 points · 441 left". */
  msgText(msg) {
    return msg ? [msg.main, msg.sub].filter(Boolean).join(" · ") : "";
  },

  /* ---------- Bull-off: one dart per player, takeout in between ----------
     Everyone bulls off in turn (A, B, C, D). Closest starts, and play then
     goes round in that order. If the best two share the distance, the
     bull-off is repeated; further back, a tie is decided by seat. */
  endBull() {
    const g = this.g;
    if (!this.pending.length || !this.inControl()) return;
    this.saveUndo(this.pending);
    g.bullDarts[g.bullPlayer] = radius(coordsOf(this.pending[0]));
    this.clearTurn();
    zoomHome(this.board);

    if (g.bullPlayer < this.n() - 1) {
      const prev = g.bullPlayer;
      g.bullPlayer = prev + 1;
      return this.next(this.name(g.bullPlayer) + " to bull off",
        `${this.name(prev)}: ${mm(g.bullDarts[prev])} from the bull`);
    }
    const d = g.bullDarts;
    const order = this.rank(d, "low");
    if (Math.abs(d[order[0]] - d[order[1]]) < 1e-9) {
      g.bullDarts = []; g.bullPlayer = 0;
      return this.next("Tie in the bull-off", `Everyone again – ${this.name(0)} starts`);
    }
    g.order = order;
    const starter = order[0];
    g.starter = g.thrower = starter;
    g.thrown = [];
    g.phase = "play";
    if (this.onStart) this.onStart(starter);
    this.render();
    // Below: the order (from three players on) or the distance, and what
    // the game wants to say at the start (locked number, fields, target ...).
    const summary = this.n() === 2
      ? `${mm(d[starter])} from the bull – ${this.name(order[1])} ${mm(d[order[1]])}`
      : "Order: " + order.map((p) => this.name(p)).join(" → ");
    const note = this.startNote ? this.startNote() : "";
    this.flash(this.name(starter) + " starts", [summary, note].filter(Boolean).join(" · "));
    play("turn");
  },

  /* ---------- Placing / correcting by hand ----------
     A click on a free spot places a dart, an existing one can be dragged.
     This is not just for corrections: anyone without an Autodarts board plays
     a whole match this way ("By hand" mode in the Board window).

     The narrow rim around the board counts as a miss. It is the same area a
     dart can be dragged into (see onMove), and it is needed because a miss
     could not be entered at all otherwise - the dart count would then be
     wrong, and averages, golf penalties and more depend on it. */
  MISS_EDGE: 0.1,               // how far off the board still counts as a miss
  DRAG_MIN: 0.02,               // from here on it is a drag, not a tap
  at(ev) { return boardCoords(this.board, ev); },

  place(i, c) {
    const keep = this.pending[i] && this.pending[i]._shape;   // keep the shape while dragging
    this.pending[i] = { segment: segmentAt(c.x, c.y), coords: c, manual: true, _shape: keep };
  },

  onDown(ev) {
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return;
    // Online only during your own visit. Without this you would put darts
    // into the opponent's board - on your own screen, until the next state
    // from the other side overwrites it all again. That looks like a bug.
    if (!this.mayThrow()) return;
    const c = this.at(ev);
    const near = this.pending.findIndex((t) => radius({
      x: (coordsOf(t).x || 0) - c.x, y: (coordsOf(t).y || 0) - c.y }) < UI.grabRadius);
    if (near >= 0) {
      // Not decided yet: tap or drag? Grabbing a placed dart and moving it is a
      // correction - just tapping means a second dart in the same bed. By hand
      // that is the normal case (three times T20), and before this every
      // second click inside the grab radius got lost.
      this.drag = near;
      this.dragFrom = c;
      this.dragged = false;
      this.board.setPointerCapture(ev.pointerId);
      ev.preventDefault();
      return;
    }
    this.addDart(c);
  },

  /* Add a dart at the end of the current visit. */
  addDart(c) {
    const g = this.g;
    // Far off is a slip of the finger, not a miss - it should not cost a dart.
    if (this.pending.length >= this.maxDarts() || radius(c) > R.dOut + this.MISS_EDGE) return;
    const i = this.pending.length;
    this.place(i, c);
    this.render();
    // The same feedback as for a detected dart: sound, zoom on the hit and
    // the mode's interim messages ("BUST", "Locked", ...). Without it,
    // playing by hand feels half dead.
    const t = this.pending[i];
    announceHit(this.board, t);
    if (this.onDart && g.phase === "play") this.onDart(t);
  },

  onMove(ev) {
    if (this.drag === null || !this.mayThrow()) return;
    const c = this.at(ev);
    if (radius(c) > R.dOut + this.MISS_EDGE) return;
    // A wobble of a few pixels is not a drag yet.
    if (!this.dragged) {
      const d = this.dragFrom || c;
      if (radius({ x: c.x - d.x, y: c.y - d.y }) < this.DRAG_MIN) return;
      this.dragged = true;
    }
    this.place(this.drag, c);
    this.render();
  },

  onUp(ev) {
    if (this.drag === null) return;
    try { this.board.releasePointerCapture(ev.pointerId); } catch (e) {}
    const tap = !this.dragged && this.dragFrom;
    this.drag = null;
    this.dragged = false;
    const from = this.dragFrom;
    this.dragFrom = null;
    if (tap) return this.addDart(from);      // just tapped: one more dart
    this.render();
  },

  /* ---------- Display ---------- */
  isBull() { return this.g.phase === "bull" || this.g.phase === "setup"; },
  markerFill() { return undefined; },              // undefined = white

  drawPending(layer) {
    this.pending.forEach((t, i) => {
      const m = hitMarker(coordsOf(t), i + 1, this.markerFill());
      if (this.drag === i) {
        const c = m.querySelector("circle");
        c.setAttribute("stroke", "#ffffff");
        c.setAttribute("stroke-width", "0.03");
      }
      layer.appendChild(m);
    });
  },

  /* Build one dart box. */
  dartBox(main, sub, cls = "") {
    return `<div class="dartbox ${cls}"><b>${main}</b><span>${sub || "&nbsp;"}</span></div>`;
  },
  emptyBox() { return this.dartBox("–", "", "empty"); },

  /* Dart boxes during play: the game only provides box(t, i). */
  dartBoxes() {
    return Array.from({ length: this.maxDarts() }, (_, i) => {
      const t = this.pending[i];
      if (!t) return this.emptyBox();
      const b = (this.box && this.box(t, i)) || { main: nameOf(t) };
      return this.dartBox(b.main, b.sub ?? nameOf(t), b.cls || "");
    }).join("");
  },

  /* Dart boxes during the bull-off: distance to the bull per player. */
  bullBoxes() {
    const g = this.g;
    return this.seats().map((p) => {
      const live = (p === g.bullPlayer && this.pending.length)
        ? radius(coordsOf(this.pending[0])) : g.bullDarts[p];
      const none = live === undefined;
      return this.dartBox(none ? "–" : (live * MM).toFixed(1),
        this.name(p) + (none ? "" : " · mm"), none ? "empty" : "");
    }).join("");
  },

  render() {
    const g = this.g;
    if (!g) return;
    const layer = this.board.hitLayer;
    layer.innerHTML = "";
    const bull = this.isBull();

    // The setup panel: as a guest it shows no fields but a sentence saying
    // what you are waiting for. Disabled fields would be more honest, but
    // people would still look for what they are supposed to click.
    const canConfigure = this.mayConfigure();
    const setup = this.el("Setup");
    if (setup) {
      setup.classList.toggle("show", g.phase === "setup");
      setup.classList.toggle("waiting", !canConfigure);
      // Everything except the panel steps back while setting up - but only
      // for the visible view; render() also runs for hidden games
      // (e.g. after a colour change in the settings).
      this.el("Board").classList.toggle("setupOpen", g.phase === "setup");
      if (!$(this.id).classList.contains("hidden")) {
        document.body.classList.toggle("setupOpen", g.phase === "setup");
      }
    }

    if (!bull && this.paint) this.paint(layer);
    this.drawPending(layer);
    if (this.board._k) scaleOverlay(this.board, this.board._k);

    this.el("Phase").textContent = g.phase === "setup" ? ""
      : bull ? "Bull-off" : this.phaseText();
    this.el("Turn").textContent = g.phase === "setup" ? ""
      : bull ? "one dart at the bull"
      : this.turnText();          // whose turn it is shows on the glowing player card
    this.el("Turn").style.color = (g.phase === "done" || g.phase === "setup")
      ? "" : this.col(bull ? g.bullPlayer : g.thrower);
    // Played by hand, this says what to do - as long as no dart is down yet.
    // After that it is obvious and the hint just gets in the way.
    if (link.isManual() && this.mayThrow() && !this.pending.length
        && (g.phase === "play" || g.phase === "bull")) {
      this.el("Turn").insertAdjacentHTML("beforeend",
        `<span class="byHand">click the board to place your darts</span>`);
    }
    // If the line has nothing to say, it is dropped entirely.
    this.el("Phase").parentElement.classList.toggle("hidden",
      !this.el("Phase").textContent && !this.el("Turn").textContent);

    // Disabled rather than silently doing nothing: you should see that it is
    // not your turn, not find out by pressing and noticing that nothing
    // happens.
    const end = this.el("End");
    end.disabled = !this.canEnd();
    end.title = g.phase === "bull"
      ? "Confirm the bull dart – then it's the next player's turn"
      : "Finish the visit – then it's the next player's turn";
    this.el("Undo").disabled = !this.canStepBack();
    this.el("New").disabled = !canConfigure;
    (this.buttons || []).forEach((b) => { this.el(cap(b.key)).disabled = !canConfigure; });

    // "Waiting for the host" at the end of the button row. Only at game over –
    // during setup it is already shown large in the panel above the board.
    const wait = this.el("Wait");
    if (wait) wait.classList.toggle("hidden", canConfigure || g.phase !== "done");

    const nPlayers = this.n();
    const lay = this.el("Layout");
    if (lay) lay.classList.toggle("many", nPlayers > 2);
    [0, 1, 2, 3].forEach((p) => {
      const card = this.el("Card" + p);
      if (!card) return;
      card.classList.toggle("hidden", p >= nPlayers);
      if (p >= nPlayers) return;
      this.el("Name" + p).textContent = this.name(p);
      // The glowing card is the only sign of whose turn it is - in the
      // bull-off too.
      card.classList.toggle("active", (g.phase === "play" && p === g.thrower)
        || (g.phase === "bull" && p === g.bullPlayer));
      card.classList.toggle("out", g.phase === "play" && this.isOut(p));
      const vals = this.stat(p) || {};
      (this.stats || []).forEach((s) => {
        const e = $(statId(this.id, s.key, p));
        if (!e) return;
        const v = vals[s.key];
        // Small lines without a value stay empty and disappear (style.css) -
        // "Legs 0" or "Ø –" before the first throw is just noise.
        const text = v ?? (s.kind === "small" ? "" : "–");
        if (s.kind === "nums") e.innerHTML = v ?? "";
        else {
          // Let changed numbers pop briefly – only the big ones, or everything twitches.
          if (s.kind !== "small" && e.textContent !== String(text)) bump(e);
          e.textContent = text;
        }
        if (s.color) e.style.color = (vals[s.key + "Color"] || "");
      });
    });
    // Swapped, the playing field stands large in the middle - at the side it
    // would be there twice. sideHtml then runs only once (connect4.js uses it
    // to remember which counters have already dropped).
    const big = this.swapped();
    if (big) this.el("StageBody").innerHTML = this.stageHtml();
    if (this.side) {
      const side = this.el("Side");
      side.closest(".sideBox").classList.toggle("hidden", big);
      side.innerHTML = big ? "" : this.sideHtml ? this.sideHtml() : "";
      const more = this.el("SideMore");
      if (more) {
        const n = side.children.length;
        more.hidden = n <= 3;
        side.classList.toggle("full", !!this._sideFull);
        more.textContent = this._sideFull ? "less" : `all ${n}`;
      }
    }

    this.renderGone();
    // Every game's log is newest first. It is copied on every undo save and
    // sent online with every state, so it must not grow without end.
    if (Array.isArray(g.log) && g.log.length > UI.logKeep) g.log.length = UI.logKeep;
    this.publish();          // after every change: send the state to the other players
    if (g.phase === "done") this.remember();
    this.autoSkip();

    const row = this.el("Darts");
    row.innerHTML = bull ? this.bullBoxes() : this.dartBoxes();
    // If a dart was added, its box hops once – not on every redraw.
    const n = this.pending.length;
    if (!bull && n > (this.shown || 0) && row.children[n - 1]) bump(row.children[n - 1], "pop");
    this.shown = n;

    if (this.afterRender) this.afterRender();
  },

  /* ---------- Browser gone ----------
     If the browser that owns the throwing seat is no longer connected,
     nobody sends anything - everyone waits. The host then decides:
     skip (the seats get empty visits until the browser is back)
     or hand over (another browser throws on). */
  renderGone() {
    const bar = this.el("Gone");
    if (!bar) return;
    const g = this.g;
    const p = (g.phase === "play" || g.phase === "bull") ? this.seatNow() : -1;
    const gone = p >= 0 && lobby.isGone(p) && !lobby.isSkipped(p);
    bar.classList.toggle("hidden", !gone);
    if (!gone) { bar.innerHTML = ""; bar._key = ""; return; }
    const owner = lobby.ownerOf(p);
    const others = lobby.connectedIds().filter((id) => id !== owner);
    const key = [p, owner, others.join(","), lobby.isHost()].join("|");
    if (bar._key === key) return;            // do not rebuild on every render
    bar._key = key;
    const who = esc(this.name(p));
    if (!lobby.isHost()) {
      bar.innerHTML = `<span>${who} is no longer connected – the host decides how to go on.</span>`;
      return;
    }
    bar.innerHTML = `<span>${who} is no longer connected.</span>` +
      `<button type="button" class="ghost" data-gone="skip">Skip</button>` +
      (others.length ? `<span>or hand over to</span><select data-gone="to">` +
        others.map((id) => `<option value="${esc(id)}">${esc(this.browserName(id))}</option>`).join("") +
        `</select><button type="button" class="ghost" data-gone="hand">Hand over</button>` : "");
    bar.querySelector('[data-gone="skip"]').onclick = () => lobby.skipOwner(owner);
    const hand = bar.querySelector('[data-gone="hand"]');
    if (hand) hand.onclick = () => lobby.handOver(owner, bar.querySelector('[data-gone="to"]').value,
      this.arr((q) => this.name(q)));
  },

  browserName(id) {
    if (id === lobby.myId()) return "me";
    const seat = lobby.seatList().indexOf(id);
    return seat >= 0 ? this.name(seat) : "Spectator";
  },

  /* A skipped seat is up: after a short pause the host enters a visit that
     counts as nothing but misses. In the bull-off it is one miss - which
     puts that seat at the end of the order. */
  autoSkip() {
    const g = this.g;
    if (!lobby.isOnline() || !lobby.isHost() || !g) return;
    if (g.phase !== "play" && g.phase !== "bull") return;
    const p = this.seatNow();
    if (!lobby.isSkipped(p) || lobby.owns(p)) return;
    const key = JSON.stringify([g.phase, p, g.bullDarts, this.undos.length]);
    if (this._skipKey === key) return;
    this._skipKey = key;
    clearTimeout(this._skipT);
    this._skipT = setTimeout(() => {
      if (this.g !== g || this.seatNow() !== p || !lobby.isSkipped(p)) return;
      const miss = { x: 0, y: R.dOut + this.MISS_EDGE / 2 };
      this.pending = Array.from({ length: this.maxDarts() },
        () => ({ segment: segmentAt(miss.x, miss.y), coords: miss, manual: true, skipped: true }));
      this.flash(this.name(p) + " is not here", "The visit counts as three misses");
      this.endInput();
    }, 1500);
  },

  /* Small helpers for the games. */
  li(p, html) { return `<li><b style="color:${this.col(p)}">${esc(this.name(p))}</b>: ${html}</li>`; },
  hits(darts) { return darts.map(nameOf).join(" "); },
};

/* May a game state from this sender replace ours? (online)

   Without this check every browser in the lobby took every state that
   arrived. A browser that had fallen behind - a stale tab, a reload at the
   wrong moment, a bug - and thought it was its turn overwrote the match for
   everyone.

   The rule follows who calculates (see inControl()):
     - the host may always: settings, new game, new leg, a skipped seat;
     - anyone else only while they own the seat that is throwing in OUR
       current state - the bull-off counts the player bulling off. That
       includes the one message in which the thrower hands the turn on.
   Before the first seat assignment the host is not known yet; then
   everything is taken, as before. Replayed states (after a reload) do not
   come here at all: they are the server's last word.

   g        our current state of this game (may be null)
   from     the sender's browser ID
   ownerOf  seat -> browser ID
   host     the host's browser ID, "" if not known yet */
export function senderMayDrive(g, from, ownerOf, host) {
  if (!from) return false;
  if (!host || from === host) return true;
  if (!g || g.phase === "setup" || g.phase === "done") return false;
  const seat = g.phase === "bull" ? g.bullPlayer : g.thrower;
  return ownerOf(seat) === from;
}

/* Build a game: base + its own rules. */

export function defineGame(spec) { return Object.assign(Object.create(GameBase), spec); }
