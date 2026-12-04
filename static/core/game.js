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
     thrower     who is throwing right now (0 or 1)
     starter     who started the current round
     firstDone   in the onTurn/onRound flow: has the starting player thrown yet?
     turns       [[...], [...]] both players' darts in this round
     bullDarts   distances to the bull during the bull-off, bullPlayer who is bulling off

   Everything else belongs to the game: whatever newState() returns and whatever
   config.js has under GAME[id] (that is copied in first, see newGame()).
   this.pending holds the darts of the current visit – not scored yet.

   ------------------------------------------------- What a mode provides ---
   Required:
     id                               prefix of all element ids ("golf" -> golfBoard)
     title, blurb, rules[]            heading, menu card, rules text
     phaseText(), turnText()          header line below the board
     onTurnEnd(darts)                 full control over a finished visit
       OR onTurn(darts) + onRound(turns, msg)  "both throw, then score";
                                      onTurn may return {main, sub, cue}, which
                                      is shown and passed on to onRound

   Optional:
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
     this.leader(values, "high"|"low") winner index, or null on a tie
     this.winnerText(values, mode)    "Winner: X" or "Draw"
     this.versus(values, fmt)         "A (Player A) vs B (Player B)"
     this.hits(darts)                 "T20 S5 D18"
     this.li(p, html)                 list line in the player colour for the side panel
     this.render()                    rebuild the display (the base does this itself)
     this.stepBack() / this.undo()    one step back, or bring back the last visit
     this.el(suffix)                  element of this game, e.g. this.el("Side")
     this.remountBoard()              redraw the board (after a colour change)
     OTHER(p)                         the other player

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
  MM, R, radius, scaleOverlay, segmentAt, zoomHome,
} from "./board.js";
import { playerName } from "./players.js";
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
   across both browsers - so it includes our own player number, otherwise one
   side would take the other's first message for its own, already shown one. */
let noteCount = 0;

/* Deep copy of the game state – it only holds data, no functions or elements. */
const clone = (o) => (typeof structuredClone === "function"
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
     Two questions that are easy to mix up:

       inControl()    May I place, move or remove darts and finish the visit
                      right now? That depends on whose turn it is: only the
                      thrower touches darts - and only their own.
       mayConfigure() May I choose the game, set it up, restart it or start
                      a new leg? That belongs to the host. Otherwise one player
                      could pull the rug out from under the other mid-game.

     Offline both are always true. Online both sides read the same g, so they
     always agree on whose turn it is. */
  inControl() {
    if (!lobby.isOnline()) return true;
    const g = this.g;
    if (!g || g.phase === "setup" || g.phase === "done") return lobby.myIndex() === 0;
    return (g.phase === "bull" ? g.bullPlayer : g.thrower) === lobby.myIndex();
  },

  mayConfigure() { return !lobby.isOnline() || lobby.myIndex() === 0; },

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
    if (!this.g || !this.inControl()) return false;
    if (this.pending.length) return true;
    return !lobby.isOnline() && this.undos.length > 0;
  },

  /* Send the state to the opponent - only if something really changed,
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
                      names: [playerName(0), playerName(1)], note: this._note };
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
      this.el("New").onclick = () => { if (this.mayConfigure()) this.newGame(); };
      this.el("End").onclick = () => this.endInput();
      this.el("Undo").onclick = () => this.stepBack();
      // The modes' extra buttons ("New leg") start a new section - that is
      // the same decision as "New game".
      (this.buttons || []).forEach((b) => {
        this.el(cap(b.key)).onclick = () => { if (this.mayConfigure()) b.on.call(this); };
      });
      if (this.init) this.init();
      this.wired = true;
    }
    if (!this.board) this.mountBoard();
    if (!this.g) this.newGame();
    this.render();
  },

  /* Build the board and mount it. The pointer events sit on the SVG itself,
     so they are attached here and not once while wiring up. */
  mountBoard() {
    this.board = buildBoard();
    this.flashEl = this.el("Flash");
    this.el("Board").insertBefore(this.board, this.flashEl);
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

  newGame() {
    const cfg = GAME[this.id] || {};             // defaults from the configuration
    this.g = Object.assign(
      { phase: (this.setup && this.setup.length) ? "setup" : "bull",   // setup -> bull -> play -> done
        bullDarts: [], bullPlayer: 0, starter: 0, thrower: 0,
        firstDone: false, turns: [[], []] },
      cfg,
      this.newState ? this.newState(cfg) : {},   // newState(cfg) sees the defaults
    );
    this.fillSetup(cfg);
    (this.buttons || []).forEach((b) => { if (b.hidden) this.el(cap(b.key)).hidden = true; });
    this.undos = [];
    this.clearTurn();
    this.render();
    if (this.g.phase === "bull") this.flashBull();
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
    this.g.phase = "bull";
    this.render();
    this.flashBull();
  },

  flashBull() { this.flash("Bull-off", this.name(0) + " throws one dart at the bull"); },

  clearTurn() {
    this.pending = []; this.boardCount = 0; this.shown = 0;
    this.drag = null; this.dragFrom = null; this.dragged = false;
  },

  /* Big overlay above the board. */
  flash(main, sub, ms = UI.flashMs) {
    const el = this.flashEl;
    el.innerHTML = `<b>${main}</b>` + (sub ? `<span>${sub}</span>` : "");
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
    this.g.phase = "done";
    this.mark(main, sub, "win", UI.resultMs);
    this.render();
    this.flash(main, sub, UI.resultMs);
    play("win");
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
    this._note = { main, sub, cue, ms, id: lobby.myIndex() + "-" + noteCount };
  },

  /* Show a message that travelled along. Called by main.js as soon as the
     view is up - before that there is no element for the overlay. */
  showNote() {
    const n = this._noteToShow;
    if (!n || !this.flashEl) return;
    this._noteToShow = null;
    this.flash(n.main, n.sub, n.ms || UI.flashMs);
    play(n.cue || "turn");
  },

  /* Winner from two values. mode "high" (more wins) or "low". */
  leader(v, mode = "high") {
    if (Math.abs(v[0] - v[1]) < 1e-9) return null;
    return (mode === "low" ? v[0] < v[1] : v[0] > v[1]) ? 0 : 1;
  },
  /* "Winner: X" or "Draw" – for turnText(). */
  winnerText(v, mode = "high") {
    const w = this.leader(v, mode);
    return w === null ? "Draw" : "Winner: " + this.name(w);
  },
  /* Line "A (Player A) vs B (Player B)". */
  versus(v, fmt = (x) => x) {
    return `${fmt(v[0])} (${this.name(0)}) vs ${fmt(v[1])} (${this.name(1)})`;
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
    if (!this.inControl()) return;
    const max = this.maxDarts();
    const th = (d.throws || []).slice(0, max);
    if (th.length > this.boardCount) {
      // only take the newly detected darts – manual corrections are kept
      th.slice(this.boardCount).forEach((t) => {
        if (this.pending.length < max) this.pending.push(t);
      });
      this.boardCount = th.length;
      this.render();
      const last = th[th.length - 1];
      announceHit(this.board, last);
      if (this.onDart && g.phase === "play") this.onDart(last);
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
    if (!g || !this.pending.length || !this.inControl()) return false;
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

  /* Default flow "both throw, then score" – active as soon as onRound exists. */
  onTurnEnd(darts) {
    const g = this.g;
    g.turns[g.thrower] = darts;
    const msg = this.onTurn ? this.onTurn(darts) : null;
    if (g.phase === "done") return;                       // already decided
    if (!g.firstDone) {
      g.firstDone = true;
      g.thrower = OTHER(g.starter);
      this.next((msg && msg.main) || this.name(g.thrower) + " to throw",
        (msg && msg.sub) || "Board is clear", (msg && msg.cue) || "turn");
      return;
    }
    g.firstDone = false;
    this.onRound(g.turns, msg);   // msg = return value of onTurn
  },

  /* ---------- Bull-off: one dart per player, takeout in between ---------- */
  endBull() {
    const g = this.g;
    if (!this.pending.length || !this.inControl()) return;
    this.saveUndo(this.pending);
    g.bullDarts[g.bullPlayer] = radius(coordsOf(this.pending[0]));
    this.clearTurn();
    zoomHome(this.board);

    if (g.bullPlayer === 0) {
      g.bullPlayer = 1;
      return this.next(this.name(1) + " to bull off",
        `${this.name(0)}: ${mm(g.bullDarts[0])} from the bull`);
    }
    const d = g.bullDarts;
    if (Math.abs(d[0] - d[1]) < 1e-9) {
      g.bullDarts = []; g.bullPlayer = 0;
      return this.next("Tie", "Bull off again");
    }
    const starter = d[0] < d[1] ? 0 : 1;
    g.starter = g.thrower = starter;
    g.phase = "play";
    if (this.onStart) this.onStart(starter);
    this.render();
    this.flash(this.name(starter) + " starts",
      this.versus(d, mm) + (this.startNote ? " · " + this.startNote() : ""));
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
    if (!this.inControl()) return;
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
    if (this.drag === null || !this.inControl()) return;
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
    return [0, 1].map((p) => {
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
    }

    if (!bull && this.paint) this.paint(layer);
    this.drawPending(layer);
    if (this.board._k) scaleOverlay(this.board, this.board._k);

    this.el("Phase").textContent = g.phase === "setup" ? this.title
      : bull ? "Bull-off" : this.phaseText();
    this.el("Turn").textContent = g.phase === "setup" ? "Settings"
      : bull ? `${this.name(g.bullPlayer)} throws one dart at the bull`
      : this.turnText();
    this.el("Turn").style.color = (g.phase === "done" || g.phase === "setup")
      ? "" : this.col(bull ? g.bullPlayer : g.thrower);
    // Played by hand, this says what to do - as long as no dart is down yet.
    // After that it is obvious and the hint just gets in the way.
    if (link.isManual() && this.inControl() && !this.pending.length
        && (g.phase === "play" || g.phase === "bull")) {
      this.el("Turn").insertAdjacentHTML("beforeend",
        ` <span class="byHand">· click the board to place your darts</span>`);
    }

    // Disabled rather than silently doing nothing: you should see that it is
    // not your turn, not find out by pressing and noticing that nothing
    // happens.
    const mine = this.inControl();
    const end = this.el("End");
    end.disabled = !this.canEnd();
    end.title = g.phase === "bull"
      ? "Confirm the bull dart – then it's the other player's turn"
      : "Finish the visit – then it's the next player's turn";
    this.el("Undo").disabled = !this.canStepBack();
    this.el("New").disabled = !canConfigure;
    (this.buttons || []).forEach((b) => { this.el(cap(b.key)).disabled = !canConfigure; });

    // "Waiting for the host" at the end of the button row. Only at game over –
    // during setup it is already shown large in the panel above the board.
    const wait = this.el("Wait");
    if (wait) wait.classList.toggle("hidden", canConfigure || g.phase !== "done");

    [0, 1].forEach((p) => {
      this.el("Name" + p).textContent = this.name(p);
      this.el("Card" + p).classList.toggle("active", g.phase === "play" && p === g.thrower);
      const vals = this.stat(p) || {};
      (this.stats || []).forEach((s) => {
        const e = $(statId(this.id, s.key, p));
        if (!e) return;
        const v = vals[s.key];
        const text = v ?? "–";
        if (s.kind === "nums") e.innerHTML = v ?? "";
        else {
          // Let changed numbers pop briefly – only the big ones, or everything twitches.
          if (s.kind !== "small" && e.textContent !== String(text)) bump(e);
          e.textContent = text;
        }
        if (s.color) e.style.color = (vals[s.key + "Color"] || "");
      });
    });
    if (this.side) this.el("Side").innerHTML = this.sideHtml ? this.sideHtml() : "";

    this.publish();          // after every change: send the state to the opponent

    const row = this.el("Darts");
    row.innerHTML = bull ? this.bullBoxes() : this.dartBoxes();
    // If a dart was added, its box hops once – not on every redraw.
    const n = this.pending.length;
    if (!bull && n > (this.shown || 0) && row.children[n - 1]) bump(row.children[n - 1], "pop");
    this.shown = n;

    if (this.afterRender) this.afterRender();
  },

  /* Small helpers for the games. */
  li(p, html) { return `<li><b style="color:${this.col(p)}">${esc(this.name(p))}</b>: ${html}</li>`; },
  hits(darts) { return darts.map(nameOf).join(" "); },
};

/* Build a game: base + its own rules. */
export function defineGame(spec) { return Object.assign(Object.create(GameBase), spec); }
