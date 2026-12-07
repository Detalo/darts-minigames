/* Horse Race – everyone has a horse and a number of their own. A hit on
   your own number moves your horse forward (Single 1, Double 2, Triple 3
   steps), a hit on someone else's number sets their horse back just as
   far. Whoever reaches the finish first wins at once.

   The numbers are dealt at the start, as far apart on the board as
   possible. Pattern A: simulate() moves the darts on from g.pos, it is
   committed in onTurnEnd. */
import { defineGame } from "../core/game.js";
import { ORDER, RING_RULE, ringCounts, ringHint, ringSetup, ringShapes, segOf } from "../core/board.js";
import { esc } from "../core/dom.js";
import { iconSvg } from "../core/icons.js";

// The menu icon without its own colour, so it takes the player colour.
const HORSE = iconSvg("horse").replace(/ style="[^"]*"/, "");
import { play } from "../core/sound.js";
import { GAME } from "../config.js";

export default defineGame({
  id: "horserace",
  title: "Horse Race",
  icon: "horse",
  group: "table",
  players: [1, 4],
  blurb: "Your number drives your horse on, other numbers hold the others back.",
  rules: [
    "Everyone has a horse and a number of their own – it is shown on the player card and lights up on the board in your colour.",
    "Hit your own number: your horse moves forward – Single 1, Double 2, Triple 3 steps.",
    "Hit someone else's number: their horse drops back the same number of steps (not behind the start).",
    "Whoever reaches the finish first wins at once; the remaining darts are void.",
    RING_RULE,
  ],
  setup: [{ key: "goal", type: "select", label: "Race length", options: [[10, "10 steps"], [15, "15 steps"], [20, "20 steps"]], def: GAME.horserace.goal },
    ringSetup(GAME.horserace.level)],
  stats: [
    { key: "pos", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Racetrack", kind: "table", cls: "race" },
  stage: { first: true },

  newState() { return { lane: this.arr(0), pos: this.arr(0), darts: this.arr(0), win: null, log: [] }; },

  /* Numbers as far apart as possible, random starting point. */
  onStart() {
    const g = this.g, a = Math.floor(Math.random() * 20), step = Math.floor(20 / this.n());
    g.lane = this.arr((p) => ORDER[(a + p * step) % 20]);
  },

  startNote() { return this.seats().map((p) => `${this.name(p)}: ${this.g.lane[p]}`).join(" · "); },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const g = this.g, p = g.thrower;
    const pos = g.pos.slice();
    let win = false;
    const marks = darts.map((t) => {
      if (win) return { kind: "void" };
      const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      if (!n || !m) return { kind: "miss" };
      const q = g.lane.indexOf(n);
      if (q < 0) return { kind: "none" };
      if (!ringCounts(t, g.level)) return { kind: "weak" };
      if (q === p) {
        pos[p] = Math.min(g.goal, pos[p] + m);
        if (pos[p] >= g.goal) win = true;
        return { kind: "run", k: m };
      }
      const before = pos[q];
      pos[q] = Math.max(0, pos[q] - m);
      return { kind: "kick", q, k: before - pos[q] };
    });
    return { pos, marks, win };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const m = this.live().marks[this.pending.indexOf(t)] || {};
    if (m.kind === "run") play("heal");
    else if (m.kind === "kick") play("hurt");
  },

  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    g.pos = st.pos;
    g.darts[p] += st.marks.filter((m) => m.kind !== "void").length;   // darts after the win do not count
    const run = st.marks.filter((m) => m.kind === "run").reduce((s, m) => s + m.k, 0);
    const kicks = st.marks.filter((m) => m.kind === "kick" && m.k);
    const text = (run ? `+${run} steps` : "no step") +
      kicks.map((m) => ` · ${this.name(m.q)} −${m.k}`).join("");
    g.log.unshift({ p, text });
    if (st.win) {
      g.win = p;
      return this.finish(this.name(p) + " wins", `First past the post · ${g.darts[p]} darts`);
    }
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw", `${this.name(p)}: ${text}`, run ? "turn" : kicks.length ? "hurt" : "miss");
  },

  /* ---------- Display ---------- */
  phaseText() { return this.g.phase === "done" ? "Game over" : `Finish after ${this.g.goal} steps`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return `Winner: ${this.name(g.win)}`;
    return g.lane[g.thrower] ? `Your number: ${g.lane[g.thrower]}${ringHint(g.level)}` : "";
  },

  stat(p) {
    const g = this.g, st = this.live();
    return { pos: st.pos[p], info: g.lane[p] ? `Number ${g.lane[p]} · ${g.goal - st.pos[p]} to go` : "" };
  },

  /* The racetrack: one lane per player, the horse stands on its step. */
  sideHtml() {
    const g = this.g, st = this.live();
    return this.seats().map((p) => {
      const cells = Array.from({ length: g.goal + 1 }, (_, i) =>
        `<td class="${i === g.goal ? "goal" : ""}">${st.pos[p] === i ? `<b class="horse" style="color:${this.col(p)}">${HORSE}</b>` : ""}</td>`).join("");
      return `<tr><th style="color:${this.col(p)}"><i style="background:${this.col(p)}">${g.lane[p] || ""}</i>${esc(this.name(p))}</th>${cells}</tr>`;
    }).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "run") return { main: `+${m.k}`, sub: "forward" };
    if (m.kind === "kick") return { main: `−${m.k}`, sub: this.name(m.q) };
    if (m.kind === "void") return { main: "–", sub: "void", cls: "dead" };
    if (m.kind === "weak") return { main: "–", sub: "does not count", cls: "dead" };
    return { main: "–", sub: m.kind === "miss" ? "miss" : "no lane", cls: "dead" };
  },

  /* Every lane number in its horse's colour. */
  paint(layer) {
    const g = this.g;
    this.seats().forEach((p) => {
      if (g.lane[p]) ringShapes(g.lane[p], g.level, this.col(p), { "fill-opacity": p === g.thrower ? 0.75 : 0.45,
        stroke: "#ffffff", "stroke-width": 0.008 })
        .forEach((el) => layer.appendChild(el));
    });
  },
});
