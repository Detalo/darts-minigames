/* Kit for area games (Paint Battle, Conquest).
   Shared: a fixed number of rounds per player, every dart stays where it lands,
   after each visit every player's share of the area is recalculated, more area wins.

   Such a game only supplies:
     count(darts)   area shares per player as fractions of 1
     paint(layer)   the drawing
   and optionally dartOf(t, p) for extra data per dart. */
import { UI } from "../config.js";
import { defineGame } from "./game.js";
import { coordsOf, nameOf, onBoard } from "./board.js";

export function areaGame(spec) {
  return defineGame({
    players: [2, 4],
    setup: [{ key: "rounds", type: "select", label: "Rounds per player",
              options: spec.roundOptions || [2, 3, 4, 5], def: spec.roundsDef }],

    newState() { return { darts: [], used: this.arr(0), area: this.arr(0), perPlayer: 0 }; },

    /* Whoever has thrown all their darts is done and is skipped in turn order. */
    isOut(p) { const g = this.g; return g.perPlayer > 0 && g.used[p] >= g.perPlayer; },
    afterSetup() { this.g.perPlayer = this.g.rounds * UI.dartsPerTurn; },
    onStart() { this.g.perPlayer = this.g.rounds * UI.dartsPerTurn; },
    startNote() { return `${this.g.rounds} rounds each`; },

    turnDarts() {
      const g = this.g;
      return Math.min(UI.dartsPerTurn, g.perPlayer - g.used[g.thrower]);
    },

    /* Turn a dart into a map entry. */
    dartOf(t, p) { const c = coordsOf(t); return { p, x: c.x || 0, y: c.y || 0 }; },

    /* Count areas, but do not compute identical requests twice
       (the display asks for the same state several times per frame). */
    areaOf(darts) {
      const key = darts.map((d) => `${d.p}:${d.x.toFixed(3)},${d.y.toFixed(3)}`).join("|");
      if (this._ck !== key) { this._ck = key; this._cv = this.count(darts); }
      return this._cv;
    },

    /* State including the darts still in the board. */
    live() {
      const g = this.g;
      return g.darts.concat(this.pending.map((t) => this.dartOf(t, g.thrower)));
    },

    onTurnEnd(darts) {
      const g = this.g;
      darts.forEach((t) => {
        g.used[g.thrower]++;
        if (onBoard(coordsOf(t))) g.darts.push(this.dartOf(t, g.thrower));   // a miss does not count
      });
      g.area = this.areaOf(g.darts);

      if (!this.active().length) {
        const w = this.leader(g.area);
        return this.finish(w === null ? "Draw" : this.name(w) + " " + (spec.winVerb || "wins"),
          this.versus(g.area, this.pct));
      }
      g.thrower = this.after(g.thrower);
      this.next(this.name(g.thrower) + " to throw",
        `Round ${this.roundOf(g.thrower)} of ${g.rounds} · score ${this.stand(g.area, this.pct)}`);
    },

    /* ---------- Display ---------- */
    pct(v) { return (v * 100).toFixed(1) + "%"; },
    roundOf(p) {
      const g = this.g;
      return Math.min(Math.floor(g.used[p] / UI.dartsPerTurn) + 1, g.rounds);
    },

    phaseText() {
      const g = this.g;
      return g.phase === "done" ? "Game over" : `Round ${this.roundOf(g.thrower)} / ${g.rounds}`;
    },

    // The game names the task itself (task), otherwise the short description.
    turnText() {
      const g = this.g;
      if (g.phase === "done") return this.winnerText(g.area);
      return this.task || "";
    },

    stat(p) {
      const g = this.g, bull = this.isBull();
      const cur = bull ? this.arr(0) : this.areaOf(this.live());
      const done = g.used[p] + (p === g.thrower ? this.pending.length : 0);
      return {
        area: this.pct(cur[p]),
        left: bull ? "" : done >= g.perPlayer ? "done"
          : `Round ${Math.min(Math.floor(done / UI.dartsPerTurn) + 1, g.rounds)} / ${g.rounds} · ` +
            `${g.perPlayer - done} dart${g.perPlayer - done === 1 ? "" : "s"} left`,
      };
    },

    stats: [{ key: "area", kind: "big", init: "0.0 %" }, { key: "left", kind: "small" }],

    /* Dart box: what this one dart gained. */
    box(t, i) {
      const g = this.g;
      const upTo = (n) => g.darts.concat(this.pending.slice(0, n).map((x) => this.dartOf(x, g.thrower)));
      const gain = (this.areaOf(upTo(i + 1))[g.thrower] - this.areaOf(upTo(i))[g.thrower]) * 100;
      return { main: "+" + gain.toFixed(1), sub: `% points · ${nameOf(t)}`
 };
    },

    ...spec,
  });
}
