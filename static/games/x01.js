/* 501 – classic, with a bull-off and optional Double-Out. */
import { defineGame, OTHER } from "../core/game.js";
import { nameOf, scoreOf, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "x01",
  title: String(GAME.x01.start),
  icon: "countdown",
  group: "classic",
  blurb: `The classic for two players: bull-off, then count down from ${GAME.x01.start}.`,
  rules: [
    "Bull-off: one dart each, closest to the bull throws first.",
    "Both start on 501; each visit (3 darts) is subtracted.",
    "First to reach exactly 0 wins the leg – with Double-Out the last dart must be a double (Bullseye counts as a double).",
    "Bust: below 0, exactly 1 (with Double-Out) or 0 without a double – the score reverts to before the visit and the remaining darts are lost.",
    "The loser of the previous leg throws first in the next one.",
  ],
  setup: [{ key: "doubleOut", type: "check", label: "Double-Out", def: true }],
  stats: [
    { key: "score", kind: "big", init: 501 },
    { key: "avg", kind: "small", init: "Avg –" },
    { key: "legs", kind: "small", init: "Legs 0" },
  ],
  side: { title: "Visits", kind: "list" },
  buttons: [{ key: "newLeg", label: "New leg", hidden: true, on() { this.nextLeg(); } }],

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
    this.next(this.name(this.g.thrower) + " to throw first", this.title + " – game on");
  },

  startNote() { return this.title; },

  /* ---------- Scoring ---------- */
  isDouble(t) { return (segOf(t).multiplier || 0) === 2; },

  // Work out the visit: remaining score, bust and checkout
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

  // Announce bust/checkout as soon as the dart is detected
  onDart() {
    const g = this.g;
    const e = this.evalTurn(this.pending);
    const key = e.bust ? "bust" : e.out ? "out" : "";
    if (!key || key === g.said) return;
    g.said = key;
    if (e.bust) { this.flash("BUST", `${this.name(g.thrower)} stays on ${g.turnStart}`); play("miss"); }
    else { this.flash("Checkout!", `${this.name(g.thrower)} wins the leg`); play("win"); }
  },

  onTurnEnd(darts) {
    const g = this.g;
    const e = this.evalTurn(darts);
    g.darts[g.thrower] += e.used;
    if (!e.bust) g.score[g.thrower] = e.rest;
    g.log.unshift({ p: g.thrower, hit: this.hits(darts), sum: e.bust ? 0 : g.turnStart - e.rest,
      bust: e.bust, rest: g.score[g.thrower] });
    g.said = "";

    if (e.out) {                                  // leg won
      g.legs[g.thrower]++;
      g.legLoser = OTHER(g.thrower);              // the loser throws first in the next leg
      this.finish(this.name(g.thrower) + " wins the leg",
        `Legs ${g.legs[0]} : ${g.legs[1]} · "New leg" starts the next one`);
      return;
    }

    g.thrower = OTHER(g.thrower);
    g.turnStart = g.score[g.thrower];
    this.next(this.name(g.thrower) + " to throw", `${g.score[g.thrower]} left · board is clear`);
  },

  /* ---------- Display ---------- */
  // The button depends only on the state – so it is still right after "Undo visit".
  afterRender() { this.el("NewLeg").hidden = this.g.phase !== "done"; },

  phaseText() { return this.g.phase === "done" ? "Leg over" : this.title; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "–";
    const e = this.evalTurn(this.pending);
    return `${this.name(g.thrower)} to throw (${this.pending.length} / ${UI.dartsPerTurn} darts)` +
      (this.pending.length ? (e.bust ? " · BUST" : ` · ${e.rest} left`) : "");
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const e = bull ? null : this.evalTurn(this.pending);
    const live = (!bull && g.phase === "play" && p === g.thrower && e && !e.bust) ? e.rest : g.score[p];
    return {
      score: bull ? g.start : live,
      legs: "Legs " + g.legs[p],
      avg: "Avg " + (g.darts[p] ? ((g.start - g.score[p]) / g.darts[p] * 3).toFixed(1) : "–"),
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
