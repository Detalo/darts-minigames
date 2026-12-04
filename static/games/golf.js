/* Darts Golf – 18 holes for up to four players.
   Hole N has target number N. Three darts per hole, the best one counts:
   Triple = 1 (hole-in-one), Double = 2, inner Single = 3, outer Single = 4.
   Three hits in the same bed take one point off (3x Triple = 0).
   No hit on the target number = 7 points. The lowest total wins.
   Whoever played the previous hole best tees off on the next one, then play
   goes round in order. */
import { defineGame } from "../core/game.js";
import { R, markWedge, nameOf, numberWedge, segOf } from "../core/board.js";
import { GAME, UI } from "../config.js";
import { esc } from "../core/dom.js";

const C = GAME.golf;

export default defineGame({
  id: "golf",
  title: "Darts Golf",
  icon: "flag",
  group: "classic",
  players: [1, 4],
  blurb: "18 holes, hole N is number N – fewest points wins.",
  rules: [
    "18 holes (or 9): hole N has target number N, up to three darts per hole.",
    "The best dart counts: Triple = 1 (hole-in-one), Double = 2, inner Single = 3, outer Single = 4.",
    "Hat-trick: all three darts in the same bed of the target number take one point off – 3x Triple = 0.",
    "Target missed or wrong number (Bull included): 7 points for the hole.",
    "Whoever played the previous hole best tees off on the next one, then play goes round in order. If the best score is tied, the previous starter stays.",
    "The lowest total wins.",
  ],
  setup: [{ key: "holes", type: "select", label: "Holes", options: [9, 18], def: C.holes }],
  stats: [{ key: "total", kind: "big" }, { key: "info", kind: "small" }],
  side: { title: "Scorecard", kind: "table", cls: "golfcard" },

  newState() { return { hole: 1, total: this.arr(0), cards: this.arr(() => []) }; },

  startNote() { return "Hole 1: target is the 1"; },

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

  /* Result of a hole in words: "Hole-in-one", "3 points", "7 – missed". */
  holeText(e) {
    return e.hat ? `${e.score} (hat-trick, one point off)`
      : e.miss ? `${C.miss} points – missed the ${this.g.hole}`
      : e.score === 1 ? "Hole-in-one" : `${e.score} points`;
  },

  onTurn(darts) {
    const g = this.g;
    const e = this.evalHole(darts);
    g.cards[g.thrower][g.hole - 1] = e.score;
    g.total[g.thrower] += e.score;
    g.lastText = this.holeText(e);
    return { main: `${this.name(g.thrower)}: ${g.lastText}`, cue: e.score <= 1 ? "win" : "turn" };
  },

  onRound(turns, msg) {
    const g = this.g;
    const hole = this.arr((p) => g.cards[p][g.hole - 1]);
    const best = this.leader(hole, "low");                 // best hole tees off
    this.startRound(best === null ? g.starter : best);

    if (g.hole >= g.holes) {
      const w = this.leader(g.total, "low");
      return this.finish(this.n() === 1 ? `${g.total[0]} points – round over`
        : w === null ? "Draw" : this.name(w) + " wins",
        `${this.stand(g.total)} points after ${g.holes} holes – lower is better`);
    }
    g.hole++;
    const prev = this.n() > 1 ? `Hole ${g.hole - 1}: ${this.stand(hole)}` : this.msgText(msg);
    this.next(`Hole ${g.hole}: target is the ${g.hole}`,
      (this.n() > 1 ? `${this.name(g.starter)} tees off · ` : "") + prev);
  },

  /* ---------- Display ---------- */
  paint(layer) {
    const g = this.g;
    const w = markWedge(g.hole, UI.accent, 0.3);
    if (!w) return;
    layer.appendChild(w);
    [[R.tIn, R.tOut], [R.dIn, R.dOut]].forEach(([r0, r1]) =>
      layer.appendChild(markWedge(g.hole, UI.accent, 0.75, r0, r1)));
  },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Round over" : `Hole ${g.hole} of ${g.holes}`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.total, "low");
    const e = this.evalHole(this.pending);
    return this.pending.length ? `So far ${e.score} ${e.score === 1 ? "stroke" : "strokes"}` : `Target: the ${g.hole}`;
  },

  stat(p) {
    const g = this.g;
    const played = g.cards[p].filter((v) => v !== undefined).length;
    return { total: g.total[p], info: played ? `${played} of ${g.holes} holes` : "" };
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
    const g = this.g, n = this.n();
    if (i >= g.holes) return `<td class="pad"></td>`.repeat(n + 1);
    const now = g.phase !== "done" && i === g.hole - 1 ? " now" : "";
    return `<td class="h${now}">${i + 1}</td>` +
      this.seats().map((p) => this.cardCell(p, i, now + (now && p === n - 1 ? " nowEnd" : ""))).join("");
  },

  sumOf(p, from, to) {
    return this.g.cards[p].slice(from, to).reduce((a, v) => a + (v || 0), 0);
  },

  /* With two players the two nines sit side by side; from three players on that
     would be too many columns for the narrow sidebar – then one below the other. */
  sideHtml() {
    const g = this.g, split = g.holes > 9 && this.n() <= 2;
    const rows = split ? Math.ceil(g.holes / 2) : g.holes;
    const gap = split ? `<td class="gap"></td>` : "";
    const head = (label) => `<th class="h">${esc(label)}</th>` +
      this.seats().map((p) => `<th class="n p${p}">${esc(this.shortName(p))}</th>`).join("");

    let html = `<tr>${head("Hole")}${split ? `<th class="gap"></th>${head("Hole")}` : ""}</tr>`;
    for (let i = 0; i < rows; i++) {
      html += `<tr>${this.holeRow(i)}` +
              (split ? gap + this.holeRow(rows + i) : "") + `</tr>`;
    }
    /* Footer: the front nine total on the left, the overall total on the right. */
    const sumRow = (label, from, to, cls) =>
      `<td class="h ${cls}">${label}</td>` +
      this.seats().map((p) => `<td class="v ${cls}">${this.sumOf(p, from, to)}</td>`).join("");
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
