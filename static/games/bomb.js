/* Bomb – in every visit there is a new bomb with three wires. Every dart
   has to hit the next wire: one half of the board, even or odd numbers, a
   particular single or double/triple – depending on the difficulty. Each
   wire has its own clock. A wrong dart (a miss too) or too late: BOOM, one
   life gone, the visit is over. All three wires cut: defused, one point.

   The wires follow fixed from g.seed and g.seq (the number of the visit),
   the clock from g.turnStart and the moment every dart remembers in onDart
   (_shape.at). That keeps simulate() pure. */
import { defineGame } from "../core/game.js";
import { ORDER, R, MARK, bedWedge, markWedge, numberWedge, segOf } from "../core/board.js";
import { esc } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const LEAD = 1500;
const WIRE_COLS = ["#ef4444", "#3b82f6", "#facc15"];
/* Halves of the board, ten numbers each. */
const HALF = {
  top: ORDER.slice(0, 5).concat(ORDER.slice(15)),
  bottom: ORDER.slice(5, 15),
  right: ORDER.slice(0, 10),
  left: ORDER.slice(10),
};
const REGIONS = [
  { id: "odd", text: "odd number", ok: (n) => n !== 25 && n % 2 === 1, nums: () => ORDER.filter((n) => n % 2) },
  { id: "even", text: "even number", ok: (n) => n !== 25 && n % 2 === 0, nums: () => ORDER.filter((n) => !(n % 2)) },
  { id: "top", text: "top half", ok: (n) => HALF.top.includes(n), nums: () => HALF.top },
  { id: "bottom", text: "bottom half", ok: (n) => HALF.bottom.includes(n), nums: () => HALF.bottom },
  { id: "left", text: "left half", ok: (n) => HALF.left.includes(n), nums: () => HALF.left },
  { id: "right", text: "right half", ok: (n) => HALF.right.includes(n), nums: () => HALF.right },
];

function rnd(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export default defineGame({
  id: "bomb",
  title: "Bomb",
  icon: "bomb",
  group: "arcade",
  players: [1, 4],
  blurb: "Three wires, three darts, one clock – defuse the bomb.",
  rules: [
    "In every visit there is a new bomb with three wires. Dart 1 has to hit wire 1, dart 2 wire 2, dart 3 wire 3.",
    "Easy: halves of the board or even/odd numbers. Medium: plus a particular single. Hard: a single and twice the double or triple of a number. What counts right now lights up on the board.",
    "Each wire has its own clock. A wrong dart, a miss or too late: BOOM – one life gone, the visit is over.",
    "All three wires cut: defused, one point.",
    "Whoever has no lives left is out. After the last round, whoever defused the most bombs wins; on a tie the remaining lives count.",
  ],
  setup: [
    { key: "level", type: "select", label: "Difficulty",
      options: [["easy", "easy"], ["medium", "medium"], ["hard", "hard"]], def: GAME.bomb.level },
    { key: "secs", type: "select", label: "Time per wire", options: [[15, "15 s"], [25, "25 s"], [40, "40 s"]], def: GAME.bomb.secs },
    { key: "lives", type: "select", label: "Lives", options: [2, 3, 5], def: GAME.bomb.lives },
    { key: "rounds", type: "select", label: "Rounds", options: [3, 5, 8], def: GAME.bomb.rounds },
  ],
  stats: [
    { key: "defused", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Bomb", kind: "list" },

  newState() {
    return { defused: this.arr(0), left: this.arr(0), round: 1, seed: 0, seq: 0, turnStart: 0, log: [] };
  },

  afterSetup() { this.g.left = this.arr(this.g.lives); },
  onStart() {
    this.g.seed = Math.floor(Math.random() * 1e9);
    this.g.turnStart = Date.now() + LEAD;
  },
  isOut(p) { return !!(this.g && this.g.left && this.g.left[p] <= 0 && this.g.phase === "play"); },

  startNote() { return `${this.g.secs} seconds per wire`; },

  /* ---------- The wires of this visit ---------- */
  wires() {
    const g = this.g;
    const r = (k) => rnd(g.seed + g.seq * 131, k);
    const num = (k) => 1 + Math.floor(r(k) * 20);
    const region = (k) => REGIONS[Math.floor(r(k) * REGIONS.length)];
    const single = (n) => ({ text: `Single ${n}`, ok: (x, m) => x === n && m === 1, beds: [[n, 1]] });
    const dt = (n) => ({ text: `Double or Triple ${n}`, ok: (x, m) => x === n && m >= 2, beds: [[n, 2], [n, 3]] });
    const reg = (R0) => ({ text: R0.text, ok: (x) => R0.ok(x), nums: R0.nums() });
    if (g.level === "hard") return [single(num(1)), dt(num(2)), dt(num(3))];
    if (g.level === "medium") return [reg(REGIONS[Math.floor(r(1) * 2)]), single(num(2)), single(num(3))];
    return [reg(region(1)), reg(region(2)), reg(region(3))];
  },

  atOf(t) { return (t._shape && t._shape.at) || Date.now(); },

  /* ---------- Scoring ----------
     Wire i has its clock from the moment wire i-1 is cut (for wire 1 from
     the start of the visit). */
  simulate(darts) {
    const g = this.g, ws = this.wires(), ms = g.secs * 1000;
    const out = { ws, marks: [], cut: 0, boom: null, from: g.turnStart };
    darts.forEach((t, i) => {
      if (out.boom || out.cut >= 3) return out.marks.push({ kind: "void" });
      const at = this.atOf(t), s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      if (at > out.from + ms) { out.boom = "too late"; return out.marks.push({ kind: "late" }); }
      if (!n || !m || !ws[out.cut].ok(n, m)) {
        out.boom = n && m ? `${s.name} was wrong` : "miss";
        return out.marks.push({ kind: "wrong" });
      }
      out.cut++;
      out.from = Math.max(out.from, at);
      out.marks.push({ kind: "cut" });
    });
    out.done = out.cut >= 3;
    out.deadline = out.from + ms;
    return out;
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    if (!t._shape) t._shape = { at: Date.now() };
    const st = this.live();
    if (st.boom) { play("hurt"); this.flash("BOOM!", st.boom, 1600); }
    else if (st.done) play("win");
  },

  /* The clock: time left in the line below the board, without rebuilding everything. */
  init() {
    setInterval(() => {
      const g = this.g;
      if (!g || g.phase !== "play") return;
      if (document.getElementById(this.id).classList.contains("hidden")) return;
      const turn = this.el("Turn");
      if (turn) turn.textContent = this.turnText();
    }, 200);
  },

  /* ---------- Visit and round ---------- */
  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    if (st.done) g.defused[p]++;
    else g.left[p] = Math.max(0, g.left[p] - 1);
    const what = st.done ? "defused" : st.boom ? `BOOM – ${st.boom}` : `BOOM – only ${st.cut} of 3 wires`;
    g.log.unshift({ p, text: `R${g.round}: ${what}` });
    g.seq++;
    g.turnStart = Date.now() + LEAD;

    const alive = this.seats().filter((q) => g.left[q] > 0);
    const lastOfRound = this.isLast(p);
    if ((this.n() > 1 && alive.length <= 1) || alive.length === 0 || (lastOfRound && g.round >= g.rounds)) {
      return this.finishGame();
    }
    if (lastOfRound) g.round++;
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw", `${this.name(p)}: ${what}`, st.done ? "win" : "hurt");
  },

  /* Is p the last one of the round? Going round in turn, the round ends before the starter. */
  isLast(p) {
    const g = this.g;
    const nxt = this.after(p);
    const order = g.order;
    return order.indexOf(nxt) <= order.indexOf(p) || nxt === p;
  },

  finishGame() {
    const g = this.g;
    const v = this.arr((p) => g.defused[p] * 100 + g.left[p]);
    const w = this.leader(v);
    this.finish(w === null ? "Draw" : this.name(w) + " wins",
      this.seats().map((p) => `${this.name(p)} ${g.defused[p]}× defused`).join(" · "));
  },

  /* ---------- Display ---------- */
  phaseText() {
    const g = this.g;
    if (g.phase === "done") return "Game over";
    const st = this.live();
    return `Round ${g.round} / ${g.rounds} · Wire ${Math.min(3, st.cut + 1)} of 3`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "";
    const st = this.live();
    if (st.done) return "Defused!";
    if (st.boom) return `BOOM – ${st.boom}`;
    const left = Math.ceil((st.deadline - Date.now()) / 1000);
    const w = st.ws[st.cut].text;
    return w.charAt(0).toUpperCase() + w.slice(1) + " · " +
      (left > g.secs ? "get ready" : left > 0 ? `${left} s` : "Time's up");
  },

  stat(p) {
    const g = this.g;
    return { defused: g.defused[p], info: g.left[p] > 0 ? `${"❤".repeat(g.left[p])}` : "out" };
  },

  /* The three wires, cut ones struck through, below them the log. */
  sideHtml() {
    const g = this.g;
    const st = g.phase === "play" ? this.live() : null;
    const wires = st ? st.ws.map((w, i) => {
      const state = i < st.cut ? "cut" : st.boom && i === st.cut ? "boom" : i === st.cut ? "now" : "";
      return `<li class="wire ${state}"><b style="background:${WIRE_COLS[i]}"></b>` +
        `${esc(w.text)}${state === "cut" ? " ✂" : state === "boom" ? " 💥" : ""}</li>`;
    }).join("") : "";
    return wires + g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "cut") return { main: "✂", sub: `Wire ${i + 1}` };
    if (m.kind === "late") return { main: "💥", sub: "too late", cls: "dead" };
    if (m.kind === "wrong") return { main: "💥", sub: "wrong", cls: "dead" };
    return { main: "–", sub: "void", cls: "dead" };
  },

  /* What counts for the next wire lights up in its colour. */
  paint(layer) {
    const st = this.live();
    if (st.boom || st.done) return;
    const w = st.ws[st.cut], col = WIRE_COLS[st.cut];
    if (w.nums) w.nums.forEach((n) => layer.appendChild(markWedge(n, col, 0.55)));
    if (w.beds) w.beds.forEach(([n, m]) => bedWedge(n, m, col, { "fill-opacity": 0.7, ...MARK })
      .forEach((el) => layer.appendChild(el)));
  },
});
