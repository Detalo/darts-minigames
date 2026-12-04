/* Billiards – everyone has seven balls of their own: seven numbers that must
   be potted in order. Then the eight: the bull. Whoever pots their eight
   first wins.

   Like at the table: whoever hits stays on. A visit without a foul carries
   on with the same player after the darts are pulled; the first dart that
   does not hit your own next ball ends the visit at once (the rest are
   void). Which rings count is set by the difficulty (board.js,
   ringCounts) - for the balls as well as for the eight.

   Pattern A: simulate() plays the darts through from g.next, it is
   committed in onTurnEnd. */
import { defineGame } from "../core/game.js";
import { R, RING_RULE, ringCounts, ringHint, ringSetup, ringShapes, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const BALLS = 7;

export default defineGame({
  id: "billiards",
  title: "Billiards",
  icon: "eightball",
  group: "table",
  players: [1, 4],
  blurb: "Seven balls of your own in order, then the eight in the bull.",
  rules: [
    "Everyone gets seven balls of their own – seven numbers to be potted in order. They are shown on the player card, the next one lights up on the board.",
    "Then comes the eight: the bull. Whoever pots their eight first wins.",
    "Whoever hits stays on: a visit without a foul carries on with the same player after the darts are pulled.",
    "The first dart that does not hit your own next ball ends the visit at once – the remaining darts are void.",
    RING_RULE,
  ],
  setup: [ringSetup(GAME.billiards.level)],
  stats: [
    { key: "left", kind: "big", init: BALLS },
    { key: "info", kind: "small" },
    { key: "balls", kind: "nums" },
  ],
  side: { title: "Visits", kind: "list" },

  newState() { return { balls: this.arr(() => []), next: this.arr(0), darts: this.arr(0), win: null, log: [] }; },

  /* The balls are dealt after the settings are chosen. */
  afterSetup() {
    const g = this.g;
    g.balls = this.arr(() => {
      const nums = Array.from({ length: 20 }, (_, i) => i + 1).sort(() => Math.random() - 0.5).slice(0, BALLS);
      return nums.map((n) => ({ n }));
    });
  },

  startNote() { return "Whoever hits stays on"; },

  /* ---------- Scoring ---------- */
  fits(ball, t) {
    return segOf(t).number === (ball ? ball.n : 25) && ringCounts(t, this.g.level);   // without a ball: the eight
  },

  simulate(darts) {
    const g = this.g, p = g.thrower;
    let i = g.next[p], fail = false, win = false;
    const marks = darts.map((t) => {
      if (fail || win) return { kind: "void" };
      const ball = g.balls[p][i];                         // undefined = now the eight
      if (!this.fits(ball, t)) { fail = true; return { kind: "fail", want: ball }; }
      if (!ball) { win = true; return { kind: "eight" }; }
      i++;
      return { kind: "pot", ball };
    });
    const used = marks.filter((m) => m.kind !== "void").length;
    return { next: i, marks, fail, win, used };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const m = this.live().marks[this.pending.indexOf(t)] || {};
    if (m.kind === "pot") play("heal");
    else if (m.kind === "fail") play("miss");
  },

  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    const potted = st.marks.filter((m) => m.kind === "pot").map((m) => m.ball.n);
    g.next[p] = st.next;
    g.darts[p] += st.used;
    g.log.unshift({ p, text: (potted.length ? `${potted.join(", ")} potted` : "nothing potted") +
      (st.win ? " · the eight!" : st.fail ? " · foul" : "") });
    if (st.win) {
      g.win = p;
      return this.finish(this.name(p) + " wins", `The eight after ${g.darts[p]} darts`);
    }
    const text = potted.length ? `${potted.length} potted` : "nothing potted";
    if (!st.fail) {
      return this.next(this.name(p) + " stays on", `No foul – ${text}, keep going`, "win");
    }
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw", `${this.name(p)}: ${text}, then a miss`, potted.length ? "turn" : "miss");
  },

  /* ---------- Display ---------- */
  ballText(b) { return b ? String(b.n) : "the eight (bull)"; },

  // How many balls are left is shown large on the card.
  phaseText() { return this.g.phase === "done" ? "Game over" : ""; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return `Winner: ${this.name(g.win)}`;
    const st = this.live();
    if (st.fail) return "Foul – visit over";
    const b = g.balls[g.thrower][st.next];
    return (b ? `Next ball: ${this.ballText(b)}` : "The eight: hit the bull") + ringHint(g.level);
  },

  stat(p) {
    const g = this.g;
    const k = p === g.thrower && g.phase === "play" ? this.live().next : g.next[p];
    const bs = g.balls[p] || [];
    const left = bs.length - k;
    return {
      left: left > 0 ? left : "8",
      info: left > 0 ? `${left === 1 ? "ball" : "balls"} left` : "now the eight",
      balls: bs.map((b, i) => `<span class="num${i < k ? " potted" : ""}">${b.n}</span>`).join("") +
        `<span class="num${k < bs.length ? " empty" : ""}">8</span>`,
    };
  },

  sideHtml() { return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join(""); },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "pot") return { main: m.ball.n, sub: "potted" };
    if (m.kind === "eight") return { main: "8", sub: "the eight!" };
    if (m.kind === "fail") return { main: "–", sub: `${segOf(t).name || "miss"} · foul`, cls: "dead" };
    return { main: "–", sub: "void", cls: "dead" };
  },

  /* The thrower's next ball lights up. */
  paint(layer) {
    const g = this.g, st = this.live();
    if (st.fail || st.win) return;
    const ball = g.balls[g.thrower][st.next];
    const col = this.col(g.thrower);
    const look = ball ? { "fill-opacity": 0.65, stroke: "#ffffff", "stroke-width": 0.01 }
      : { "fill-opacity": 0.8, stroke: "#ffffff", "stroke-width": 0.012 };
    ringShapes(ball ? ball.n : 25, g.level, ball ? col : "#0b0b0b", look).forEach((el) => layer.appendChild(el));
  },
});
