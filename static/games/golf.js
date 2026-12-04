/* Darts Golf – 18 holes for two players.
   Hole N has target number N. Three darts per hole, the best one counts:
   Triple = 1 (hole-in-one), Double = 2, inner Single = 3, outer Single = 4.
   Three hits in the same bed take one point off (3x Triple = 0).
   No hit on the target number = 7 points. The lowest total wins. */
import { defineGame, OTHER } from "../core/game.js";
import { R, nameOf, numberWedge, segOf } from "../core/board.js";
import { GAME, UI } from "../config.js";
import { esc } from "../core/dom.js";

const C = GAME.golf;

export default defineGame({
  id: "golf",
  title: "Darts Golf",
  icon: "flag",
  group: "classic",
  blurb: "18 holes: hole N is number N. Fewest points at the end wins.",
  rules: [
    "18 holes (or 9): hole N has target number N, up to three darts per hole.",
    "The best dart counts: Triple = 1 (hole-in-one), Double = 2, inner Single = 3, outer Single = 4.",
    "Hat-trick: all three darts in the same bed of the target number take one point off – 3x Triple = 0.",
    "Target missed or wrong number (Bull included): 7 points for the hole.",
    "Whoever played the previous hole better tees off on the next one.",
    "The lowest total wins.",
  ],
  setup: [{ key: "holes", type: "select", label: "Holes", options: [9, 18], def: C.holes }],
  stats: [{ key: "total", kind: "big" }, { key: "info", kind: "small" }],
  side: { title: "Scorecard", kind: "table", cls: "golfcard" },

  newState() { return { hole: 1, total: [0, 0], cards: [[], []] }; },

  startNote() { return "Hole 1 · target is the 1"; },

  /* ---------- Scoring ----------
     Only the target number counts; the bed decides the points. */
  valueOf(t) {
    const s = segOf(t);
    if ((s.number || 0) !== this.g.hole) return null;      // wrong number or a miss
    if ((s.multiplier || 0) === 3) return 1;               // hole-in-one
    if ((s.multiplier || 0) === 2) return 2;
    return s.bed === "SingleOuter" ? 4 : 3;
  },

  // Result of the current visit: best dart, plus hat-trick bonus if any
  evalHole(darts) {
    const hits = darts.map((t) => this.valueOf(t)).filter((v) => v !== null);
    let score = hits.length ? Math.min(...hits) : C.miss;
    const beds = darts.map((t) => (this.valueOf(t) === null ? null : segOf(t).bed));
    const hat = darts.length === UI.dartsPerTurn && beds[0] && beds.every((b) => b === beds[0]);
    if (hat) score = Math.max(0, score - 1);
    return { score, hat, miss: !hits.length };
  },

  holeText(e) {
    const g = this.g;
    return e.hat ? `Hat-trick – one point off · Hole ${g.hole}: ${e.score}`
      : e.miss ? `Target ${g.hole} missed · ${C.miss} points`
      : `Hole ${g.hole}: ${e.score} ${e.score === 1 ? "(hole-in-one!)" : "points"}`;
  },

  onTurn(darts) {
    const g = this.g;
    const e = this.evalHole(darts);
    g.cards[g.thrower][g.hole - 1] = e.score;
    g.total[g.thrower] += e.score;
    g.lastText = this.holeText(e);
    return { main: this.name(g.thrower) + (e.score === 0 ? " – perfect!" : ""),
             sub: g.lastText, cue: e.score <= 1 ? "win" : "turn" };
  },

  onRound() {
    const g = this.g;
    const a = g.cards[0][g.hole - 1], b = g.cards[1][g.hole - 1];
    g.starter = a === b ? g.starter : (a < b ? 0 : 1);     // better hole tees off
    g.thrower = g.starter;

    if (g.hole >= g.holes) {
      const w = this.leader(g.total, "low");
      return this.finish(w === null ? "Draw" : this.name(w) + " wins",
        `${g.total[0]} : ${g.total[1]} points after ${g.holes} holes`);
    }
    g.hole++;
    this.next(g.lastText.split(" · ")[0] + ` · ${a} : ${b}`,
      `Hole ${g.hole} · target is the ${g.hole} · ${this.name(g.starter)} tees off`);
  },

  /* ---------- Display ---------- */
  paint(layer) {
    const g = this.g;
    const w = numberWedge(g.hole, R.obull, R.dOut, "#ffffff", 0.22);
    if (!w) return;
    layer.appendChild(w);
    [[R.tIn, R.tOut], [R.dIn, R.dOut]].forEach(([r0, r1]) =>
      layer.appendChild(numberWedge(g.hole, r0, r1, UI.accent, 0.55)));
  },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Round over" : `Hole ${g.hole} / ${g.holes} · target ${g.hole}`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.total, "low");
    const e = this.evalHole(this.pending);
    return `${this.name(g.thrower)} to throw (${this.pending.length} / ${UI.dartsPerTurn} darts)` +
      (this.pending.length ? ` · currently ${e.score}` : "");
  },

  stat(p) {
    const g = this.g;
    const played = g.cards[p].filter((v) => v !== undefined).length;
    return { total: g.total[p], info: this.isBull() ? "–" : `${played} of ${g.holes} holes` };
  },

  /* Scorecard: the holes are listed top to bottom, one block per nine.
     That keeps every cell large enough to read instead of squeezing 18 columns. */
  shortName(p) { return this.name(p).trim().split(/\s+/)[0].slice(0, 7); },

  cardCell(p, i, extra) {
    const v = this.g.cards[p][i];
    const cls = v === undefined ? "open" : v === 0 ? "ace" : v === 1 ? "hio" : v >= C.miss ? "bad" : "";
    return `<td class="v ${cls}${extra}">${v === undefined ? "·" : v}</td>`;
  },

  /* One hole row: number + value per player. The current hole sits on a highlight band. */
  holeRow(i) {
    const g = this.g;
    if (i >= g.holes) return `<td class="pad"></td><td class="pad"></td><td class="pad"></td>`;
    const now = g.phase !== "done" && i === g.hole - 1 ? " now" : "";
    return `<td class="h${now}">${i + 1}</td>` +
           this.cardCell(0, i, now) +
           this.cardCell(1, i, now + (now ? " nowEnd" : ""));
  },

  sumOf(p, from, to) {
    return this.g.cards[p].slice(from, to).reduce((a, v) => a + (v || 0), 0);
  },

  sideHtml() {
    const g = this.g, split = g.holes > 9;
    const rows = split ? Math.ceil(g.holes / 2) : g.holes;
    const gap = split ? `<td class="gap"></td>` : "";
    const head = (label) => `<th class="h">${esc(label)}</th>` +
      `<th class="n p0">${esc(this.shortName(0))}</th>` +
      `<th class="n p1">${esc(this.shortName(1))}</th>`;

    let html = `<tr>${head("Hole")}${split ? `<th class="gap"></th>${head("Hole")}` : ""}</tr>`;
    for (let i = 0; i < rows; i++) {
      html += `<tr>${this.holeRow(i)}` +
              (split ? gap + this.holeRow(rows + i) : "") + `</tr>`;
    }
    /* Footer: the front nine total on the left, the overall total on the right. */
    const sumRow = (label, from, to, cls) =>
      `<td class="h ${cls}">${label}</td>` +
      `<td class="v ${cls}">${this.sumOf(0, from, to)}</td>` +
      `<td class="v ${cls}">${this.sumOf(1, from, to)}</td>`;
    html += `<tr class="tot">` + sumRow(split ? "Out" : "Σ", 0, rows, "sum") +
      (split ? gap + sumRow("Tot.", 0, g.holes, "sum tot") : "") + `</tr>`;
    return html;
  },

  box(t) {
    const v = this.valueOf(t), nm = nameOf(t);
    if (v === null) return { main: "–", sub: nm + " · miss", cls: "dead" };
    return { main: v, sub: nm + (v === 1 ? " · hole-in-one" : "") };
  },
});
