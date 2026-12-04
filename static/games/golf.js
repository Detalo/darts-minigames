/* Dart-Golf – 18 Loecher fuer zwei Spieler.
   Loch N hat die Zielzahl N. Pro Loch drei Pfeile, der beste zaehlt:
   Triple = 1 (Hole-in-One), Double = 2, inneres Single = 3, aeusseres Single = 4.
   Drei Treffer im selben Feld geben einen Punkt Abzug (3x Triple = 0).
   Kein Treffer auf der Zielzahl = 7 Punkte. Die niedrigste Gesamtzahl gewinnt. */
import { defineGame, OTHER } from "../core/game.js";
import { R, nameOf, numberWedge, segOf } from "../core/board.js";
import { GAME, UI } from "../config.js";
import { esc } from "../core/dom.js";

const C = GAME.golf;

export default defineGame({
  id: "golf",
  title: "Dart-Golf",
  icon: "flag",
  group: "klassisch",
  blurb: "18 Löcher: Loch N ist die Zahl N. Wer am Ende am wenigsten Punkte hat, gewinnt.",
  rules: [
    "18 Löcher (oder 9): Loch N hat die Zielzahl N, pro Loch bis zu drei Pfeile.",
    "Der beste Pfeil zählt: Triple = 1 (Hole-in-One), Double = 2, inneres Single = 3, äußeres Single = 4.",
    "Hat-Trick: alle drei Pfeile im selben Feld der Zielzahl geben einen Punkt Abzug – 3x Triple = 0.",
    "Ziel verfehlt oder falsche Zahl (auch Bull): 7 Punkte für das Loch.",
    "Das nächste Loch schlägt an, wer das vorige besser gespielt hat.",
    "Die niedrigste Gesamtzahl gewinnt.",
  ],
  setup: [{ key: "holes", type: "select", label: "Löcher", options: [9, 18], def: C.holes }],
  stats: [{ key: "total", kind: "big" }, { key: "info", kind: "small" }],
  side: { title: "Scorecard", kind: "table", cls: "golfcard" },

  newState() { return { hole: 1, total: [0, 0], cards: [[], []] }; },

  startNote() { return "Loch 1 · Ziel ist die 1"; },

  /* ---------- Wertung ----------
     Nur die Zielzahl zaehlt; das Bed bestimmt die Punkte. */
  valueOf(t) {
    const s = segOf(t);
    if ((s.number || 0) !== this.g.hole) return null;      // falsche Zahl oder daneben
    if ((s.multiplier || 0) === 3) return 1;               // Hole-in-One
    if ((s.multiplier || 0) === 2) return 2;
    return s.bed === "SingleOuter" ? 4 : 3;
  },

  // Ergebnis der laufenden Aufnahme: bester Pfeil, ggf. Hattrick-Bonus
  evalHole(darts) {
    const hits = darts.map((t) => this.valueOf(t)).filter((v) => v !== null);
    let score = hits.length ? Math.min(...hits) : C.miss;
    const beds = darts.map((t) => (this.valueOf(t) === null ? null : segOf(t).bed));
    const hat = darts.length === UI.dartsPerTurn && beds[0] && beds.every((b) => b === beds[0]);
    if (hat) score = Math.max(0, score - 1);
    return { score, hat, miss: !hits.length };
  },

  holeText(e) {
    const g = this.g;
    return e.hat ? `Hattrick – ein Punkt Abzug · Loch ${g.hole}: ${e.score}`
      : e.miss ? `Ziel ${g.hole} nicht getroffen · ${C.miss} Punkte`
      : `Loch ${g.hole}: ${e.score} ${e.score === 1 ? "(Hole-in-One!)" : "Punkte"}`;
  },

  onTurn(darts) {
    const g = this.g;
    const e = this.evalHole(darts);
    g.cards[g.thrower][g.hole - 1] = e.score;
    g.total[g.thrower] += e.score;
    g.lastText = this.holeText(e);
    return { main: this.name(g.thrower) + (e.score === 0 ? " – perfekt!" : ""),
             sub: g.lastText, cue: e.score <= 1 ? "win" : "turn" };
  },

  onRound() {
    const g = this.g;
    const a = g.cards[0][g.hole - 1], b = g.cards[1][g.hole - 1];
    g.starter = a === b ? g.starter : (a < b ? 0 : 1);     // besseres Loch schlaegt ab
    g.thrower = g.starter;

    if (g.hole >= g.holes) {
      const w = this.leader(g.total, "low");
      return this.finish(w === null ? "Unentschieden" : this.name(w) + " gewinnt",
        `${g.total[0]} : ${g.total[1]} Punkte nach ${g.holes} Löchern`);
    }
    g.hole++;
    this.next(g.lastText.split(" · ")[0] + ` · ${a} : ${b}`,
      `Loch ${g.hole} · Ziel ist die ${g.hole} · ${this.name(g.starter)} schlägt ab`);
  },

  /* ---------- Anzeige ---------- */
  paint(layer) {
    const g = this.g;
    const w = numberWedge(g.hole, R.obull, R.dOut, "#ffffff", 0.22);
    if (!w) return;
    layer.appendChild(w);
    [[R.tIn, R.tOut], [R.dIn, R.dOut]].forEach(([r0, r1]) =>
      layer.appendChild(numberWedge(g.hole, r0, r1, UI.accent, 0.55)));
  },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Runde beendet" : `Loch ${g.hole} / ${g.holes} · Ziel ${g.hole}`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.total, "low");
    const e = this.evalHole(this.pending);
    return `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile)` +
      (this.pending.length ? ` · aktuell ${e.score}` : "");
  },

  stat(p) {
    const g = this.g;
    const played = g.cards[p].filter((v) => v !== undefined).length;
    return { total: g.total[p], info: this.isBull() ? "–" : `${played} von ${g.holes} Löchern` };
  },

  /* Scorecard: die Loecher stehen untereinander, ein Block je Neun.
     So bleibt jede Zelle gross genug zum Lesen, statt 18 Spalten zu quetschen. */
  shortName(p) { return this.name(p).trim().split(/\s+/)[0].slice(0, 7); },

  cardCell(p, i, extra) {
    const v = this.g.cards[p][i];
    const cls = v === undefined ? "open" : v === 0 ? "ace" : v === 1 ? "hio" : v >= C.miss ? "bad" : "";
    return `<td class="v ${cls}${extra}">${v === undefined ? "·" : v}</td>`;
  },

  /* Eine Lochzeile: Nummer + Wert je Spieler. Das laufende Loch liegt auf einem Band. */
  holeRow(i) {
    const g = this.g;
    if (i >= g.holes) return `<td class="pad"></td><td class="pad"></td><td class="pad"></td>`;
    const now = g.phase !== "done" && i === g.hole - 1 ? " now" : "";
    return `<td class="h${now}">${i + 1}</td>` +
           this.cardCell(0, i, now) +
           this.cardCell(1, i, now + (now ? " nowEnd" : ""));
  },

  sumOf(p, from, to) {
    return this.g.cards[p].slice(from, to).reduce((a, v) => a + (v || 0), 0);
  },

  sideHtml() {
    const g = this.g, split = g.holes > 9;
    const rows = split ? Math.ceil(g.holes / 2) : g.holes;
    const gap = split ? `<td class="gap"></td>` : "";
    const head = (label) => `<th class="h">${esc(label)}</th>` +
      `<th class="n p0">${esc(this.shortName(0))}</th>` +
      `<th class="n p1">${esc(this.shortName(1))}</th>`;

    let html = `<tr>${head("Loch")}${split ? `<th class="gap"></th>${head("Loch")}` : ""}</tr>`;
    for (let i = 0; i < rows; i++) {
      html += `<tr>${this.holeRow(i)}` +
              (split ? gap + this.holeRow(rows + i) : "") + `</tr>`;
    }
    /* Fusszeile: links die Summe der ersten Neun, rechts das Gesamtergebnis. */
    const sumRow = (label, from, to, cls) =>
      `<td class="h ${cls}">${label}</td>` +
      `<td class="v ${cls}">${this.sumOf(0, from, to)}</td>` +
      `<td class="v ${cls}">${this.sumOf(1, from, to)}</td>`;
    html += `<tr class="tot">` + sumRow(split ? "Out" : "Σ", 0, rows, "sum") +
      (split ? gap + sumRow("Ges.", 0, g.holes, "sum ges") : "") + `</tr>`;
    return html;
  },

  box(t) {
    const v = this.valueOf(t), nm = nameOf(t);
    if (v === null) return { main: "–", sub: nm + " · daneben", cls: "dead" };
    return { main: v, sub: nm + (v === 1 ? " · Hole-in-One" : "") };
  },
});
