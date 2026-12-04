/* Lockout – 501 with one number that does not count right now.

   Before each round one of the 20 numbers is drawn and locked: it applies
   to ALL players and to the whole round (one visit per player). With more
   players the places are played out to the end, as in 501. Hits on
   the locked number do not count – optionally they ruin the whole visit.
   Everything else works as in 501: down to exactly zero, Double-Out if
   wanted, a bust is a bust.

   The appeal: the usual route via the 20 keeps getting closed, so you have
   to switch to 19/18/17 and rework your finish when the double you need
   is locked.

   Pattern A: nothing is written to this.g during a visit. The locked number
   only changes between rounds (roll()), never during a visit – so the
   preview in evalTurn() stays free of randomness, and corrected or manually
   placed darts are handled correctly. */
import { defineGame } from "../core/game.js";
import { ORDER, R, nameOf, numberWedge, scoreOf, segOf, wedge } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "lockout",
  title: "Lockout",
  icon: "banned",
  group: "classic",
  players: [1, 4],
  blurb: "Like 501, but each round one number does not count.",
  rules: [
    "As in 501: bull-off, then everyone counts down from the start score to exactly zero.",
    "Before each round one of the 20 numbers is drawn and locked – the same one for all players.",
    "The whole number is locked: Single, Double and Triple. Bull and Bullseye are never locked.",
    "A dart on the locked number scores nothing – and it is still used up. Optionally it ruins the whole visit (configurable).",
    "A round is one visit per player; then a new number is drawn. The same number never comes up twice in a row.",
    "With Double-Out the last dart must be a double – if that exact double is locked, you have to set up another finish or wait a round.",
    "Bust: below zero, exactly 1 (with Double-Out) or zero without a double – the score reverts to before the visit and the remaining darts are lost.",
    "First to zero wins the leg. With more players the others play on for the remaining places until only one is left.",
    "The last player of the previous leg throws first in the next one.",
  ],
  setup: [
    { key: "start", type: "select", label: "Start score", options: [301, 501, 701], def: GAME.lockout.start },
    { key: "doubleOut", type: "check", label: "Double-Out", def: GAME.lockout.doubleOut },
    { key: "penalty", type: "select", label: "Hit on the locked number",
      options: [["zero", "scores nothing"], ["bust", "ruins the visit"]], def: GAME.lockout.penalty },
  ],
  stats: [
    { key: "score", kind: "big", init: String(GAME.lockout.start) },
    { key: "avg", kind: "small" },
    { key: "legs", kind: "small" },
  ],
  side: { title: "Visits", kind: "list" },
  buttons: [{ key: "newLeg", label: "New leg", hidden: true, on() { this.nextLeg(); } }],

  newState(cfg) {
    return { score: this.arr(cfg.start), darts: this.arr(0), legs: this.arr(0),
             place: this.arr(null), finished: [], blocked: null, round: 1, said: "", log: [] };
  },

  /* Whoever has already reached zero does not throw again in this leg. */
  isOut(p) { return this.g.place && this.g.place[p] != null; },

  placesText() {
    const g = this.g;
    if (this.n() <= 2) return "";
    return g.finished.map((p, i) => `${i + 1}. ${this.name(p)}`).join(" · ") + " · ";
  },

  onStart(starter) { this.resetLeg(starter); },
  startNote() { return `the ${this.g.blocked} is locked`; },

  /* ---------- Leg ---------- */
  resetLeg(starter) {
    const g = this.g;
    g.score = this.arr(g.start);
    g.darts = this.arr(0);
    g.place = this.arr(null);
    g.finished = [];
    this.startRound(starter);
    g.round = 1;
    g.said = "";
    g.blocked = null;
    this.roll();
    this.clearTurn();
  },

  nextLeg() {
    this.resetLeg(this.g.legLoser);
    this.g.phase = "play";
    this.next(`New leg – ${this.name(this.g.thrower)} to throw first`,
      `Everyone back on ${this.g.start} · the ${this.g.blocked} is locked`);
  },

  /* New locked number – never the same one twice in a row. */
  roll() {
    const g = this.g;
    let n = g.blocked;
    while (n === g.blocked) n = ORDER[Math.floor(Math.random() * ORDER.length)];
    g.blocked = n;
  },

  /* ---------- Scoring ---------- */
  isDouble(t) { return (segOf(t).multiplier || 0) === 2; },
  isBlocked(t) {
    const s = segOf(t);
    return (s.multiplier || 0) > 0 && (s.number || 0) === this.g.blocked;
  },

  /* Pure function: apply the visit to the thrower's score.
     The starting value is g.score[thrower] – it is left untouched during the
     visit, so the preview stays right even after a correction. */
  evalTurn(darts) {
    const g = this.g;
    let rest = g.score[g.thrower], bust = false, out = false, used = 0;
    const marks = [];
    for (const t of darts) {
      if (bust || out) { marks.push({ kind: "dead" }); continue; }
      used++;
      if (this.isBlocked(t)) {                       // locked number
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

  /* Announce bust, checkout and locked hits straight away. Nothing is scored
     here – that only happens in onTurn via evalTurn(). */
  onDart() {
    const g = this.g;
    const e = this.live();
    const m = e.marks[e.marks.length - 1] || {};
    if (m.kind === "block" || m.kind === "blockBust") {
      play("miss");
      this.flash(`The ${g.blocked} is locked`, m.kind === "blockBust"
        ? "The whole visit does not count" : "This dart does not count");
      if (m.kind === "blockBust") g.said = "bust";
      return;
    }
    const key = e.bust ? "bust" : e.out ? "out" : "";
    if (!key || key === g.said) return;
    g.said = key;
    if (e.bust) {
      this.flash("Bust", `${this.name(g.thrower)} stays on ${e.start} – the remaining darts do not count`);
      play("miss");
    }
    else {
      this.flash("Checkout!", `${this.name(g.thrower)} ` +
        (!g.finished.length ? "wins the leg" : `takes place ${g.finished.length + 1}`));
      play("win");
    }
  },

  /* ---------- Visit ---------- */
  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const e = this.evalTurn(darts);
    const blocked = darts.filter((t) => this.isBlocked(t)).length;
    g.darts[p] += e.used;
    if (!e.bust) g.score[p] = e.rest;
    g.log.unshift({ p, round: g.round, blocked: g.blocked, hit: this.hits(darts),
      sum: e.bust ? 0 : e.start - e.rest, bust: e.bust, hits: blocked, rest: g.score[p] });
    g.said = "";

    if (e.out) {                                     // reached zero: give out a place
      g.finished.push(p);
      g.place[p] = g.finished.length;
      if (g.finished.length === 1) g.legs[p]++;
      const rest = this.active();
      if (rest.length <= 1) {                        // leg over
        rest.forEach((q) => { g.finished.push(q); g.place[q] = g.finished.length; });
        g.legLoser = g.finished[g.finished.length - 1];   // the last one throws first in the next leg
        this.finish(this.n() === 1 ? `Leg done in ${g.darts[g.finished[0]]} darts` : this.name(g.finished[0]) + " wins the leg",
          this.placesText() + `Legs ${this.stand(g.legs)} · "New leg" starts the next one`);
        return null;
      }
      return { main: `${this.name(p)} is out – place ${g.place[p]}`, cue: "win" };
    }
    return {
      main: `${this.name(p)}: ` + (e.bust ? "Bust" : `${e.start - e.rest} points`),
      sub: `${g.score[p]} left` + (blocked ? ` · ${blocked}× on the locked ${g.blocked}` : ""),
      cue: e.bust ? "miss" : "turn",
    };
  },

  /* ---------- Round: new locked number ---------- */
  onRound() {
    const g = this.g;
    g.round++;
    this.startRound(g.starter);
    this.roll();
    this.next(`Round ${g.round}: the ${g.blocked} is locked`,
      `${this.name(g.thrower)} to throw first · Score ${this.stand(g.score)}`);
  },

  /* ---------- Display ---------- */
  // The button depends only on the state – so it is still right after "Undo visit".
  afterRender() { this.el("NewLeg").hidden = this.g.phase !== "done"; },

  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Leg over"
      : `Round ${g.round} · the ${g.blocked} is locked`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return `Legs ${this.stand(g.legs)}`;
    const e = this.live();
    // The remaining score and the locked number are already on the card and in the header.
    return this.pending.length && e.bust ? "BUST" : "";
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const e = bull ? null : this.live();
    const mine = !bull && g.phase === "play" && p === g.thrower && e && !e.bust;
    return {
      score: bull ? g.start : (g.place[p] != null && g.phase === "play" ? "#" + g.place[p] : (mine ? e.rest : g.score[p])),
      // Empty values stay empty – the line then disappears (style.css).
      legs: g.legs.some((v) => v) ? "Legs " + g.legs[p] : "",
      avg: g.darts[p] ? "Avg " + ((g.start - g.score[p]) / g.darts[p] * 3).toFixed(1) : "",
    };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p,
      `R${l.round} <span style="color:${UI.bad}">⊘${l.blocked}</span> ${l.hit} = ` +
      (l.bust ? "<b>Bust</b>" : l.sum) +
      (l.hits ? ` <span style="color:${UI.bad}">(${l.hits}x locked)</span>` : "") +
      ` → ${l.rest}`)).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    const nm = nameOf(t);
    if (m.kind === "block") return { main: 0, sub: nm + " · locked", cls: "dead" };
    if (m.kind === "blockBust") return { main: `<span style="color:${UI.bad}">Bust</span>`, sub: nm + " · locked", cls: "dead" };
    if (m.kind === "bust") return { main: `<span style="color:${UI.bad}">Bust</span>`, sub: nm, cls: "dead" };
    if (m.kind === "dead") return { main: "–", sub: nm + " · lost", cls: "dead" };
    if (m.kind === "out") return { main: `<span style="color:${UI.good}">0</span>`, sub: nm + " · out!" };
    return { main: scoreOf(t), sub: nm };
  },

  /* The locked number is covered in dark blue and outlined in red – you should
     see it while aiming, not only in the display below the board. The same blue
     as the burnt fields in "Call Shot"; black got lost on the dark segments. */
  paint(layer) {
    const g = this.g;
    const i = ORDER.indexOf(g.blocked);
    if (i < 0) return;
    const cover = numberWedge(g.blocked, R.obull, R.dOut, "#1e3a8a", 0.85);
    if (cover) layer.appendChild(cover);
    layer.appendChild(wedge(R.obull, R.dOut, i * 18 - 9, i * 18 + 9, "none",
      { stroke: UI.bad, "stroke-width": 0.012, opacity: 0.85 }));
  },
});
