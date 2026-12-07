/* Boccia – each round only the player whose best ball is closest to the jack
   scores: with every one of their balls that is closer than the best ball of
   all the others. */
import { defineGame } from "../core/game.js";
import { coordsOf, distTo, hitMarker, link, mm, nameOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "boccia",
  title: "Boccia",
  icon: "balls",
  group: "mini",
  players: [2, 4],
  blurb: "Darts as balls: whoever is closest to the jack scores.",
  rules: [
    "A bull-off decides who throws first in round 1.",
    `${GAME.boccia.rounds} rounds. Each round a random target point (the jack) is placed on the board.`,
    "Everyone throws three darts (balls) at the target.",
    "After all darts, only the player whose best ball is closest to the jack scores.",
    "They get 1 point for each of their balls that is closer to the jack than the best ball of all the others.",
    "Whoever scores throws first in the next round, then play goes round in order. If the best balls are the same distance away, nobody scores.",
    `Most points after ${GAME.boccia.rounds} rounds wins.`,
  ],
  stats: [{ key: "score", kind: "big" }, { key: "dist", kind: "small" }],
  side: { title: "Rounds", kind: "list" },

  newState() { return { round: 1, scores: this.arr(0), target: null, log: [] }; },

  onStart() { this.newRound(); },

  /* Best ball of the visit – for the message when the thrower changes. */
  onTurn(darts) {
    const ds = this.dists(darts);
    return { main: `${this.name(this.g.thrower)}: best ball ${ds.length ? mm(Math.min(...ds)) : "–"}` };
  },

  newRound() {
    const g = this.g;
    // uniformly distributed random point (up to targetMax so the target stays playable)
    const r = Math.sqrt(Math.random()) * g.targetMax, a = Math.random() * 2 * Math.PI;
    g.target = { x: r * Math.cos(a), y: r * Math.sin(a) };
    this.startRound(g.starter);
    this.clearTurn();
  },

  /* ---------- Scoring ---------- */
  onRound(turns, msg) {
    const g = this.g;
    const ds = this.arr((p) => this.dists(turns[p]));
    const best = ds.map((d) => (d.length ? Math.min(...d) : Infinity));
    const winner = this.leader(best, "low");
    let points = 0;
    if (winner !== null) {
      const rival = Math.min(...best.filter((_, p) => p !== winner));
      points = ds[winner].filter((d) => d < rival).length;
      g.scores[winner] += points;
      g.starter = winner;
    }
    g.log.unshift({ round: g.round, d: best, winner, points });

    if (g.round >= g.rounds) {
      const w = this.leader(g.scores);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins the game",
        this.stand(g.scores));
    }
    const done = g.round++;
    this.newRound();
    this.next(`Round ${g.round} – ${this.name(g.starter)} to throw first`,
      winner === null ? `Round ${done}: no point, the best balls were the same distance away`
        : `Round ${done}: ${this.name(winner)} +${points} ${points === 1 ? "point" : "points"}` +
          ` (${mm(best[winner])} from the jack)`, "win");
  },

  dist(t) { return distTo(coordsOf(t), this.g.target); },
  dists(darts) { return (darts || []).map((t) => this.dist(t)); },

  /* ---------- Display ---------- */
  markerFill() { return this.col(this.g.thrower); },

  paint(layer) {
    const g = this.g, t = g.target;
    if (!t) return;
    // Target point: small dot with ripples
    const wave = (delay) =>
      `<circle r="0.02" fill="none" stroke="${UI.accent}" stroke-width="0.012">` +
      ["r:0.02;0.13", "opacity:0.9;0", "stroke-width:0.014;0.004"].map((a) => {
        const [n, v] = a.split(":");
        return `<animate attributeName="${n}" values="${v}" dur="1.6s" begin="${delay}s" repeatCount="indefinite"/>`;
      }).join("") + `</circle>`;
    const mark = svg("g", { transform: `translate(${t.x} ${-t.y})` },
      wave(0) + wave(0.8) +
      `<circle r="0.022" fill="${UI.accent}" stroke="#7a4a00" stroke-width="0.006">` +
      `<animate attributeName="opacity" values="1;0.55;1" dur="1.6s" repeatCount="indefinite"/></circle>`);
    mark.dataset.target = "1";
    layer.appendChild(mark);

    // Every player's darts with a line to the target
    this.seats().forEach((p) => {
      const live = p === g.thrower && this.pending.length;
      (live ? this.pending : g.turns[p]).forEach((th, i) => {
        layer.appendChild(link(coordsOf(th), t, this.col(p)));
        if (!live) layer.appendChild(hitMarker(coordsOf(th), i + 1, this.col(p)));
      });
    });
  },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Game over" : `Round ${g.round} / ${g.rounds}`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.scores);
    // The glowing player card shows who is throwing; here only the task.
    return "As close to the jack as you can";
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const live = (!bull && p === g.thrower && this.pending.length) ? this.pending : g.turns[p];
    const ds = bull ? [] : this.dists(live);
    return { score: g.scores[p], dist: ds.length ? "best dart: " + mm(Math.min(...ds)) : "" };
  },

  sideHtml() {
    return this.g.log.map((e) =>
      `<li>Round ${e.round}: ${e.d.map((d) => (isFinite(d) ? mm(d) : "–")).join(" · ")} → ` +
      (e.winner === null ? "no point"
        : `<b style="color:${this.col(e.winner)}">${esc(this.name(e.winner))} +${e.points}</b>`) + `</li>`).join("");
  },

  box(t) { return { main: mm(this.dist(t)).replace(" mm", ""), sub: "mm · " + nameOf(t) }; },
});
