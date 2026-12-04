/* Tic-Tac-Toe – three in a row, placed with darts. Each of the nine
   squares has a target number, the centre is the bull. Whoever hits the
   number of a free square puts their mark there (X or O). Whoever has three
   in a row first wins the game at once; the remaining darts are
   void. Several games are played, each with new numbers;
   whoever lost the last one starts the next.

   Three levels (g.level): easy counts every ring, medium everything except
   the big single (too easy to hit), hard only double and triple
   (in the centre only the bullseye). Pattern A: simulate() places the marks from g.cells, it is
   committed in onTurnEnd. */
import { defineGame } from "../core/game.js";
import { ORDER, R, RING_RULE, numberWedge, ringCounts, ringHint, ringSetup, ringShapes, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME } from "../config.js";

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const MARK = ["X", "O"];
const FREE = "#c026d3";              // free target numbers on the board

/* One ring of a number, strongly filled with a white outline. */
const wedge = (r0, r1, n, fill) => {
  const w = numberWedge(n, r0, r1, fill, 1);
  w.setAttribute("fill-opacity", "0.62");
  w.setAttribute("stroke", "#ffffff");
  w.setAttribute("stroke-width", "0.01");
  return w;
};

export default defineGame({
  id: "tictactoe",
  title: "Tic-Tac-Toe",
  icon: "tictactoe",
  group: "table",
  players: [2, 2],
  blurb: "Hit the number of a square and place your mark – three in a row.",
  rules: [
    "Nine squares, each with a target number; the centre is the bull. The numbers are shown in the grid and light up on the board.",
    "Hit the number of a free square and you put your mark there: Player A is X, Player B is O.",
    "Whoever has three in a row first – across, down or diagonally – wins the game at once; the remaining darts are void.",
    "Taken squares are gone, hits on them do nothing. If the grid is full without a row, the game is a draw.",
    RING_RULE,
    "Every game has new numbers. Whoever lost the last one starts the next.",
  ],
  setup: [
    { key: "legs", type: "select", label: "Games to win", options: [[1, "1 game"], [2, "2 games"], [3, "3 games"]], def: GAME.tictactoe.legs },
    ringSetup(GAME.tictactoe.level),
  ],
  stats: [
    { key: "legs", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Grid", kind: "table", cls: "ttt" },
  stage: { first: true },

  newState() { return { nums: [], cells: Array(9).fill(null), won: this.arr(0), leg: 1, win: null, log: [] }; },

  /* Nine numbers for a game: eight different ones, the bull in the centre. */
  deal() {
    const pool = ORDER.slice().sort(() => Math.random() - 0.5).slice(0, 8);
    this.g.nums = pool.slice(0, 4).concat([25], pool.slice(4));
    this.g.cells = Array(9).fill(null);
    this.g.win = null;
  },
  onStart() { this.deal(); },

  startNote() { return `${this.name(0)} is X, ${this.name(1)} is O`; },

  /* ---------- Scoring ---------- */
  fits(i, t) { return segOf(t).number === this.g.nums[i] && ringCounts(t, this.g.level); },

  simulate(darts) {
    const g = this.g, p = g.thrower;
    const cells = g.cells.slice();
    let line = null;
    const marks = darts.map((t) => {
      if (line) return { kind: "void" };
      const i = g.nums.findIndex((n, k) => this.fits(k, t));
      if (i < 0) return { kind: g.nums.includes(segOf(t).number) && segOf(t).multiplier ? "weak" : "miss" };
      if (cells[i] !== null) return { kind: "taken", i };
      cells[i] = p;
      line = LINES.find((l) => l.every((k) => cells[k] === p)) || null;
      return { kind: "set", i };
    });
    return { cells, marks, line, full: cells.every((c) => c !== null) };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const st = this.live();
    if (st.line) play("win");
    else if ((st.marks[this.pending.indexOf(t)] || {}).kind === "set") play("heal");
  },

  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower, o = 1 - p;
    const st = this.simulate(darts);
    g.cells = st.cells;
    const set = st.marks.filter((m) => m.kind === "set").length;
    if (st.line || st.full) {
      const winner = st.line ? p : null;
      if (winner !== null) g.won[p]++;
      g.log.unshift({ p: winner === null ? p : winner, text: `Game ${g.leg}: ${winner === null ? "draw" : "won"}` });
      if (winner !== null && g.won[p] >= g.legs) {
        g.win = st.line;
        return this.finish(this.name(p) + " wins", `${this.stand(g.won)} games`);
      }
      // New game: whoever lost starts; on a draw, the other player.
      g.leg++;
      const first = winner === null ? (g.starter === 0 ? 1 : 0) : o;
      this.deal();
      g.starter = g.thrower = first;
      return this.next(`Game ${g.leg} – ${this.name(first)} starts`,
        (winner === null ? "Draw" : `${this.name(p)} has three in a row`) + ` · ${this.stand(g.won)}`,
        winner === null ? "turn" : "win");
    }
    g.thrower = o;
    this.next(this.name(o) + " to throw", `${this.name(p)}: ` + (set ? `${set} ${set === 1 ? "square" : "squares"} placed` : "nothing placed"),
      set ? "turn" : "miss");
  },

  /* ---------- Display ---------- */
  numText(n) { return n === 25 ? "Bull" : String(n); },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Game over" : g.legs > 1 ? `Game ${g.leg} · ${this.stand(g.won)}` : "";
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.won);
    const st = this.live();
    if (st.line) return "Three in a row!";
    return "Hit a free square" + ringHint(g.level);
  },

  stat(p) {
    const g = this.g;
    return { legs: g.won[p], info: `plays ${MARK[p]}` };
  },

  /* The grid: free squares show their number, taken ones the mark in the
     player's colour. Marks of the current visit are half transparent, the
     winning row lights up. */
  gridHtml() {
    const g = this.g, st = this.live();
    const fresh = new Set(st.marks.filter((m) => m.kind === "set").map((m) => m.i));
    const lit = new Set(st.line || g.win || []);
    return `<div class="tttGrid">` + g.nums.map((n, i) => {
      const o = st.cells[i];
      const cls = [o === null ? "free" : "own", fresh.has(i) ? "fresh" : "", lit.has(i) ? "lit" : ""].join(" ");
      const inner = o === null ? `<b>${this.numText(n)}</b>`
        : `${this.markSvg(o)}<small>${this.numText(n)}</small>`;
      return `<div class="${cls}" style="--pc:${o === null ? "transparent" : this.col(o)}">${inner}</div>`;
    }).join("") + `</div>`;
  },

  markSvg(p) {
    return p === 0
      ? `<svg viewBox="0 0 10 10"><path d="M2 2 8 8M8 2 2 8" stroke="var(--pc)" stroke-width="1.4" stroke-linecap="round"/></svg>`
      : `<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="3.2" fill="none" stroke="var(--pc)" stroke-width="1.4"/></svg>`;
  },

  sideHtml() { return `<tr><td class="tttWrap">${this.g.nums.length ? this.gridHtml() : ""}</td></tr>`; },

  stageHtml() {
    const g = this.g;
    if (!g.nums.length) return "";
    const head = `<div class="tttHead">` + [0, 1].map((p) =>
      `<span style="--pc:${this.col(p)}">${this.markSvg(p)}${esc(this.name(p))}<b>${g.won[p]}</b></span>`).join("") + `</div>`;
    return `<div class="tttStage">${g.legs > 1 ? head : ""}${this.gridHtml()}</div>`;
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "set") return { main: MARK[this.g.thrower], sub: `Square ${this.numText(this.g.nums[m.i])}` };
    if (m.kind === "taken") return { main: "–", sub: "already taken", cls: "dead" };
    if (m.kind === "void") return { main: "–", sub: "void", cls: "dead" };
    if (m.kind === "weak") return { main: "–", sub: "does not count", cls: "dead" };
    return { main: "–", sub: segOf(t).name ? "no free square" : "miss", cls: "dead" };
  },

  /* On the board: for free target numbers exactly the rings that count
     light up – violet with a white outline, because light grey disappeared on
     the cream beds, and violet is not a player colour with two players.
     Taken ones are fully in their owner's colour. */
  paint(layer) {
    const g = this.g, st = this.live();
    const look = { "fill-opacity": 0.62, stroke: "#ffffff", "stroke-width": 0.01 };
    g.nums.forEach((n, i) => {
      const o = st.cells[i];
      if (n === 25) {
        layer.appendChild(svg("circle", { r: o === null && g.level === "hard" ? R.bull : R.obull,
          fill: o === null ? FREE : this.col(o), "fill-opacity": 0.75, stroke: "#ffffff", "stroke-width": 0.012 }));
      } else if (o === null) ringShapes(n, g.level, FREE, look).forEach((el) => layer.appendChild(el));
      else layer.appendChild(wedge(R.obull, R.dOut, n, this.col(o)));
    });
  },
});
