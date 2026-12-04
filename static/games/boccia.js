/* Boccia – each round, every one of your balls closer to the jack than the
   opponent's best ball scores. */
import { defineGame } from "../core/game.js";
import { coordsOf, distTo, hitMarker, link, mm, nameOf } from "../core/board.js";
import { svg } from "../core/dom.js";
import { UI } from "../config.js";

export default defineGame({
  id: "boccia",
  title: "Boccia",
  icon: "balls",
  group: "mini",
  blurb: "Two players, 10 rounds: every ball closer to the jack than the opponent's best scores a point.",
  rules: [
    "A bull-off decides who throws first in round 1.",
    "10 rounds. Each round a random target point (the jack) is placed on the board.",
    "Both throw three darts (balls) at the target.",
    "After all darts, only the side whose best ball is closer to the jack than the opponent's best scores.",
    "You get 1 point for each of your balls that is closer to the jack than the opponent's nearest ball.",
    "Whoever scores throws first in the next round. If the best balls are the same distance away, nobody scores.",
    "Most points after 10 rounds wins.",
  ],
  stats: [{ key: "score", kind: "big" }, { key: "dist", kind: "small" }],
  side: { title: "Rounds", kind: "list" },

  newState() { return { round: 1, scores: [0, 0], target: null, log: [] }; },

  onStart() { this.newRound(); },
  startNote() { return "Round 1"; },

  newRound() {
    const g = this.g;
    // uniformly distributed random point (up to targetMax so the target stays playable)
    const r = Math.sqrt(Math.random()) * g.targetMax, a = Math.random() * 2 * Math.PI;
    g.target = { x: r * Math.cos(a), y: r * Math.sin(a) };
    g.turns = [[], []];
    g.thrower = g.starter;
    g.firstDone = false;
    this.clearTurn();
  },

  /* ---------- Scoring ---------- */
  onRound(turns) {
    const g = this.g;
    const ds = [this.dists(turns[0]), this.dists(turns[1])];
    const best = ds.map((d) => (d.length ? Math.min(...d) : Infinity));
    let winner = null, points = 0;
    if (best[0] < best[1]) { winner = 0; points = ds[0].filter((d) => d < best[1]).length; }
    else if (best[1] < best[0]) { winner = 1; points = ds[1].filter((d) => d < best[0]).length; }
    if (winner !== null) { g.scores[winner] += points; g.starter = winner; }
    g.log.unshift({ round: g.round, d: best, winner, points });

    if (g.round >= g.rounds) {
      const w = this.leader(g.scores);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins the game",
        `${g.scores[0]} : ${g.scores[1]}`);
    }
    const done = g.round++;
    this.newRound();
    this.next(winner === null ? `Round ${done}: no point`
      : `${this.name(winner)} takes ${points} ${points === 1 ? "point" : "points"} in round ${done}`,
      `${this.versus(best, mm)} · ${this.name(g.starter)} throws first in round ${g.round}`, "win");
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

    // Both players' darts with a line to the target
    [0, 1].forEach((p) => {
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
    return `${this.name(g.thrower)} to throw (${this.pending.length} / ${UI.dartsPerTurn} darts)`;
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const live = (!bull && p === g.thrower && this.pending.length) ? this.pending : g.turns[p];
    const ds = bull ? [] : this.dists(live);
    return { score: g.scores[p], dist: ds.length ? "best dart: " + mm(Math.min(...ds)) : "–" };
  },

  sideHtml() {
    return this.g.log.map((e) =>
      `<li>Round ${e.round}: ${mm(e.d[0])} · ${mm(e.d[1])} → ` +
      (e.winner === null ? "no point"
        : `<b style="color:${this.col(e.winner)}">${this.name(e.winner)} +${e.points}</b>`) + `</li>`).join("");
  },

  box(t) { return { main: mm(this.dist(t)).replace(" mm", ""), sub: "mm · " + nameOf(t) }; },
});
