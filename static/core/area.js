/* Bausatz fuer Flaechen-Spiele (Farbschlacht, Eroberung).
   Gemeinsam: feste Rundenzahl je Spieler, jeder Pfeil bleibt liegen, nach jeder
   Aufnahme wird der Flaechenanteil beider Spieler neu berechnet, mehr Flaeche gewinnt.

   Ein solches Spiel liefert nur noch:
     count(darts)   Flaechenanteile [a, b] als Bruchteil von 1
     paint(layer)   die Darstellung
   und optional dartOf(t, p) fuer zusaetzliche Angaben pro Pfeil. */
import { UI } from "../config.js";
import { defineGame, OTHER } from "./game.js";
import { coordsOf, nameOf, onBoard } from "./board.js";

export function areaGame(spec) {
  return defineGame({
    setup: [{ key: "rounds", type: "select", label: "Runden je Spieler",
              options: spec.roundOptions || [2, 3, 4, 5], def: spec.roundsDef }],

    newState() { return { darts: [], used: [0, 0], area: [0, 0], perPlayer: 0 }; },
    afterSetup() { this.g.perPlayer = this.g.rounds * UI.dartsPerTurn; },
    onStart() { this.g.perPlayer = this.g.rounds * UI.dartsPerTurn; },
    startNote() { return `je ${this.g.rounds} Runden`; },

    turnDarts() {
      const g = this.g;
      return Math.min(UI.dartsPerTurn, g.perPlayer - g.used[g.thrower]);
    },

    /* Pfeil in einen Eintrag der Karte umwandeln. */
    dartOf(t, p) { const c = coordsOf(t); return { p, x: c.x || 0, y: c.y || 0 }; },

    /* Flaechen zaehlen, aber gleiche Anfragen nicht doppelt rechnen
       (Anzeige fragt pro Bild mehrfach nach demselben Stand). */
    areaOf(darts) {
      const key = darts.map((d) => `${d.p}:${d.x.toFixed(3)},${d.y.toFixed(3)}`).join("|");
      if (this._ck !== key) { this._ck = key; this._cv = this.count(darts); }
      return this._cv;
    },

    /* Stand inklusive der Pfeile, die gerade noch stecken. */
    live() {
      const g = this.g;
      return g.darts.concat(this.pending.map((t) => this.dartOf(t, g.thrower)));
    },

    onTurnEnd(darts) {
      const g = this.g;
      darts.forEach((t) => {
        g.used[g.thrower]++;
        if (onBoard(coordsOf(t))) g.darts.push(this.dartOf(t, g.thrower));   // Miss zaehlt nicht
      });
      g.area = this.areaOf(g.darts);

      if (g.used[0] >= g.perPlayer && g.used[1] >= g.perPlayer) {
        const w = this.leader(g.area);
        return this.finish(w === null ? "Unentschieden" : this.name(w) + " " + (spec.winVerb || "gewinnt"),
          this.versus(g.area, this.pct));
      }
      const other = OTHER(g.thrower);
      if (g.used[other] < g.perPlayer) g.thrower = other;
      this.next(this.name(g.thrower) + " ist dran",
        `Runde ${this.roundOf(g.thrower)} von ${g.rounds} · Scheibe ist frei`);
    },

    /* ---------- Anzeige ---------- */
    pct(v) { return (v * 100).toFixed(1) + " %"; },
    roundOf(p) {
      const g = this.g;
      return Math.min(Math.floor(g.used[p] / UI.dartsPerTurn) + 1, g.rounds);
    },

    phaseText() { return this.g.phase === "done" ? "Spiel beendet" : this.title; },

    turnText() {
      const g = this.g;
      if (g.phase === "done") return this.winnerText(g.area);
      return `${this.name(g.thrower)} ist dran – Runde ${this.roundOf(g.thrower)} / ${g.rounds} ` +
             `(${this.pending.length} / ${this.turnDarts()} Pfeile)`;
    },

    stat(p) {
      const g = this.g, bull = this.isBull();
      const cur = bull ? [0, 0] : this.areaOf(this.live());
      const done = g.used[p] + (p === g.thrower ? this.pending.length : 0);
      return {
        area: this.pct(cur[p]),
        left: bull ? "–" : done >= g.perPlayer ? "fertig"
          : `Runde ${Math.min(Math.floor(done / UI.dartsPerTurn) + 1, g.rounds)} / ${g.rounds} · ` +
            `${g.perPlayer - done} Pfeile übrig`,
      };
    },

    stats: [{ key: "area", kind: "big", init: "0.0 %" }, { key: "left", kind: "small" }],

    /* Wurf-Feld: was dieser eine Pfeil eingebracht hat. */
    box(t, i) {
      const g = this.g;
      const upTo = (n) => g.darts.concat(this.pending.slice(0, n).map((x) => this.dartOf(x, g.thrower)));
      const gain = (this.areaOf(upTo(i + 1))[g.thrower] - this.areaOf(upTo(i))[g.thrower]) * 100;
      return { main: "+" + gain.toFixed(1), sub: `%-Punkte · ${nameOf(t)}` };
    },

    ...spec,
  });
}
