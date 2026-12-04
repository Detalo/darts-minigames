/* 501 – klassisch, mit Ausbullen und wahlweise Double-Out. */
import { defineGame, OTHER } from "../core/game.js";
import { nameOf, scoreOf, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "x01",
  title: String(GAME.x01.start),
  icon: "countdown",
  group: "klassisch",
  blurb: `Klassisch für zwei Spieler: Ausbullen, dann von ${GAME.x01.start} herunter.`,
  rules: [
    "Ausbullen: je ein Pfeil, näher am Bull beginnt.",
    "Beide starten bei 501, jede Aufnahme (3 Pfeile) wird abgezogen.",
    "Wer zuerst genau 0 erreicht, gewinnt das Leg – mit Double-Out muss der letzte Pfeil ein Doppel sein (Bullseye zählt als Doppel).",
    "Bust: unter 0, genau 1 (bei Double-Out) oder 0 ohne Doppel – der Stand vor der Aufnahme bleibt, die restlichen Pfeile verfallen.",
    "Das nächste Leg beginnt der Verlierer des vorigen.",
  ],
  setup: [{ key: "doubleOut", type: "check", label: "Double-Out", def: true }],
  stats: [
    { key: "score", kind: "big", init: 501 },
    { key: "avg", kind: "small", init: "Ø –" },
    { key: "legs", kind: "small", init: "Legs 0" },
  ],
  side: { title: "Aufnahmen", kind: "list" },
  buttons: [{ key: "newLeg", label: "Neues Leg", hidden: true, on() { this.nextLeg(); } }],

  newState(cfg) {
    return { score: [cfg.start, cfg.start], darts: [0, 0], legs: [0, 0],
             turnStart: cfg.start, said: "", log: [] };
  },

  onStart(starter) { this.resetLeg(starter); },

  /* ---------- Leg ---------- */
  resetLeg(starter) {
    const g = this.g;
    g.score = [g.start, g.start];
    g.darts = [0, 0];
    g.starter = g.thrower = starter;
    g.turnStart = g.start;
    g.said = "";
    this.clearTurn();
  },

  nextLeg() {
    this.resetLeg(this.g.legLoser);
    this.g.phase = "play";
    this.next(this.name(this.g.thrower) + " beginnt", this.title + " – los geht's");
  },

  startNote() { return this.title; },

  /* ---------- Wertung ---------- */
  isDouble(t) { return (segOf(t).multiplier || 0) === 2; },

  // Aufnahme durchrechnen: Reststand, Bust und Checkout
  evalTurn(darts) {
    const g = this.g;
    let rest = g.turnStart, bust = false, out = false, used = 0;
    for (const t of darts) {
      if (bust || out) break;
      used++;
      const r = rest - scoreOf(t);
      if (r < 0 || (g.doubleOut && r === 1) || (r === 0 && g.doubleOut && !this.isDouble(t))) bust = true;
      else { rest = r; if (rest === 0) out = true; }
    }
    return { rest, bust, out, used };
  },

  // Bust/Checkout sofort melden, sobald der Pfeil erkannt wird
  onDart() {
    const g = this.g;
    const e = this.evalTurn(this.pending);
    const key = e.bust ? "bust" : e.out ? "out" : "";
    if (!key || key === g.said) return;
    g.said = key;
    if (e.bust) { this.flash("BUST", `${this.name(g.thrower)} bleibt bei ${g.turnStart}`); play("miss"); }
    else { this.flash("Checkout!", `${this.name(g.thrower)} gewinnt das Leg`); play("win"); }
  },

  onTurnEnd(darts) {
    const g = this.g;
    const e = this.evalTurn(darts);
    g.darts[g.thrower] += e.used;
    if (!e.bust) g.score[g.thrower] = e.rest;
    g.log.unshift({ p: g.thrower, hit: this.hits(darts), sum: e.bust ? 0 : g.turnStart - e.rest,
      bust: e.bust, rest: g.score[g.thrower] });
    g.said = "";

    if (e.out) {                                  // Leg gewonnen
      g.legs[g.thrower]++;
      g.legLoser = OTHER(g.thrower);              // Verlierer beginnt das naechste Leg
      this.finish(this.name(g.thrower) + " gewinnt das Leg",
        `Legs ${g.legs[0]} : ${g.legs[1]} · "Neues Leg" startet die nächste Runde`);
      return;
    }

    g.thrower = OTHER(g.thrower);
    g.turnStart = g.score[g.thrower];
    this.next(this.name(g.thrower) + " ist dran", `Rest ${g.score[g.thrower]} · Scheibe ist frei`);
  },

  /* ---------- Anzeige ---------- */
  // Der Knopf haengt allein am Zustand – so stimmt er auch nach "Aufnahme zurueck".
  afterRender() { this.el("NewLeg").hidden = this.g.phase !== "done"; },

  phaseText() { return this.g.phase === "done" ? "Leg beendet" : this.title; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "–";
    const e = this.evalTurn(this.pending);
    return `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile)` +
      (this.pending.length ? (e.bust ? " · BUST" : ` · Rest ${e.rest}`) : "");
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const e = bull ? null : this.evalTurn(this.pending);
    const live = (!bull && g.phase === "play" && p === g.thrower && e && !e.bust) ? e.rest : g.score[p];
    return {
      score: bull ? g.start : live,
      legs: "Legs " + g.legs[p],
      avg: "Ø " + (g.darts[p] ? ((g.start - g.score[p]) / g.darts[p] * 3).toFixed(1) : "–"),
    };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines).map((l) =>
      this.li(l.p, `${l.hit} = ` + (l.bust ? "<b>Bust</b>" : l.sum) + ` → ${l.rest}`)).join("");
  },

  box(t, i) {
    const e = this.evalTurn(this.pending);
    return { main: scoreOf(t), sub: nameOf(t), cls: e.bust && i >= e.used - 1 ? "dead" : "" };
  },
});
