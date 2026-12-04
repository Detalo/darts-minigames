/* High Score – just throw and add up. After the last round the most
   points win. */
import { defineGame } from "../core/game.js";
import { scoreOf, segOf } from "../core/board.js";
import { esc } from "../core/dom.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "highscore",
  title: "High Score",
  icon: "trophy",
  group: "classic",
  players: [1, 4],
  blurb: "Just throw and count – the most points win.",
  rules: [
    "Every visit counts with its points: Triple 20 = 60, Bullseye = 50 and so on.",
    "After the last round the most points win.",
  ],
  setup: [{ key: "rounds", type: "select", label: "Rounds", options: [5, 10, 20], def: GAME.highscore.rounds }],
  stats: [
    { key: "total", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Visits", kind: "list" },

  newState() { return { total: this.arr(0), best: this.arr(0), visits: this.arr(0), round: 1, log: [] }; },

  sum(darts) { return darts.reduce((s, t) => s + scoreOf(t), 0); },

  onTurn(darts) {
    const g = this.g, p = g.thrower, k = this.sum(darts);
    g.total[p] += k;
    g.visits[p]++;
    g.best[p] = Math.max(g.best[p], k);
    g.log.unshift({ p, text: `R${g.round}: ${k}${k === 180 ? " – 180!" : ""}` });
    return { main: `${this.name(p)}: ${k}`, cue: k >= 100 ? "win" : k ? "turn" : "miss" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= g.rounds) {
      const w = this.leader(g.total);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins", this.stand(g.total));
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round} – ${this.name(g.starter)} starts`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${this.g.rounds}`; },
  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.total);
    const k = this.sum(this.pending);
    return this.pending.length ? `${k} points` : "As many points as possible";
  },

  stat(p) {
    const g = this.g;
    const mine = g.phase === "play" && p === g.thrower ? this.sum(this.pending) : 0;
    const avg = g.visits[p] ? (g.total[p] / g.visits[p]).toFixed(1) : "–";
    return { total: g.total[p] + mine, info: `Ø ${avg} · best ${g.best[p]}` };
  },

  sideHtml() { return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join(""); },

  box(t) {
    const k = scoreOf(t);
    return k ? { main: k, sub: segOf(t).name } : { main: "–", sub: "miss", cls: "dead" };
  },
});
