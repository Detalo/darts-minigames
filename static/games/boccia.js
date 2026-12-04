/* Boccia – pro Runde zaehlt jede eigene Kugel, die naeher am Pallino liegt
   als die beste gegnerische Kugel. */
import { defineGame } from "../core/game.js";
import { coordsOf, distTo, hitMarker, link, mm, nameOf } from "../core/board.js";
import { svg } from "../core/dom.js";
import { UI } from "../config.js";

export default defineGame({
  id: "boccia",
  title: "Boccia",
  icon: "balls",
  group: "mini",
  blurb: "Zwei Spieler, 10 Runden: jede Kugel näher am Pallino als die beste gegnerische zählt einen Punkt.",
  rules: [
    "Ausbullen entscheidet, wer Runde 1 beginnt.",
    "10 Runden. Pro Runde wird ein zufälliger Zielpunkt (Pallino) auf der Scheibe ausgelost.",
    "Beide werfen drei Pfeile (Kugeln) auf das Ziel.",
    "Nach allen Würfen zählt nur die Seite, deren beste Kugel näher am Pallino liegt als die beste gegnerische.",
    "Es gibt 1 Punkt für jede eigene Kugel, die näher am Pallino liegt als die nächstgelegene gegnerische Kugel.",
    "Der Punktgewinner beginnt die nächste Runde. Bei gleichem Abstand der besten Kugeln gibt es keinen Punkt.",
    "Wer nach 10 Runden mehr Punkte hat, gewinnt.",
  ],
  stats: [{ key: "score", kind: "big" }, { key: "dist", kind: "small" }],
  side: { title: "Runden", kind: "list" },

  newState() { return { round: 1, scores: [0, 0], target: null, log: [] }; },

  onStart() { this.newRound(); },
  startNote() { return "Runde 1"; },

  newRound() {
    const g = this.g;
    // gleichverteilter Zufallspunkt (bis targetMax, damit das Ziel spielbar bleibt)
    const r = Math.sqrt(Math.random()) * g.targetMax, a = Math.random() * 2 * Math.PI;
    g.target = { x: r * Math.cos(a), y: r * Math.sin(a) };
    g.turns = [[], []];
    g.thrower = g.starter;
    g.firstDone = false;
    this.clearTurn();
  },

  /* ---------- Auswertung ---------- */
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
      return this.finish(w === null ? "Unentschieden" : this.name(w) + " gewinnt das Spiel",
        `${g.scores[0]} : ${g.scores[1]}`);
    }
    const done = g.round++;
    this.newRound();
    this.next(winner === null ? `Runde ${done}: kein Punkt`
      : `${this.name(winner)} holt ${points} ${points === 1 ? "Punkt" : "Punkte"} in Runde ${done}`,
      `${this.versus(best, mm)} · ${this.name(g.starter)} beginnt Runde ${g.round}`, "win");
  },

  dist(t) { return distTo(coordsOf(t), this.g.target); },
  dists(darts) { return (darts || []).map((t) => this.dist(t)); },

  /* ---------- Anzeige ---------- */
  markerFill() { return this.col(this.g.thrower); },

  paint(layer) {
    const g = this.g, t = g.target;
    if (!t) return;
    // Zielpunkt: kleiner Punkt mit Druckwellen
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

    // Pfeile beider Spieler mit Linie zum Ziel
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
    return g.phase === "done" ? "Spiel beendet" : `Runde ${g.round} / ${g.rounds}`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.scores);
    return `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile)`;
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const live = (!bull && p === g.thrower && this.pending.length) ? this.pending : g.turns[p];
    const ds = bull ? [] : this.dists(live);
    return { score: g.scores[p], dist: ds.length ? "bester Pfeil: " + mm(Math.min(...ds)) : "–" };
  },

  sideHtml() {
    return this.g.log.map((e) =>
      `<li>Runde ${e.round}: ${mm(e.d[0])} · ${mm(e.d[1])} → ` +
      (e.winner === null ? "kein Punkt"
        : `<b style="color:${this.col(e.winner)}">${this.name(e.winner)} +${e.points}</b>`) + `</li>`).join("");
  },

  box(t) { return { main: mm(this.dist(t)).replace(" mm", ""), sub: "mm · " + nameOf(t) }; },
});
