/* Campaign – conquer territories, build shields, attack neighbours. The 20
   numbers and the bull are territories. Whoever owns nothing yet may start
   anywhere; after that only on their own territories and their neighbours
   (left and right on the board). Anyone may attack the bull – whoever holds
   it may go anywhere.

   A hit counts with its ring (Single 1, Double 2, Triple 3; Bull 1,
   Bullseye 2): a free territory becomes yours with that many shields (at most
   3), one of your own gains shields, someone else's loses some. If it drops
   below zero, it is yours with the rest as shields; exactly zero frees it
   again. After the last round territories count, then shields.

   Pattern A: simulate() plays the darts through from g.land, it is
   committed in onTurn. */
import { defineGame } from "../core/game.js";
import { ORDER, R, RING_RULE, ringCounts, ringDim, ringHint, ringSetup, ringShapes, boardTag, markWedge, numberWedge, pt, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const AREAS = ORDER.concat([25]);
const MAXS = 3;
const near = (n) => {
  const i = ORDER.indexOf(n);
  return [ORDER[(i + 19) % 20], ORDER[(i + 1) % 20]];
};

export default defineGame({
  id: "campaign",
  title: "Campaign",
  icon: "flagpair",
  group: "mini",
  players: [2, 4],
  blurb: "Conquer neighbours from your own number – the bull opens everything.",
  rules: [
    "The 20 numbers and the bull are territories. Whoever has none yet may start anywhere.",
    "After that only hits on your own territories and their neighbours on the board count. Anyone may attack the bull – whoever holds it may go anywhere.",
    "A hit counts with its ring: Single 1, Double 2, Triple 3, Bull 1, Bullseye 2.",
    RING_RULE.replace("What counts lights up on the board.", "What does not count is dimmed on the board."),
    "Free territory: it becomes yours, with that many shields (at most 3). Your own territory: shields added, at most 3.",
    "Someone else's territory: it loses that many shields. If it drops below zero, it is yours with the rest; exactly zero frees it again.",
    "A hit out of reach is blocked and does nothing.",
    "After the last round whoever holds the most territories wins; on a tie the shields count.",
  ],
  setup: [{ key: "rounds", type: "select", label: "Rounds", options: [5, 8, 12], def: GAME.campaign.rounds },
    ringSetup(GAME.campaign.level)],
  stats: [
    { key: "areas", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Visits", kind: "list" },

  newState() {
    return { land: Object.fromEntries(AREAS.map((n) => [n, { o: null, s: 0 }])), round: 1, log: [] };
  },

  startNote() { return "Start anywhere – then only to the neighbours"; },

  owned(land, p) { return AREAS.filter((n) => land[n].o === p); },
  reach(land, p, n) {
    const mine = this.owned(land, p);
    if (!mine.length || n === 25 || mine.includes(25)) return true;
    return mine.includes(n) || near(n).some((x) => mine.includes(x));
  },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const g = this.g, p = g.thrower;
    const land = Object.fromEntries(AREAS.map((n) => [n, Object.assign({}, g.land[n])]));
    const marks = darts.map((t) => {
      const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      if (!n || !m) return { kind: "miss" };
      if (!ringCounts(t, g.level)) return { kind: "weak", n };
      if (!this.reach(land, p, n)) return { kind: "blocked", n };
      const a = land[n];
      if (a.o === null) { a.o = p; a.s = Math.min(MAXS, m); return { kind: "claim", n }; }
      if (a.o === p) {
        const before = a.s;
        a.s = Math.min(MAXS, a.s + m);
        return { kind: "fort", n, add: a.s - before };
      }
      const from = a.o;
      a.s -= m;
      if (a.s < 0) { a.o = p; a.s = Math.min(MAXS, -a.s); return { kind: "steal", n, from }; }
      if (a.s === 0) { a.o = null; return { kind: "free", n, from }; }
      return { kind: "hit", n, from };
    });
    return { land, marks };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const m = this.live().marks[this.pending.indexOf(t)] || {};
    if (m.kind === "steal") play("win");
    else if (m.kind === "blocked") play("miss");
  },

  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const st = this.simulate(darts);
    g.land = st.land;
    const words = { claim: "conquered", fort: "fortified", steal: "conquered", free: "freed", hit: "attacked", blocked: "blocked" };
    const text = st.marks.filter((m) => m.n).map((m) => `${m.n === 25 ? "Bull" : m.n} ${words[m.kind]}`).join(", ") || "nothing";
    g.log.unshift({ p, text });
    return { main: `${this.name(p)}: ${text}`, cue: st.marks.some((m) => m.kind === "steal") ? "win" : "turn" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= g.rounds) {
      const v = this.arr((p) => this.owned(g.land, p).length * 100 + this.shields(g.land, p));
      const w = this.leader(v);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins",
        this.seats().map((p) => `${this.name(p)} ${this.owned(g.land, p).length} territories`).join(" · "));
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round} – ${this.name(g.starter)} starts`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  shields(land, p) { return this.owned(land, p).reduce((s, n) => s + land[n].s, 0); },

  /* ---------- Display ---------- */
  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${this.g.rounds}`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "";
    const land = this.live().land;
    return (this.owned(land, g.thrower).length ? (this.owned(land, g.thrower).includes(25) ? "Everything in reach – the bull is yours" : "Own territories, neighbours or bull")
      : "Start anywhere") + ringHint(g.level);
  },

  stat(p) {
    const land = this.live().land;
    return { areas: this.owned(land, p).length, info: `${this.shields(land, p)} shields` };
  },

  sideHtml() { return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join(""); },

  box(t, i) {
    const m = this.live().marks[i] || {};
    const label = { claim: "conquered", fort: m.add ? `+${m.add} shield` : "full", steal: "conquered", free: "freed",
      hit: "attacked", blocked: "blocked", miss: "miss", weak: "does not count" }[m.kind];
    return { main: m.n ? (m.n === 25 ? "Bull" : m.n) : "–", sub: label,
      cls: m.kind === "blocked" || m.kind === "miss" || m.kind === "weak" ? "dead" : "" };
  },

  /* Territories in their owner's colour – the more shields, the stronger –
     plus the shields as a number. What the thrower cannot reach is dimmed. */
  paint(layer) {
    const g = this.g, land = this.live().land, p = g.thrower;
    ringDim(g.level).forEach((el) => layer.appendChild(el));
    ORDER.forEach((n, i) => {
      const a = land[n];
      if (a.o !== null) layer.appendChild(markWedge(n, this.col(a.o), 0.3 + 0.15 * a.s));
      else if (g.phase === "play" && !this.reach(land, p, n)) layer.appendChild(numberWedge(n, R.obull, R.dOut, "#05070a", 0.55));
      if (a.o !== null) boardTag(layer, pt((R.tOut + R.dIn) / 2, i * 18), a.s);
    });
    const b = land[25];
    if (b.o !== null) {
      layer.appendChild(svg("circle", { r: R.obull, fill: this.col(b.o), opacity: 0.4 + 0.15 * b.s }));
      boardTag(layer, [0, 0], b.s);
    }
  },

});
