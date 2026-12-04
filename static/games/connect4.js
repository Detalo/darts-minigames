/* Four in a Row – every dart drops a disc into one of seven columns.
   The number decides the column, the ring does not matter: (number - 1) % 7 + 1,
   so 1/8/15 -> column 1 ... 7/14 -> column 7; the Bull also belongs to
   column 7, so every column has three targets. The disc falls to the bottom.
   Whoever has four in a row first (horizontal, vertical, diagonal) wins
   at once – the remaining darts of the visit are void.

   As in Call Shot and Tower Defence: nothing is written into this.g during
   the visit. simulate(darts) works out the position from this.g.cols and the
   darts; the display and the dart boxes read through it, and it is only
   committed in onTurnEnd. That way manually placed and dragged darts just work. */
import { defineGame } from "../core/game.js";
import { ORDER, R, RING_RULE, ringCounts, ringDim, ringHint, ringSetup, ringShapes, boardTag, markWedge, numberWedge, pt, segOf } from "../core/board.js";
import { GAME } from "../config.js";
import { svg } from "../core/dom.js";
import { play } from "../core/sound.js";

const COLS = 7;
const ROWS = 6;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];

/* Column (0..6) of a throw, or null for a miss. */
function colOf(t) {
  const s = segOf(t), n = s.number || 0;
  if (!n || !s.multiplier) return null;
  return n === 25 ? COLS - 1 : (n - 1) % COLS;
}

/* All numbers of a column – for the rules text and the marking on the board. */
const numbersOf = (c) => ORDER.filter((n) => (n - 1) % COLS === c).sort((a, b) => a - b);

/* Four in a row through (c, r)? Returns the discs of the line, or null. */
function lineAt(cols, c, r) {
  const p = cols[c][r];
  const at = (x, y) => (x >= 0 && x < COLS && y >= 0 && y < ROWS ? cols[x][y] : undefined);
  for (const [dx, dy] of DIRS) {
    const cells = [[c, r]];
    for (const s of [1, -1]) {
      let x = c + dx * s, y = r + dy * s;
      while (at(x, y) === p) { cells.push([x, y]); x += dx * s; y += dy * s; }
    }
    if (cells.length >= 4) return cells;
  }
  return null;
}

export default defineGame({
  id: "connect4",
  title: "Four in a Row",
  icon: "grid4",
  group: "table",
  players: [2, 4],
  blurb: "Every dart drops a disc – four in a row wins.",
  rules: [
    "The grid has 7 columns and 6 rows. Every dart drops a disc into a column, and the disc falls to the bottom.",
    "The number decides the column: " +
      Array.from({ length: COLS }, (_, c) => `column ${c + 1} = ${numbersOf(c).join("/")}${c === COLS - 1 ? "/Bull" : ""}`).join(", ") + ".",
    "The small tags on the board show which number belongs to which column.",
    RING_RULE.replace("What counts lights up on the board.", "What does not count is dimmed on the board."),
    "If a column is full, the dart is void. A throw that misses the board is lost as well.",
    "Whoever has four discs in a row first – horizontal, vertical or diagonal – wins at once; the remaining darts of the visit are void.",
    "If the grid is full and nobody has four in a row, it is a draw.",
    "Three darts per visit, played in turn in the order of the bull-off.",
  ],
  // No values on the cards: everything important is in the grid.
  stats: [],
  setup: [ringSetup(GAME.connect4.level)],
  side: { title: "Grid", kind: "table", cls: "c4grid" },
  stage: { first: true },

  newState() { return { cols: Array.from({ length: COLS }, () => []), win: null, log: [] }; },

  startNote() { return "Every dart drops a disc"; },

  /* ---------- Scoring ----------
     Pure: from this.g.cols and the darts. marks[i] describes dart i:
     kind "drop" (disc placed, col/row), "full" (column full), "miss",
     "void" (thrown after the win). */
  simulate(darts) {
    const g = this.g, p = g.thrower;
    const cols = g.cols.map((c) => c.slice());
    const out = { cols, marks: [], win: null };
    darts.forEach((t) => {
      if (out.win) return out.marks.push({ kind: "void" });
      const c = colOf(t);
      if (c === null) return out.marks.push({ kind: "miss" });
      if (!ringCounts(t, g.level)) return out.marks.push({ kind: "weak" });
      if (cols[c].length >= ROWS) return out.marks.push({ kind: "full", col: c });
      cols[c].push(p);
      const r = cols[c].length - 1;
      out.marks.push({ kind: "drop", col: c, row: r });
      const line = lineAt(cols, c, r);
      if (line) out.win = { p, cells: line };
    });
    out.full = cols.every((c) => c.length >= ROWS);
    return out;
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart() {
    if (this.live().win) play("win");
  },

  /* ---------- Visit ---------- */
  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    g.cols = st.cols;
    const placed = st.marks.filter((m) => m.kind === "drop").map((m) => m.col + 1);
    g.log.unshift({ p, cols: placed });
    if (st.win) {
      g.win = st.win;
      return this.finish(this.name(p) + " wins", "Four in a row");
    }
    if (st.full) return this.finish("Draw", "The grid is full");
    g.thrower = this.after(p);
    const lost = darts.length - placed.length;
    this.next(this.name(g.thrower) + " to throw",
      `${this.name(p)}: ` + (placed.length ? `column ${placed.join(", ")}` : "no disc") +
      (lost ? ` · ${lost} void` : ""), placed.length ? "turn" : "miss");
  },

  /* ---------- Display ---------- */
  phaseText() {
    const left = COLS * ROWS - this.live().cols.reduce((s, c) => s + c.length, 0);
    return this.g.phase === "done" ? "Decided" : `${left} spaces free`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return g.win ? `Winner: ${this.name(g.win.p)}` : "Draw";
    const st = this.live();
    if (st.win) return "Four in a row!";
    const drops = st.marks.filter((m) => m.kind === "drop");
    return drops.length ? `Column ${drops.map((m) => m.col + 1).join(", ")}` : "Throw into a column" + ringHint(g.level);
  },

  /* The grid as a table: the column numbers at the top, below them the rows
     from top to bottom. Discs of the current visit are half transparent, the
     winning line lights up.

     A disc that is new in the grid falls in from the top once. Which ones have
     already fallen is remembered in _fallen (display only, not in the game
     state): sideHtml runs on every redraw, and without it every disc would
     fall again and again. If a disc disappears (undo, dart dragged), it falls
     again the next time. */
  sideHtml() {
    const g = this.g, st = this.live();
    const fresh = new Set(st.marks.filter((m) => m.kind === "drop").map((m) => m.col + ":" + m.row));
    // The hole always stays, the disc lies on top of it - otherwise it would
    // be missing while the disc is still falling.
    const win = st.win || g.win;
    const lit = new Set(win ? win.cells.map(([c, r]) => c + ":" + r) : []);
    const before = this._fallen || new Set();
    const now = new Set();
    // Header: column number and below it, which numbers throw into this column.
    const head = "<tr>" + Array.from({ length: COLS }, (_, c) =>
      `<th>${c + 1}<small>${numbersOf(c).join(" ")}${c === COLS - 1 ? " B" : ""}</small></th>`).join("") + "</tr>";
    let body = "";
    for (let r = ROWS - 1; r >= 0; r--) {
      body += "<tr>" + Array.from({ length: COLS }, (_, c) => {
        const p = st.cols[c][r];
        if (p === undefined) return "<td><i></i></td>";
        const k = c + ":" + r;
        const id = k + ":" + p;
        now.add(id);
        const cls = ["chip", fresh.has(k) ? "fresh" : "", lit.has(k) ? "lit" : "",
          before.has(id) ? "" : "drop"].filter(Boolean).join(" ");
        return `<td><i></i><i class="${cls}" style="background:${this.col(p)};--fall:${ROWS - r}"></i></td>`;
      }).join("") + "</tr>";
    }
    this._fallen = now;
    return head + body;
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "miss") return { main: "–", sub: "miss", cls: "dead" };
    if (m.kind === "weak") return { main: "–", sub: "does not count", cls: "dead" };
    if (m.kind === "void") return { main: "–", sub: "void", cls: "dead" };
    if (m.kind === "full") return { main: "–", sub: `column ${m.col + 1} full`, cls: "dead" };
    return { main: `Col. ${m.col + 1}`, sub: segOf(t).name };
  },

  /* On the board: full columns covered in black (blue would get lost among
     the player colours), the column of every placed disc in the player colour,
     and a tag on every number with its column. */
  paint(layer) {
    const st = this.live();
    ringDim(this.g.level).forEach((el) => layer.appendChild(el));
    for (let c = 0; c < COLS; c++) {
      if (st.cols[c].length < ROWS) continue;
      numbersOf(c).forEach((n) => layer.appendChild(numberWedge(n, R.obull, R.dOut, "#05070a", 0.78)));
      if (c === COLS - 1) layer.appendChild(svg("circle", { r: R.obull, fill: "#05070a", opacity: 0.78 }));
    }
    const p = this.g.thrower;
    new Set(st.marks.filter((m) => m.kind === "drop").map((m) => m.col)).forEach((c) => {
      numbersOf(c).forEach((n) => layer.appendChild(markWedge(n, this.col(p), 0.5)));
    });
    // The column tags only when the board is large - otherwise the numbers are
    // in the header of the grid, and on the small board they would be noise.
    if (this.swapped()) return;
    ORDER.forEach((n, i) => boardTag(layer, pt((R.tOut + R.dIn) / 2, i * 18), (n - 1) % COLS + 1));
    boardTag(layer, [0, 0], COLS);
  },

});
