/* 501 – classic, with a bull-off and optional Double-Out.

   With more players the leg is played to the end: whoever reaches zero has their
   place and drops out, the others play on for the remaining places until only
   one is left. The first one out wins the leg, the last one throws first in the
   next. */
import { defineGame } from "../core/game.js";
import { nameOf, scoreOf, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "x01",
  title: String(GAME.x01.start),
  icon: "countdown",
  group: "classic",
  players: [1, 4],
  blurb: `The classic: from ${GAME.x01.start} down to zero.`,
  rules: [
    "Bull-off: one dart each, closest to the bull throws first – play then goes round in that order.",
    `Everyone starts on ${GAME.x01.start}; each visit (3 darts) is subtracted.`,
    "First to reach exactly 0 wins the leg – with Double-Out the last dart must be a double (Bullseye counts as a double).",
    "With more players the leg is played to the end: whoever reaches 0 has their place, the others play on for the remaining places until only one is left.",
    "Bust: below 0, exactly 1 (with Double-Out) or 0 without a double – the score reverts to before the visit and the remaining darts are lost.",
    "The last player of the previous leg throws first in the next one.",
  ],
  setup: [
    { key: "start", type: "select", label: "Start score", options: [301, 501, 701, 1001], def: GAME.x01.start },
    { key: "doubleOut", type: "check", label: "Double-Out", def: true },
  ],
  stats: [
    { key: "score", kind: "big", init: GAME.x01.start },
    { key: "avg", kind: "small" },
    { key: "legs", kind: "small" },
  ],
  side: { title: "Visits", kind: "list" },
  buttons: [{ key: "newLeg", label: "New leg", hidden: true, on() { this.nextLeg(); } }],

  newState(cfg) {
    return { score: this.arr(cfg.start), darts: this.arr(0), legs: this.arr(0),
             place: this.arr(null), finished: [], turnStart: cfg.start, said: "", log: [] };
  },

  /* Whoever has already reached zero does not throw again in this leg. */
  isOut(p) { return this.g.place && this.g.place[p] != null; },

  onStart(starter) { this.resetLeg(starter); },

  /* ---------- Leg ---------- */
  resetLeg(starter) {
    const g = this.g;
    g.score = this.arr(g.start);
    g.darts = this.arr(0);
    g.place = this.arr(null);
    g.finished = [];
    g.starter = g.thrower = starter;
    g.turnStart = g.start;
    g.said = "";
    this.clearTurn();
  },

  nextLeg() {
    this.resetLeg(this.g.legLoser);
    this.g.phase = "play";
    this.next(`New leg – ${this.name(this.g.thrower)} to throw first`,
      this.n() > 1 ? `Everyone back on ${this.g.start}` : `Back on ${this.g.start}`);
  },

  startNote() { return this.g.doubleOut ? "Double-Out" : ""; },

  /* "1. Ann · 2. Ben · 3. Cleo · " – only with more players; with two the win says it all. */
  placesText() {
    const g = this.g;
    if (this.n() <= 2) return "";
    return g.finished.map((p, i) => `${i + 1}. ${this.name(p)}`).join(" · ") + " · ";
  },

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
    if (e.bust) {
      this.flash("Bust", `${this.name(g.thrower)} stays on ${g.turnStart} – the remaining darts do not count`);
      play("miss");
    }
    else {
      const first = !g.finished.length;
      this.flash("Checkout!", `${this.name(g.thrower)} ` +
        (first ? "wins the leg" : `takes place ${g.finished.length + 1}`));
      play("win");
    }
  },

  onTurnEnd(darts) {
    const g = this.g;
    const e = this.evalTurn(darts);
    g.darts[g.thrower] += e.used;
    if (!e.bust) g.score[g.thrower] = e.rest;
    g.log.unshift({ p: g.thrower, hit: this.hits(darts), sum: e.bust ? 0 : g.turnStart - e.rest,
      bust: e.bust, rest: g.score[g.thrower] });
    g.said = "";

    if (e.out) {                                  // reached zero: give out a place
      const p = g.thrower;
      g.finished.push(p);
      g.place[p] = g.finished.length;
      if (g.finished.length === 1) g.legs[p]++;
      const rest = this.active();
      if (rest.length <= 1) {                     // leg over
        rest.forEach((q) => { g.finished.push(q); g.place[q] = g.finished.length; });
        const winner = g.finished[0];
        g.legLoser = g.finished[g.finished.length - 1];   // the last one throws first in the next leg
        this.finish(this.n() === 1 ? `Leg done in ${g.darts[winner]} darts` : this.name(winner) + " wins the leg",
          this.placesText() + `Legs ${this.stand(g.legs)} · "New leg" starts the next one`);
        return;
      }
      g.thrower = this.after(p);
      g.turnStart = g.score[g.thrower];
      this.next(`${this.name(g.thrower)} to throw`,
        `${this.name(p)} is out – place ${g.place[p]}`, "win");
      return;
    }

    const p = g.thrower, sum = e.bust ? "Bust" : `${g.log[0].sum} points`;
    g.thrower = this.after(p);
    g.turnStart = g.score[g.thrower];
    // Below it the previous player's result and what they have left – the next
    // player's score is shown on their card.
    this.next(this.name(g.thrower) + " to throw",
      (this.n() > 1 ? `${this.name(p)}: ` : "") + `${sum} · ${g.score[p]} left`,
      e.bust ? "miss" : "turn");
  },

  /* ---------- Display ---------- */
  // The button depends only on the state – so it is still right after "Undo visit".
  afterRender() { this.el("NewLeg").hidden = this.g.phase !== "done"; },

  phaseText() { return this.g.phase === "done" ? "Leg over" : ""; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "";
    const e = this.evalTurn(this.pending);
    // The remaining score is shown large on the player card, here only a bust.
    return this.pending.length && e.bust ? "BUST" : "";
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const e = bull ? null : this.evalTurn(this.pending);
    const live = (!bull && g.phase === "play" && p === g.thrower && e && !e.bust) ? e.rest : g.score[p];
    return {
      score: bull ? g.start : (g.place[p] != null && g.phase === "play" ? "#" + g.place[p] : live),
      // Empty values stay empty – the line then disappears (style.css).
      legs: g.legs.some((v) => v) ? "Legs " + g.legs[p] : "",
      avg: g.darts[p] ? "Avg " + ((g.start - g.score[p]) / g.darts[p] * 3).toFixed(1) : "",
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
