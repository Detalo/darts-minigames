/* Around the Clock – hit the numbers in order, 1 to 20 (and, if wanted,
   the bull at the end). Every hit on the current number moves you one on,
   whatever the ring – with "Ring jumps" a double moves you two and a triple
   three numbers on. Whoever gets round first wins at
   once.

   Pattern A: simulate() counts on from g.at, committed in onTurnEnd. */
import { defineGame } from "../core/game.js";
import { RING_RULE, ringCounts, ringHint, ringSetup, ringShapes, segOf } from "../core/board.js";
import { esc } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "clock",
  title: "Around the Clock",
  icon: "clock",
  group: "classic",
  players: [1, 4],
  blurb: "From 1 to 20 in order – whoever gets round first wins.",
  rules: [
    "The numbers are hit in order: first the 1, then the 2 … up to the 20.",
    "Every hit on the current number moves you one on – which rings count is set by the difficulty.",
    "With \"Ring jumps\" a double moves you two and a triple three numbers on.",
    "With \"Bull to finish\" the bull must still be hit after the 20.",
    "Whoever gets round first wins at once; the remaining darts are void.",
    RING_RULE,
  ],
  setup: [
    { key: "jump", type: "check", label: "Ring jumps (Double 2, Triple 3)", def: GAME.clock.jump },
    { key: "bull", type: "check", label: "Bull to finish", def: GAME.clock.bull },
    ringSetup(GAME.clock.level),
  ],
  stats: [
    { key: "at", kind: "big", init: 1 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Visits", kind: "list" },

  newState() { return { at: this.arr(1), darts: this.arr(0), win: null, log: [] }; },

  last() { return this.g.bull ? 21 : 20; },                // 21 = bull
  label(k) { return k > 20 ? "Bull" : String(k); },

  simulate(darts) {
    const g = this.g, p = g.thrower;
    let at = g.at[p], win = false;
    const marks = darts.map((t) => {
      if (win) return { kind: "void" };
      const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      const want = at > 20 ? 25 : at;
      if (!m || n !== want) return { kind: "miss" };
      if (!ringCounts(t, g.level)) return { kind: "weak" };
      if (at > 20) { at++; win = true; return { kind: "hit", step: 1 }; }   // the bull
      const step = g.jump ? m : 1;
      // A jump ends at the bull at most - it cannot be skipped.
      at = g.bull ? Math.min(21, at + step) : at + step;
      if (at > this.last()) win = true;
      return { kind: "hit", step };
    });
    return { at, marks, win };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },
  onDart(t) {
    const m = this.live().marks[this.pending.indexOf(t)] || {};
    if (m.kind === "hit") play("heal");
  },

  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    const from = g.at[p];
    g.at[p] = st.at;
    g.darts[p] += st.marks.filter((m) => m.kind !== "void").length;   // darts after the win do not count
    g.log.unshift({ p, text: st.at === from ? `stays on ${this.label(from)}` : `${this.label(from)} → ${st.win ? "finished" : this.label(st.at)}` });
    if (st.win) {
      g.win = p;
      return this.finish(this.name(p) + " wins", `Around the clock in ${g.darts[p]} darts`);
    }
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw",
      `${this.name(p)}: ${st.at === from ? "nothing" : `now on ${this.label(st.at)}`}`, st.at === from ? "miss" : "turn");
  },

  phaseText() { return this.g.phase === "done" ? "Game over" : this.g.bull ? "1 to 20, then bull" : "1 to 20"; },
  turnText() {
    const g = this.g;
    if (g.phase === "done") return `Winner: ${this.name(g.win)}`;
    const st = this.live();
    return st.win ? "All the way round!" : `Target: ${this.label(st.at)}${ringHint(g.level)}`;
  },

  stat(p) {
    const g = this.g;
    const at = g.phase === "play" && p === g.thrower ? this.live().at : g.at[p];
    return { at: at > this.last() ? "✓" : this.label(at), info: `${g.darts[p]} darts` };
  },

  sideHtml() { return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join(""); },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "hit") return { main: `+${m.step}`, sub: segOf(t).name };
    if (m.kind === "void") return { main: "–", sub: "void", cls: "dead" };
    if (m.kind === "weak") return { main: "–", sub: "does not count", cls: "dead" };
    return { main: "–", sub: segOf(t).name || "miss", cls: "dead" };
  },

  paint(layer) {
    const st = this.live(), col = this.col(this.g.thrower);
    if (st.win) return;
    ringShapes(st.at > 20 ? 25 : st.at, this.g.level, col, { "fill-opacity": 0.7, stroke: "#ffffff", "stroke-width": 0.01 })
      .forEach((el) => layer.appendChild(el));
  },
});
