/* Snooker – the numbers 1–15 are the reds, 16–20 and the Bull the colours:
   16 yellow (2), 17 green (3), 18 brown (4), 19 blue (5), 20 pink (6),
   Bull black (7). Just like at the table: first a red (1 point), then any
   colour (its value, it goes back on), then red again. Once all the reds
   are gone, the colours are cleared in order, yellow to black.
   Hitting the wrong ball is a foul: the others get its value, at least 4.
   A foul or a miss ends the visit.

   Pattern A: simulate() plays the darts through from g.table, and it is
   committed in onTurnEnd. */
import { defineGame } from "../core/game.js";
import { ORDER, R, boardTag, markWedge, numberWedge, pt, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { UI } from "../config.js";

const COLOURS = {
  2: { name: "Yellow", col: "#facc15", n: 16 }, 3: { name: "Green", col: "#22c55e", n: 17 },
  4: { name: "Brown", col: "#a16207", n: 18 }, 5: { name: "Blue", col: "#3b82f6", n: 19 },
  6: { name: "Pink", col: "#f472b6", n: 20 }, 7: { name: "Black", col: "#0b0b0b", n: 25 },
};
const RED = "red", ANY = "colour", END = "end";

/* Which ball a dart hits: "red", 2..7 or null (miss). */
function ballOf(t) {
  const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
  if (!n || !m) return null;
  if (n === 25) return 7;
  return n <= 15 ? RED : n - 14;
}
const ballName = (b) => (b === RED ? "Red" : COLOURS[b].name);
const valueOf = (b) => (b === RED ? 1 : b);

export default defineGame({
  id: "snooker",
  title: "Snooker",
  icon: "cue",
  group: "table",
  players: [1, 4],
  blurb: "Red first, then a colour – at the end clear yellow to black.",
  rules: [
    "The numbers 1–15 are the reds (1 point each). The colours: 16 yellow (2), 17 green (3), 18 brown (4), 19 blue (5), 20 pink (6), Bull black (7).",
    "Just like at the table: first a red, then any colour, then a red again. The colour brings its value and goes back on the table.",
    "Once all 15 reds are gone, the colours are cleared in order: yellow, green, brown, blue, pink, black.",
    "Foul: whoever hits the wrong ball gives every other player its value – at least 4. After that the visit is over.",
    "A miss ends the visit without a penalty.",
    "The game is over with the black. The most points win.",
  ],
  stats: [
    { key: "score", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Table", kind: "list" },

  newState() { return { score: this.arr(0), reds: 15, target: RED, log: [] }; },

  startNote() { return "A red first: 1 to 15"; },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const g = this.g, p = g.thrower;
    const st = { score: g.score.slice(), reds: g.reds, target: g.target, marks: [], over: false, end: false };
    darts.forEach((t) => {
      if (st.over || st.end) return st.marks.push({ kind: "void" });
      const b = ballOf(t);
      if (b === null) { st.over = true; return st.marks.push({ kind: "miss" }); }
      const want = st.target;
      const ok = want === RED ? b === RED : want === ANY ? b !== RED : b === want;
      if (!ok) {
        const pen = Math.max(4, valueOf(b), typeof want === "number" ? want : 0);
        this.seats().forEach((q) => { if (q !== p) st.score[q] += pen; });
        st.over = true;
        return st.marks.push({ kind: "foul", b, pen });
      }
      st.score[p] += valueOf(b);
      if (want === RED) { st.reds--; st.target = ANY; }
      else if (want === ANY) st.target = st.reds > 0 ? RED : 2;
      else if (want === 7) { st.target = END; st.end = true; }
      else st.target = want + 1;
      st.marks.push({ kind: "pot", b });
    });
    return st;
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const m = this.live().marks[this.pending.indexOf(t)] || {};
    if (m.kind === "foul") play("hurt");
    else if (m.kind === "pot") play("heal");
  },

  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    const pots = st.marks.filter((m) => m.kind === "pot").map((m) => ballName(m.b));
    const foul = st.marks.find((m) => m.kind === "foul");
    const gain = st.score[p] - g.score[p];
    Object.assign(g, { score: st.score, reds: st.reds });
    // A colour that is due lapses with the visit: the next player starts with a red.
    g.target = st.target === ANY ? (st.reds > 0 ? RED : 2) : st.target;
    const text = (pots.length ? pots.join(", ") + ` (+${gain})` : "nothing potted") +
      (foul ? ` · Foul on ${ballName(foul.b)}: +${foul.pen} for the others` : "");
    g.log.unshift({ p, text });
    if (st.end) {
      const w = this.leader(g.score);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins",
        `Black is potted · ${this.stand(g.score)}`);
    }
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw", `${this.name(p)}: ${text}`, foul ? "hurt" : pots.length ? "turn" : "miss");
  },

  /* ---------- Display ---------- */
  targetText(t) {
    return t === RED ? "a red (1–15)" : t === ANY ? "a colour (16–20 or Bull)"
      : t === END ? "–" : `${COLOURS[t].name} (${COLOURS[t].n === 25 ? "Bull" : COLOURS[t].n})`;
  },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Game over" : `${this.live().reds} reds on the table`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.score);
    const st = this.live();
    if (st.over) return st.marks.some((m) => m.kind === "foul") ? "Foul – visit over" : "Miss – visit over";
    const t = this.targetText(st.target);
    return t.charAt(0).toUpperCase() + t.slice(1);
  },

  stat(p) {
    const st = this.live(), g = this.g;
    const d = st.score[p] - g.score[p];
    return { score: st.score[p], info: d ? `+${d} this visit` : "" };
  },

  /* At the top the table: reds and colours still on it. Below, the log. */
  sideHtml() {
    const st = this.live();
    const left = st.target === END ? [] : typeof st.target === "number" && st.reds === 0
      ? Object.keys(COLOURS).map(Number).filter((k) => k >= st.target) : [2, 3, 4, 5, 6, 7];
    const balls = `<li class="table"><span class="ball red"></span>× ${st.reds} ` +
      left.map((k) => `<span class="ball" style="background:${COLOURS[k].col}" title="${COLOURS[k].name}"></span>`).join("") + "</li>";
    return balls + this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "pot") return { main: `+${valueOf(m.b)}`, sub: ballName(m.b) };
    if (m.kind === "foul") return { main: "Foul", sub: `${ballName(m.b)} · +${m.pen} for others`, cls: "dead" };
    if (m.kind === "miss") return { main: "–", sub: "miss", cls: "dead" };
    return { main: "–", sub: "void", cls: "dead" };
  },

  /* What may be potted now lights up in its colour. */
  paint(layer) {
    const st = this.live();
    if (st.over || st.end) return;
    const t = st.target;
    // Every colour with its value - so nobody has to know the order by heart.
    const show = (k) => {
      const c = COLOURS[k];
      if (c.n === 25) {
        layer.appendChild(svg("circle", { r: R.obull, fill: "#000000", opacity: 0.75,
          stroke: "#ffffff", "stroke-width": 0.012 }));
        boardTag(layer, [0, 0], k);
        return;
      }
      layer.appendChild(markWedge(c.n, c.col, 0.7));
      boardTag(layer, pt((R.tOut + R.dIn) / 2, ORDER.indexOf(c.n) * 18), k);
    };
    if (t === RED) ORDER.filter((n) => n <= 15).forEach((n) => layer.appendChild(markWedge(n, "#dc2626", 0.55)));
    else if (t === ANY) [2, 3, 4, 5, 6, 7].forEach(show);
    else if (COLOURS[t]) show(t);
  },

});
