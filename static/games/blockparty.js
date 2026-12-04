/* Block Party – falling blocks with three darts.
   Above each player's own grid (10 wide, 15 high) the block changes shape in
   time with GAME.blockparty.cycleMs. Dart 1 holds the shape, wherever it
   lands; after that the rotation changes, and dart 2 holds it. Dart 3
   decides the column: 1–10 from left to right, 11–20 the same (11 as 1).
   Bull puts the block in the best spot, a miss lets it fall somewhere.
   Full rows disappear and send the next player one garbage row each from
   below. Whoever hits the top is out.

   Time in the game: which shape or rotation a dart holds depends on the
   moment it lands. onDart remembers that on the dart itself (_shape – the
   base keeps the field even when dragging, see place() in core/game.js).
   Everything else is pure: simulate() works it out from this.g and the darts,
   and it is only committed in onTurnEnd. Randomness (column on a miss, gap
   in the garbage row) comes from a counter in this.g – so the same darts
   always give the same result. */
import { defineGame } from "../core/game.js";
import { ORDER, R, boardTag, pt, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME } from "../config.js";
import { esc } from "../core/dom.js";

const W = 10;
const H = 15;
const GARBAGE = "G";

/* The seven blocks with all rotations (rows from top to bottom). */
const PIECES = {
  I: { col: "#22d3ee", shapes: [[[1, 1, 1, 1]], [[1], [1], [1], [1]]] },
  O: { col: "#facc15", shapes: [[[1, 1], [1, 1]]] },
  T: { col: "#a855f7", shapes: [[[0, 1, 0], [1, 1, 1]], [[1, 0], [1, 1], [1, 0]], [[1, 1, 1], [0, 1, 0]], [[0, 1], [1, 1], [0, 1]]] },
  S: { col: "#22c55e", shapes: [[[0, 1, 1], [1, 1, 0]], [[1, 0], [1, 1], [0, 1]]] },
  Z: { col: "#ef4444", shapes: [[[1, 1, 0], [0, 1, 1]], [[0, 1], [1, 1], [1, 0]]] },
  J: { col: "#3b82f6", shapes: [[[1, 0, 0], [1, 1, 1]], [[1, 1], [1, 0], [1, 0]], [[1, 1, 1], [0, 0, 1]], [[0, 1], [0, 1], [1, 1]]] },
  L: { col: "#f97316", shapes: [[[0, 0, 1], [1, 1, 1]], [[1, 0], [1, 0], [1, 1]], [[1, 1, 1], [1, 0, 0]], [[1, 1], [0, 1], [0, 1]]] },
};
const TYPES = Object.keys(PIECES);
const GARBAGE_COL = "#5b6275";

/* Small, fixed randomness: same input, same number (0 <= x < 1). */
function rnd(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const emptyGrid = () => Array.from({ length: H }, () => Array(W).fill(null));
const cloneGrid = (g) => g.map((r) => r.slice());

/* Does the shape fit at (x, y)? */
function fits(grid, shape, x, y) {
  return shape.every((row, dy) => row.every((v, dx) => !v ||
    (y + dy < H && x + dx >= 0 && x + dx < W && grid[y + dy][x + dx] === null)));
}

/* How far does the shape fall in column x? -1 = does not even fit in at the top. */
function dropRow(grid, shape, x) {
  if (!fits(grid, shape, x, 0)) return -1;
  let y = 0;
  while (fits(grid, shape, x, y + 1)) y++;
  return y;
}

/* Place the shape, clear full rows. Returns the new grid and the number of
   cleared rows, or null if the block hits the top. */
function place(grid, type, rot, x) {
  const shape = PIECES[type].shapes[rot];
  const y = dropRow(grid, shape, x);
  if (y < 0) return null;
  const out = cloneGrid(grid);
  shape.forEach((row, dy) => row.forEach((v, dx) => { if (v) out[y + dy][x + dx] = type; }));
  const kept = out.filter((row) => row.some((c) => c === null));
  const lines = H - kept.length;
  while (kept.length < H) kept.unshift(Array(W).fill(null));
  return { grid: kept, lines, x, y };
}

/* The best spot for a block (Bull): as many rows as possible,
   then as low as possible, then as few holes underneath as possible. */
function bestPlace(grid, type) {
  let best = null;
  PIECES[type].shapes.forEach((shape, rot) => {
    for (let x = 0; x + shape[0].length <= W; x++) {
      const r = place(grid, type, rot, x);
      if (!r) continue;
      let holes = 0, height = 0;
      for (let c = 0; c < W; c++) {
        let seen = false;
        for (let y = 0; y < H; y++) {
          if (r.grid[y][c] !== null) { if (!seen) height = Math.max(height, H - y); seen = true; }
          else if (seen) holes++;
        }
      }
      const score = r.lines * 100 - holes * 8 - height * 2;
      if (!best || score > best.score) best = { score, rot, x };
    }
  });
  return best;
}

/* Column (0..W-1) for a number: 1–10 and 11–20 each from left to right,
   stretched to the width of the block – 1 is far left, 10 far right. */
const slotOf = (n) => (n > 10 ? n - 10 : n) - 1;
const xFor = (n, width) => Math.round((slotOf(n) / 9) * (W - width));

export default defineGame({
  id: "blockparty",
  title: "Block Party",
  icon: "blocks",
  group: "arcade",
  players: [1, 4],
  blurb: "Falling blocks: shape, rotation and column with three darts.",
  rules: [
    "Everyone has their own grid, 10 wide and 15 high. Above the grid the block changes its shape every few seconds.",
    "Dart 1 holds the shape that is showing right now – wherever it lands. After that the rotation changes, and dart 2 holds it.",
    "Dart 3 decides the column: 1 is far left, 10 far right; 11–20 the same (11 as 1, 20 as 10). The tags on the board show it.",
    "Bull with dart 3 puts the block in the best spot automatically. A miss lets it fall in a random spot.",
    "Full rows disappear. Each one sends the next player a garbage row with one gap into the grid from below.",
    "Whoever hits the top – the block no longer fits in, or garbage pushes the grid over the edge – is out.",
    "If the board is cleared before the third dart, no block falls.",
    "With several players, the last one left wins. Alone, the rows count until the grid is full.",
  ],
  setup: [
    { key: "cycleMs", type: "select", label: "Block change",
      options: [[1500, "fast – 1.5 s"], [2500, "normal – 2.5 s"], [4000, "relaxed – 4 s"]],
      def: GAME.blockparty.cycleMs },
  ],
  // No big number: the grid needs the height of the card itself.
  stats: [
    { key: "info", kind: "small" },
    { key: "grid", kind: "nums" },
  ],
  side: { title: "Log", kind: "list" },
  stage: { first: true },

  newState() {
    return { grids: this.arr(() => emptyGrid()), lines: this.arr(0), out: this.arr(false),
      seq: 0, log: [] };
  },

  isOut(p) { return !!(this.g && this.g.out && this.g.out[p]); },

  startNote() { return "Dart 1 holds the shape, dart 2 the rotation, dart 3 drops it"; },

  /* The clock runs in the browser: refresh the display every cycleMs while
     shape or rotation are still changing. */
  init() {
    setInterval(() => {
      const g = this.g;
      if (!g || g.phase !== "play" || this.pending.length >= 2) return;
      if (document.getElementById(this.id).classList.contains("hidden")) return;
      this.render();
    }, 250);
  },

  /* What is showing above the grid right now: before dart 1 the shape
     changes, after it the rotation. */
  tick() { return Math.floor(Date.now() / (this.g.cycleMs || GAME.blockparty.cycleMs)); },
  showing(darts) {
    const k = this.tick();
    const type = darts[0] ? this.typeOf(darts[0]) : TYPES[k % TYPES.length];
    const n = PIECES[type].shapes.length;
    const rot = darts[1] ? this.rotOf(darts[1], type) : darts[0] ? k % n : 0;
    return { type, rot };
  },
  typeOf(t) { return (t._shape && TYPES.includes(t._shape.type)) ? t._shape.type : TYPES[0]; },
  rotOf(t, type) { return ((t._shape && t._shape.rot) || 0) % PIECES[type].shapes.length; },

  /* Hold the moment: dart 1 the shape, dart 2 the rotation. */
  onDart(t) {
    const i = this.pending.indexOf(t);
    if (i === 0 && !t._shape) t._shape = { type: this.showing([]).type };
    if (i === 1 && !t._shape) t._shape = { rot: this.showing(this.pending.slice(0, 1)).rot };
    if (i <= 1) { play("heal"); this.render(); }
  },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const g = this.g, p = g.thrower;
    const st = { grids: g.grids.map(cloneGrid), lines: g.lines.slice(), out: g.out.slice(),
      drop: null, sent: 0, to: null, how: "" };
    if (darts.length < 3) return st;
    const type = this.typeOf(darts[0]);
    let rot = this.rotOf(darts[1], type);
    const s = segOf(darts[2]), n = s.number || 0;
    let x;
    if (n === 25) {
      const b = bestPlace(st.grids[p], type);
      if (b) { rot = b.rot; x = b.x; }
      st.how = "Bull: best spot";
    }
    const width = PIECES[type].shapes[rot][0].length;
    if (x === undefined) {
      if (n >= 1 && n <= 20 && s.multiplier) { x = xFor(n, width); st.how = `column ${slotOf(n) + 1}`; }
      else { x = Math.floor(rnd(g.seq, 1) * (W - width + 1)); st.how = "miss – falls anywhere"; }
    }
    const r = place(st.grids[p], type, rot, x);
    if (!r) {
      st.out[p] = true;
      st.how += " – hit the top";
      st.drop = { type, rot, x, y: -1 };
      return st;
    }
    st.grids[p] = r.grid;
    st.lines[p] += r.lines;
    st.drop = { type, rot, x, y: r.y, lines: r.lines };
    // Garbage for the next player still in the game
    if (r.lines && this.n() > 1) {
      const to = this.after(p);
      if (to !== p) {
        const grid = st.grids[to];
        for (let i = 0; i < r.lines; i++) {
          const top = grid.shift();
          if (top.some((c) => c !== null)) st.out[to] = true;
          const row = Array(W).fill(GARBAGE);
          row[Math.floor(rnd(g.seq, 10 + i) * W)] = null;
          grid.push(row);
        }
        st.sent = r.lines;
        st.to = to;
      }
    }
    return st;
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  /* ---------- Visit ---------- */
  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    Object.assign(g, { grids: st.grids, lines: st.lines, out: st.out });
    g.seq++;
    const what = !st.drop ? "no block (board cleared before dart 3)"
      : st.drop.y < 0 ? "hit the top – out"
      : `${st.drop.type} · ${st.how}` + (st.drop.lines ? ` · ${st.drop.lines} ${st.drop.lines === 1 ? "row" : "rows"}` : "");
    g.log.unshift({ p, text: what + (st.sent ? ` · ${st.sent} garbage to ${this.name(st.to)}` : "") });

    const alive = this.active();
    if (this.n() === 1 && g.out[0]) return this.finish("Grid full", `${g.lines[0]} rows cleared`);
    if (this.n() > 1 && alive.length <= 1) {
      const w = alive[0];
      return w === undefined ? this.finish("Draw", "All out")
        : this.finish(this.name(w) + " wins", `Last one left · ${g.lines[w]} rows`);
    }
    g.thrower = this.after(p);
    const sub = `${this.name(p)}: ${what}` +
      (st.sent ? ` · ${this.name(st.to)} gets ${st.sent} garbage` : "") +
      (st.to !== null && g.out[st.to] ? ` – ${this.name(st.to)} is out` : "");
    this.next(this.name(g.thrower) + " to throw", sub,
      st.drop && st.drop.lines ? "win" : st.drop && st.drop.y >= 0 ? "turn" : "hurt");
  },

  /* ---------- Display ---------- */
  phaseText() { return this.g.phase === "done" ? "Decided" : ""; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.n() === 1 ? `${g.lines[0]} rows`
      : this.winnerText(this.arr((p) => (g.out[p] ? 0 : 1)));
    const k = this.pending.length;
    const { type } = this.showing(this.pending);
    return k === 0 ? `Dart 1 holds the shape (${type})`
      : k === 1 ? "Dart 2 holds the rotation"
      : k === 2 ? "Dart 3: column 1–10 or Bull" : this.live().how;
  },

  stat(p) {
    const st = this.live();
    const lines = st.lines[p];
    return {
      info: `${lines} ${lines === 1 ? "row" : "rows"}` + (st.out[p] ? " · out" : ""),
      // The grids are already large in the middle - on the card they would be shown twice.
      grid: this.swapped() ? "" : this.gridHtml(p, st),
    };
  },

  /* A player's grid. Whoever is throwing sees the block at the top that is
     changing right now (or is held); after dart 3 it lies half transparent
     where it lands. */
  gridHtml(p, st) {
    const g = this.g;
    const grid = st.grids[p].map((r) => r.slice());
    const ghost = new Set();
    const mine = g.phase === "play" && p === g.thrower;
    if (mine && st.drop && st.drop.y >= 0) {
      PIECES[st.drop.type].shapes[st.drop.rot].forEach((row, dy) => row.forEach((v, dx) => {
        if (v) ghost.add((st.drop.y + dy) + ":" + (st.drop.x + dx));
      }));
    }
    // Always four rows high, so the grid below does not jump when the block
    // changes or disappears after dart 3.
    let top = "";
    if (mine || this.swapped()) {
      const show = mine && this.pending.length < 3 ? this.showing(this.pending) : null;
      const shape = show ? PIECES[show.type].shapes[show.rot] : [];
      const rows = Array.from({ length: 4 - shape.length }, () => []).concat(shape);
      const x0 = Math.floor((W - (shape[0] || []).length) / 2);
      top = `<div class="bpNext">` + rows.map((row) => `<div class="bpRow">` +
        Array.from({ length: W }, (_, x) => {
          const on = x >= x0 && row[x - x0];
          return `<i${on ? ` style="background:${PIECES[show.type].col}"` : ""}></i>`;
        }).join("") + `</div>`).join("") + `</div>`;
    }
    const cells = grid.map((row, y) => `<div class="bpRow">` + row.map((c, x) => {
      const k = y + ":" + x;
      if (ghost.has(k)) return `<i class="fresh" style="background:${PIECES[st.drop.type].col}"></i>`;
      if (c === null) return "<i></i>";
      return `<i style="background:${c === GARBAGE ? GARBAGE_COL : PIECES[c].col}"></i>`;
    }).join("") + `</div>`).join("");
    // Below the thrower's grid: which number is which column (dart 3).
    const cols = mine && this.swapped() ? `<div class="bpRow bpCols">` +
      Array.from({ length: W }, (_, x) => `<i>${x + 1}</i>`).join("") + `</div><p class="bpHint">11–20 as 1–10 · Bull: best spot</p>` : "";
    return `<div class="bpGrid${st.out[p] ? " out" : ""}">${top}<div class="bpField">${cells}</div>${cols}</div>`;
  },

  /* Large in the middle: at the top the three steps of the visit, below them
     all grids side by side, the thrower's highlighted. */
  stageHtml() {
    const g = this.g, st = this.live(), k = this.pending.length;
    const play = g.phase === "play";
    const step = (i, label, val) => `<div class="bpStep${play && k === i ? " now" : k > i ? " done" : ""}">` +
      `<b>${i + 1}</b><span>${label}</span><em>${val || ""}</em></div>`;
    const t0 = this.pending[0], t1 = this.pending[1];
    const steps = `<div class="bpSteps">` +
      step(0, "Shape", t0 ? this.typeOf(t0) : "") +
      step(1, "Rotation", t1 ? `${this.rotOf(t1, this.typeOf(t0)) * 90}°` : "") +
      step(2, "Column", st.drop ? (st.drop.y < 0 ? "✕" : `${st.drop.x + 1}`) : "") + `</div>`;
    const boards = this.seats().map((p) => `<div class="bpPlayer${play && p === g.thrower ? " active" : ""}${st.out[p] ? " out" : ""}" style="--pc:${this.col(p)}">` +
      `<div class="bpName"><b>${esc(this.name(p))}</b><span>${st.lines[p]} ${st.lines[p] === 1 ? "row" : "rows"}</span></div>` +
      this.gridHtml(p, st) + `</div>`).join("");
    return `<div class="bpStage">${steps}<div class="bpBoards">${boards}</div></div>`;
  },

  sideHtml() {
    return this.g.log.slice(0, 12).map((l) => this.li(l.p, l.text)).join("");
  },

  box(t, i) {
    if (i === 0) return { main: this.typeOf(t), sub: "Shape" };
    if (i === 1) return { main: `${this.rotOf(t, this.typeOf(this.pending[0])) * 90}°`, sub: "Rotation" };
    const st = this.live();
    if (!st.drop) return { main: "–" };
    return { main: st.drop.y < 0 ? "✕" : `Col. ${st.drop.x + 1}`, sub: segOf(t).name || "",
      cls: st.drop.y < 0 ? "dead" : "" };
  },

  /* Before dart 3: its column on every number, a star in the Bull. */
  paint(layer) {
    if (this.pending.length !== 2) return;
    ORDER.forEach((n, i) => boardTag(layer, pt((R.tOut + R.dIn) / 2, i * 18), slotOf(n) + 1));
    boardTag(layer, [0, 0], "★");
  },

});
