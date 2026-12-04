/* Ladders – snakes and ladders with darts instead of dice. Not the number
   but the ring decides how far you move: bullseye 6, outer bull 5, outer
   single 4, triple 3, inner single 2, double 1. Landing at the foot of a
   ladder climbs it; landing on a snake's head slides down. Square 100 has
   to be hit exactly, anything over bounces back.

   Pattern A: simulate() moves the darts one after another from g.pos,
   and it is committed in onTurnEnd. */
import { defineGame } from "../core/game.js";
import { segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { UI } from "../config.js";

const GOAL = 100;
/* Ladders (up) and snakes (down): from -> to. Arranged by a search: none
   crosses another, none runs over someone else's end, three snakes wait at
   the top. Together the ladders gain 188 squares, the snakes cost 175 - as
   in the first version. */
const JUMPS = {
  2: 23, 10: 29, 31: 50, 36: 55, 38: 60, 56: 83, 62: 81, 71: 92, 73: 94,
  26: 16, 27: 6, 41: 20, 58: 37, 69: 48, 70: 49, 82: 63, 93: 72, 96: 76,
};
const SNAKE_COLS = ["#ef4444", "#f97316", "#a855f7", "#ec4899", "#eab308"];

/* Steps of a dart: the ring counts, not the number. */
function stepsOf(t) {
  const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
  if (!n || !m) return 0;
  if (n === 25) return m === 2 ? 6 : 5;
  if (m === 3) return 3;
  if (m === 2) return 1;
  return s.bed === "SingleInner" ? 2 : 4;
}

export default defineGame({
  id: "ladder",
  title: "Ladders",
  icon: "ladder",
  group: "table",
  players: [1, 4],
  blurb: "Snakes and ladders – the ring decides how far you move.",
  rules: [
    "Whoever lands exactly on square 100 first wins.",
    "Every dart moves your piece on. Not the number counts but the ring: bullseye 6, outer bull 5, outer single (the big segment) 4, triple 3, inner single 2, double 1. A miss: 0.",
    "If you land at the foot of a ladder, you climb up. If you land on a snake's head, you slide down.",
    "Square 100 has to be hit exactly – anything over bounces back off the goal (98 + 4 = 98).",
    "Whoever reaches 100 wins at once; the remaining darts of the visit are void.",
  ],
  stats: [
    { key: "pos", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Board", kind: "table", cls: "snlgrid" },
  stage: { first: true },

  newState() { return { pos: this.arr(0), win: null, log: [] }; },

  startNote() { return "The ring counts: bullseye 6 … double 1"; },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const g = this.g, p = g.thrower;
    const pos = g.pos.slice();
    let win = false;
    const moves = darts.map((t) => {
      if (win) return { kind: "void" };
      const k = stepsOf(t);
      if (!k) return { kind: "miss", from: pos[p], to: pos[p] };
      const from = pos[p];
      let to = from + k, note = "";
      if (to > GOAL) { to = GOAL - (to - GOAL); note = "bounces back"; }
      const land = to;
      if (JUMPS[to]) { note = JUMPS[to] > to ? `Ladder ${to}→${JUMPS[to]}` : `Snake ${to}→${JUMPS[to]}`; to = JUMPS[to]; }
      pos[p] = to;
      if (to === GOAL) win = true;
      return { kind: "move", k, from, land, to, note };
    });
    return { pos, moves, win };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const m = this.live().moves[this.pending.indexOf(t)] || {};
    const note = m.note || "";
    if (note.startsWith("Ladder")) play("win");
    else if (note.startsWith("Snake")) play("hurt");
  },

  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    const from = g.pos[p];
    g.pos = st.pos;
    const notes = st.moves.filter((m) => m.note).map((m) => m.note);
    g.log.unshift({ p, text: `${from} → ${g.pos[p]}` + (notes.length ? ` (${notes.join(", ")})` : "") });
    if (st.win) {
      g.win = p;
      return this.finish(this.name(p) + " wins", "Exactly on square 100");
    }
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw",
      `${this.name(p)}: ${from} → ${g.pos[p]}` + (notes.length ? ` · ${notes.join(", ")}` : ""),
      notes.some((n) => n.startsWith("Snake")) ? "hurt" : "turn");
  },

  /* ---------- Display ---------- */
  // The score is on the cards, here it would be shown twice.
  phaseText() { return this.g.phase === "done" ? "Game over" : ""; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return `Winner: ${this.name(g.win)}`;
    const st = this.live(), p = g.thrower;
    return this.pending.length ? `Square ${g.pos[p]} → ${st.pos[p]}` : "The ring counts, not the number";
  },

  stat(p) {
    const st = this.live();
    return { pos: st.pos[p], info: st.pos[p] ? `${GOAL - st.pos[p]} to go` : "at the start" };
  },

  /* ---------- The board ----------
     10 x 10, square 1 at the bottom left, the rows zigzag. On top an SVG
     layer (viewBox 0..10) on which ladders as rails with rungs and snakes as
     a curving body with a head connect the squares; at the very top the
     pieces. The board is square, so nothing gets distorted. */
  cellAt(n) {
    const r = Math.floor((n - 1) / 10), i = (n - 1) % 10;
    const c = r % 2 ? 9 - i : i;
    return { x: c + 0.5, y: 9 - r + 0.5 };
  },

  ladderSvg(a, b) {
    const p = this.cellAt(a), q = this.cellAt(b);
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
    const ux = dx / len, uy = dy / len, nx = -uy * 0.17, ny = ux * 0.17;
    const line = (x1, y1, x2, y2, w) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${w}"/>`;
    let out = line(p.x + nx, p.y + ny, q.x + nx, q.y + ny, 0.08) + line(p.x - nx, p.y - ny, q.x - nx, q.y - ny, 0.08);
    for (let k = 0.3; k < len - 0.15; k += 0.42) {
      const x = p.x + ux * k, y = p.y + uy * k;
      out += line(x + nx, y + ny, x - nx, y - ny, 0.06);
    }
    return `<g class="ladder">${out}</g>`;
  },

  snakeSvg(a, b, i) {
    const p = this.cellAt(a), q = this.cellAt(b);
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
    const nx = -dy / len, ny = dx / len, amp = Math.min(0.55, len / 7);
    const pts = Array.from({ length: 33 }, (_, k) => {
      const t = k / 32, w = Math.sin(t * Math.PI * 2.5) * amp * Math.sin(t * Math.PI);
      return `${(p.x + dx * t + nx * w).toFixed(3)},${(p.y + dy * t + ny * w).toFixed(3)}`;
    }).join(" ");
    const col = SNAKE_COLS[i % SNAKE_COLS.length];
    const ex = nx * 0.08, ey = ny * 0.08;
    return `<g class="snake"><polyline points="${pts}" stroke="#12141a" stroke-width="0.32"/>` +
      `<polyline points="${pts}" stroke="${col}" stroke-width="0.22"/>` +
      `<circle cx="${p.x}" cy="${p.y}" r="0.24" fill="${col}" stroke="#12141a" stroke-width="0.05"/>` +
      `<circle cx="${p.x + ex}" cy="${p.y + ey}" r="0.045" fill="#fff"/><circle cx="${p.x - ex}" cy="${p.y - ey}" r="0.045" fill="#fff"/></g>`;
  },

  boardHtml() {
    const st = this.live();
    let cells = "";
    for (let row = 9; row >= 0; row--) {
      for (let i = 0; i < 10; i++) {
        const n = row * 10 + (row % 2 ? 10 - i : i + 1);
        cells += `<span class="${n === GOAL ? "goal" : (row + i) % 2 ? "alt" : ""}">${n}</span>`;
      }
    }
    let art = "", s = 0;
    Object.entries(JUMPS).forEach(([a, b]) => {
      a = Number(a);
      art += b > a ? this.ladderSvg(a, b) : this.snakeSvg(a, b, s++);
    });
    // Pieces: alone in the middle, several in the corners of the square.
    const OFF = [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]];
    this.seats().forEach((p) => {
      const n = st.pos[p];
      if (!n) return;
      const c = this.cellAt(n);
      const crowd = this.seats().filter((q) => st.pos[q] === n).length > 1;
      const [ox, oy] = crowd ? OFF[p] : [0, 0];
      art += `<circle class="token" cx="${c.x + ox}" cy="${c.y + oy}" r="${crowd ? 0.2 : 0.28}" fill="${this.col(p)}"/>`;
    });
    const start = this.seats().filter((p) => !st.pos[p]).map((p) => `<i style="background:${this.col(p)}"></i>`).join("");
    return `<div class="snlBoard"><div class="snlCells">${cells}</div>` +
      `<svg class="snlArt" viewBox="0 0 10 10">${art}</svg></div>` +
      (start ? `<div class="snlStart">At the start: ${start}</div>` : "");
  },

  sideHtml() { return `<tr><td class="snlWrap">${this.boardHtml()}</td></tr>`; },

  /* Large in the middle: the board and below it, what each ring brings. */
  stageHtml() {
    const legend = [["Bullseye", 6], ["Bull", 5], ["big single", 4], ["Triple", 3], ["small single", 2], ["Double", 1]]
      .map(([t, k]) => `<span><b>${k}</b>${t}</span>`).join("");
    return `<div class="snlStage">${this.boardHtml()}<div class="snlLegend">${legend}</div></div>`;
  },

  box(t, i) {
    const m = this.live().moves[i] || {};
    if (m.kind === "void") return { main: "–", sub: "void", cls: "dead" };
    if (m.kind === "miss") return { main: "0", sub: "miss", cls: "dead" };
    return { main: `+${m.k}`, sub: m.note || `to ${m.to}` };
  },
});
