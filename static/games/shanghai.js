/* Shanghai – round N has target number N. Only hits on the target number
   count, with their points. Whoever hits single, double and triple of the
   target number in one visit scores a Shanghai and wins at once.
   Otherwise the most points win after the last round. */
import { defineGame } from "../core/game.js";
import { R, markWedge, numberWedge, scoreOf, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME } from "../config.js";
import { esc } from "../core/dom.js";

export default defineGame({
  id: "shanghai",
  title: "Shanghai",
  icon: "shanghai",
  group: "classic",
  players: [1, 4],
  blurb: "Round N aims at the N – single, double and triple make a Shanghai.",
  rules: [
    "Round 1 aims at the 1, round 2 at the 2 and so on.",
    "Only hits on the target number count, with their points (Triple 7 in round 7 = 21).",
    "Shanghai: single, double and triple of the target number in one visit – that wins at once.",
    "Without a Shanghai the most points win after the last round.",
  ],
  setup: [{ key: "rounds", type: "select", label: "Rounds", options: [[7, "7 (1–7)"], [10, "10 (1–10)"], [20, "20 (1–20)"]], def: GAME.shanghai.rounds }],
  stats: [
    { key: "score", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Rounds", kind: "table", cls: "golfcard" },

  newState() { return { score: this.arr(0), round: 1, cards: this.arr(() => []) }; },
  startNote() { return "Round 1: the 1"; },

  eval(darts) {
    const n = this.g.round;
    const on = darts.filter((t) => segOf(t).number === n && segOf(t).multiplier);
    const ms = new Set(on.map((t) => segOf(t).multiplier));
    return { pts: on.reduce((s, t) => s + scoreOf(t), 0), shanghai: ms.has(1) && ms.has(2) && ms.has(3) };
  },

  onDart() { if (this.eval(this.pending).shanghai) play("win"); },

  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const e = this.eval(darts);
    g.score[p] += e.pts;
    g.cards[p][g.round - 1] = e.shanghai ? "S!" : e.pts;
    if (e.shanghai) {
      this.finish(this.name(p) + " wins", `Shanghai on the ${g.round}!`);
      return null;
    }
    return { main: `${this.name(p)}: +${e.pts}`, cue: e.pts ? "turn" : "miss" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= g.rounds) {
      const w = this.leader(g.score);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins", this.stand(g.score));
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round}: the ${g.round}`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${this.g.rounds}`; },
  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.score);
    const e = this.eval(this.pending);
    return e.shanghai ? "Shanghai!" : `Target: ${g.round}` + (e.pts ? ` · +${e.pts}` : "");
  },

  stat(p) {
    const g = this.g;
    const e = g.phase === "play" && p === g.thrower ? this.eval(this.pending) : { pts: 0 };
    return { score: g.score[p] + e.pts, info: e.pts ? `+${e.pts} this visit` : "" };
  },

  sideHtml() {
    const g = this.g;
    const head = `<tr><th class="h">Number</th>` + this.seats().map((p) => `<th class="p${p}">${esc(this.name(p))}</th>`).join("") + "</tr>";
    return head + Array.from({ length: g.rounds }, (_, i) => `<tr><td class="h">${i + 1}</td>` +
      this.seats().map((p) => {
        const v = g.cards[p][i];
        return `<td class="v ${v === "S!" ? "ace" : v === undefined ? "open" : v === 0 ? "bad" : ""}">${v ?? "·"}</td>`;
      }).join("") + "</tr>").join("");
  },

  box(t) {
    const s = segOf(t);
    return s.number === this.g.round && s.multiplier ? { main: `+${scoreOf(t)}`, sub: s.name } : { main: "–", sub: s.name || "miss", cls: "dead" };
  },

  paint(layer) {
    if (this.g.round <= 20) layer.appendChild(markWedge(this.g.round, this.col(this.g.thrower)));
  },
});
