/* Halve It – nine rounds with a fixed target: 15, 16, any double,
   17, 18, any triple, 19, 20, Bull. What hits the target counts with its
   points. If none of the three darts hits, the score is halved
   (rounded up). Everyone starts on 40, the highest score wins at the end. */
import { defineGame } from "../core/game.js";
import { ORDER, R, MARK, bedWedge, markBull, markWedge, numberWedge, scoreOf, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";

const START = 40;
const TARGETS = [
  { id: 15, text: "15" }, { id: 16, text: "16" }, { id: "D", text: "any double" },
  { id: 17, text: "17" }, { id: 18, text: "18" }, { id: "T", text: "any triple" },
  { id: 19, text: "19" }, { id: 20, text: "20" }, { id: "B", text: "Bull" },
];

function hits(target, t) {
  const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
  if (!n || !m) return false;
  if (target.id === "D") return m === 2 && n !== 25;
  if (target.id === "T") return m === 3;
  if (target.id === "B") return n === 25;
  return n === target.id;
}

export default defineGame({
  id: "halveit",
  title: "Halve It",
  icon: "half",
  group: "classic",
  players: [1, 4],
  blurb: "Nine fixed targets – miss one completely and you lose half.",
  rules: [
    `Everyone starts on ${START} points. There are nine rounds with a fixed target: ${TARGETS.map((t) => t.text).join(", ")}.`,
    "Only hits on the target count, with their full points (Triple 20 = 60, Bullseye = 50).",
    "\"Any double\": any double except the bullseye. \"Any triple\": any triple.",
    "If none of the three darts hits the target, the score is halved (rounded up).",
    "After the bull round the highest score wins.",
  ],
  stats: [
    { key: "score", kind: "big", init: START },
    { key: "info", kind: "small" },
  ],
  side: { title: "Rounds", kind: "table", cls: "golfcard" },

  newState() { return { score: this.arr(START), round: 1, cards: this.arr(() => []) }; },

  target() { return TARGETS[this.g.round - 1]; },
  startNote() { return "Round 1: the 15"; },

  eval(darts) {
    const tg = this.target();
    const pts = darts.filter((t) => hits(tg, t)).reduce((s, t) => s + scoreOf(t), 0);
    return { pts, miss: darts.length > 0 && pts === 0 && !darts.some((t) => hits(tg, t)) };
  },

  onDart(t) { if (hits(this.target(), t)) play("heal"); },

  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const e = this.eval(darts);
    const before = g.score[p];
    g.score[p] = e.miss ? Math.ceil(before / 2) : before + e.pts;
    g.cards[p][g.round - 1] = e.miss ? "½" : `+${e.pts}`;
    return { main: `${this.name(p)}: ` + (e.miss ? `halved to ${g.score[p]}` : `+${e.pts}`), cue: e.miss ? "hurt" : "turn" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= TARGETS.length) {
      const w = this.leader(g.score);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins", this.stand(g.score));
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round}: ${this.target().text}`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${TARGETS.length} · no hit: halved`; },
  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.score);
    const e = this.eval(this.pending);
    return `Target: ${this.target().text}` + (e.pts ? ` · +${e.pts}` : "");
  },

  stat(p) {
    const g = this.g;
    const e = g.phase === "play" && p === g.thrower ? this.eval(this.pending) : { pts: 0 };
    return { score: g.score[p] + e.pts, info: e.pts ? `+${e.pts} this visit` : "" };
  },

  /* The rounds one below the other, with what each brought per player. */
  sideHtml() {
    const g = this.g;
    const head = `<tr><th class="h">Target</th>` + this.seats().map((p) => `<th class="p${p}">${esc(this.name(p))}</th>`).join("") + "</tr>";
    return head + TARGETS.map((t, i) => `<tr><td class="h">${t.text === "any double" ? "D" : t.text === "any triple" ? "T" : t.text}</td>` +
      this.seats().map((p) => {
        const v = g.cards[p][i];
        return `<td class="v ${v === "½" ? "bad" : v ? "" : "open"}${i === g.round - 1 && g.phase === "play" ? " now" : ""}">${v || "·"}</td>`;
      }).join("") + "</tr>").join("");
  },

  box(t) {
    const ok = hits(this.target(), t);
    return ok ? { main: `+${scoreOf(t)}`, sub: segOf(t).name } : { main: "–", sub: segOf(t).name || "miss", cls: "dead" };
  },

  /* What counts this round lights up. */
  paint(layer) {
    const tg = this.target(), col = this.col(this.g.thrower);
    if (typeof tg.id === "number") layer.appendChild(markWedge(tg.id, col));
    else if (tg.id === "B") layer.appendChild(markBull(col));
    else ORDER.forEach((n) => bedWedge(n, tg.id === "D" ? 2 : 3, col, { "fill-opacity": 0.75, ...MARK }).forEach((el) => layer.appendChild(el)));
  },
});
