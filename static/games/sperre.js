/* Sperrzahl – 501 mit einer Zahl, die gerade nicht zaehlt.

   Vor jeder Runde wird eine der 20 Zahlen ausgelost und gesperrt: sie gilt
   fuer BEIDE Spieler und fuer die ganze Runde (also je eine Aufnahme pro
   Spieler). Treffer auf die gesperrte Zahl zaehlen nicht – wahlweise machen
   sie die ganze Aufnahme kaputt. Sonst laeuft alles wie im 501: herunter auf
   genau null, auf Wunsch mit Double-Out, Bust bleibt Bust.

   Der Reiz: die Standardstrasse ueber die 20 ist immer wieder zu, man muss
   auf 19/18/17 ausweichen und sein Finish umbauen, wenn das noetige Doppel
   gerade gesperrt ist.

   Muster A: waehrend der Aufnahme wird nichts in this.g geschrieben. Die
   Sperrzahl faellt nur zwischen den Runden (roll()), nie waehrend einer
   Aufnahme – so bleibt die Vorschau in evalTurn() frei von Zufall, und
   korrigierte oder von Hand gesetzte Pfeile wirken sich richtig aus. */
import { defineGame, OTHER } from "../core/game.js";
import { ORDER, R, nameOf, numberWedge, scoreOf, segOf, wedge } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "sperre",
  title: "Sperrzahl",
  icon: "banned",
  group: "klassisch",
  blurb: "501 mit Haken: jede Runde ist eine ausgeloste Zahl gesperrt – Treffer darauf zählen nicht.",
  rules: [
    "Wie 501: Ausbullen, dann beide von der Startzahl genau auf null herunter.",
    "Vor jeder Runde wird eine der 20 Zahlen ausgelost und gesperrt – dieselbe für beide Spieler.",
    "Gesperrt ist die ganze Zahl: Single, Double und Triple. Bull und Bullseye werden nie gesperrt.",
    "Ein Pfeil auf die gesperrte Zahl zählt nicht – er ist trotzdem weg. Wahlweise macht er die ganze Aufnahme kaputt (einstellbar).",
    "Eine Runde ist eine Aufnahme je Spieler; danach wird neu ausgelost. Dieselbe Zahl kommt nicht zweimal hintereinander.",
    "Mit Double-Out muss der letzte Pfeil ein Doppel sein – ist genau dieses Doppel gesperrt, muss man umbauen oder eine Runde warten.",
    "Bust: unter null, genau 1 (bei Double-Out) oder null ohne Doppel – der Stand vor der Aufnahme bleibt, die restlichen Pfeile verfallen.",
    "Wer zuerst auf null ist, gewinnt das Leg. Das nächste Leg beginnt der Verlierer.",
  ],
  setup: [
    { key: "start", type: "select", label: "Startpunkte", options: [301, 501, 701], def: GAME.sperre.start },
    { key: "doubleOut", type: "check", label: "Double-Out", def: GAME.sperre.doubleOut },
    { key: "penalty", type: "select", label: "Treffer auf die Sperrzahl",
      options: [["zero", "zählt nicht"], ["bust", "macht die Aufnahme kaputt"]], def: GAME.sperre.penalty },
  ],
  stats: [
    { key: "score", kind: "big", init: String(GAME.sperre.start) },
    { key: "avg", kind: "small", init: "Ø –" },
    { key: "legs", kind: "small", init: "Legs 0" },
  ],
  side: { title: "Aufnahmen", kind: "list" },
  buttons: [{ key: "newLeg", label: "Neues Leg", hidden: true, on() { this.nextLeg(); } }],

  newState(cfg) {
    return { score: [cfg.start, cfg.start], darts: [0, 0], legs: [0, 0],
             blocked: null, round: 1, said: "", log: [] };
  },

  onStart(starter) { this.resetLeg(starter); },
  startNote() { return `${this.g.start} · gesperrt: ${this.g.blocked}`; },

  /* ---------- Leg ---------- */
  resetLeg(starter) {
    const g = this.g;
    g.score = [g.start, g.start];
    g.darts = [0, 0];
    g.starter = g.thrower = starter;
    g.firstDone = false;
    g.turns = [[], []];
    g.round = 1;
    g.said = "";
    g.blocked = null;
    this.roll();
    this.clearTurn();
  },

  nextLeg() {
    this.resetLeg(this.g.legLoser);
    this.g.phase = "play";
    this.next(this.name(this.g.thrower) + " beginnt",
      `${this.g.start} · gesperrt: ${this.g.blocked}`);
  },

  /* Neue Sperrzahl – nie zweimal dieselbe hintereinander. */
  roll() {
    const g = this.g;
    let n = g.blocked;
    while (n === g.blocked) n = ORDER[Math.floor(Math.random() * ORDER.length)];
    g.blocked = n;
  },

  /* ---------- Wertung ---------- */
  isDouble(t) { return (segOf(t).multiplier || 0) === 2; },
  isBlocked(t) {
    const s = segOf(t);
    return (s.multiplier || 0) > 0 && (s.number || 0) === this.g.blocked;
  },

  /* Reine Funktion: die Aufnahme auf den Stand des Werfers anwenden.
     Der Startwert ist g.score[thrower] – der bleibt waehrend der Aufnahme
     unangetastet, darum stimmt die Vorschau auch nach einer Korrektur. */
  evalTurn(darts) {
    const g = this.g;
    let rest = g.score[g.thrower], bust = false, out = false, used = 0;
    const marks = [];
    for (const t of darts) {
      if (bust || out) { marks.push({ kind: "dead" }); continue; }
      used++;
      if (this.isBlocked(t)) {                       // gesperrte Zahl
        if (g.penalty === "bust") { bust = true; marks.push({ kind: "blockBust" }); }
        else marks.push({ kind: "block", rest });
        continue;
      }
      const r = rest - scoreOf(t);
      if (r < 0 || (g.doubleOut && r === 1) || (r === 0 && g.doubleOut && !this.isDouble(t))) {
        bust = true;
        marks.push({ kind: "bust" });
      } else {
        rest = r;
        out = rest === 0;
        marks.push({ kind: out ? "out" : "ok", rest });
      }
    }
    return { rest, bust, out, used, marks, start: g.score[g.thrower] };
  },

  live() { return this.evalTurn(this.g.phase === "play" ? this.pending : []); },

  /* Bust, Checkout und gesperrte Treffer sofort melden. Gewertet wird dabei
     nichts – das passiert erst in onTurn ueber evalTurn(). */
  onDart() {
    const g = this.g;
    const e = this.live();
    const m = e.marks[e.marks.length - 1] || {};
    if (m.kind === "block" || m.kind === "blockBust") {
      play("miss");
      this.flash("Gesperrt", `Die ${g.blocked} zählt in dieser Runde nicht` +
        (m.kind === "blockBust" ? " – Aufnahme ist hin" : ""));
      if (m.kind === "blockBust") g.said = "bust";
      return;
    }
    const key = e.bust ? "bust" : e.out ? "out" : "";
    if (!key || key === g.said) return;
    g.said = key;
    if (e.bust) { this.flash("BUST", `${this.name(g.thrower)} bleibt bei ${e.start}`); play("miss"); }
    else { this.flash("Checkout!", `${this.name(g.thrower)} gewinnt das Leg`); play("win"); }
  },

  /* ---------- Aufnahme ---------- */
  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const e = this.evalTurn(darts);
    const blocked = darts.filter((t) => this.isBlocked(t)).length;
    g.darts[p] += e.used;
    if (!e.bust) g.score[p] = e.rest;
    g.log.unshift({ p, round: g.round, blocked: g.blocked, hit: this.hits(darts),
      sum: e.bust ? 0 : e.start - e.rest, bust: e.bust, hits: blocked, rest: g.score[p] });
    g.said = "";

    if (e.out) {                                     // Leg gewonnen
      g.legs[p]++;
      g.legLoser = OTHER(p);                         // der Verlierer beginnt das naechste Leg
      this.finish(this.name(p) + " gewinnt das Leg",
        `Legs ${g.legs[0]} : ${g.legs[1]} · "Neues Leg" startet die nächste Runde`);
      return null;
    }
    return {
      main: `${this.name(p)}: ` + (e.bust ? "Bust" : `${e.start - e.rest} Punkte`),
      sub: `Rest ${g.score[p]}` + (blocked ? ` · ${blocked}x auf die gesperrte ${g.blocked}` : "") +
        ` · ${this.name(OTHER(p))} ist dran`,
      cue: e.bust ? "miss" : "turn",
    };
  },

  /* ---------- Runde: neue Sperrzahl ---------- */
  onRound() {
    const g = this.g;
    g.round++;
    g.thrower = g.starter;
    this.roll();
    this.next(`Gesperrt: ${g.blocked}`,
      `Runde ${g.round} · ${this.name(g.thrower)} ist dran · ` +
      `${g.score[0]} : ${g.score[1]}`);
  },

  /* ---------- Anzeige ---------- */
  // Der Knopf haengt allein am Zustand – so stimmt er auch nach "Aufnahme zurueck".
  afterRender() { this.el("NewLeg").hidden = this.g.phase !== "done"; },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Leg beendet"
      : `${g.start} · Runde ${g.round} · gesperrt: ${g.blocked}`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return `Legs ${g.legs[0]} : ${g.legs[1]}`;
    const e = this.live();
    return `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile)` +
      (this.pending.length ? (e.bust ? " · BUST" : ` · Rest ${e.rest}`) : "") +
      ` · ${g.blocked} ist gesperrt`;
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const e = bull ? null : this.live();
    const mine = !bull && g.phase === "play" && p === g.thrower && e && !e.bust;
    return {
      score: bull ? g.start : (mine ? e.rest : g.score[p]),
      legs: "Legs " + g.legs[p],
      avg: "Ø " + (g.darts[p] ? ((g.start - g.score[p]) / g.darts[p] * 3).toFixed(1) : "–"),
    };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p,
      `R${l.round} <span style="color:${UI.bad}">⊘${l.blocked}</span> ${l.hit} = ` +
      (l.bust ? "<b>Bust</b>" : l.sum) +
      (l.hits ? ` <span style="color:${UI.bad}">(${l.hits}x gesperrt)</span>` : "") +
      ` → ${l.rest}`)).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    const nm = nameOf(t);
    if (m.kind === "block") return { main: 0, sub: nm + " · gesperrt", cls: "dead" };
    if (m.kind === "blockBust") return { main: `<span style="color:${UI.bad}">Bust</span>`, sub: nm + " · gesperrt", cls: "dead" };
    if (m.kind === "bust") return { main: `<span style="color:${UI.bad}">Bust</span>`, sub: nm, cls: "dead" };
    if (m.kind === "dead") return { main: "–", sub: nm + " · verfällt", cls: "dead" };
    if (m.kind === "out") return { main: `<span style="color:${UI.good}">0</span>`, sub: nm + " · aus!" };
    return { main: scoreOf(t), sub: nm };
  },

  /* Die gesperrte Zahl wird abgedeckt und rot umrandet – man soll sie schon
     beim Zielen sehen, nicht erst an der Anzeige unter der Scheibe. */
  paint(layer) {
    const g = this.g;
    const i = ORDER.indexOf(g.blocked);
    if (i < 0) return;
    const cover = numberWedge(g.blocked, R.obull, R.dOut, "#05070c", 0.72);
    if (cover) layer.appendChild(cover);
    layer.appendChild(wedge(R.obull, R.dOut, i * 18 - 9, i * 18 + 9, "none",
      { stroke: UI.bad, "stroke-width": 0.012, opacity: 0.85 }));
  },
});
