/* Tug of War – every point pulls the rope towards your own side. Player A (and C)
   pull to the left, B (and D) to the right. Whoever pulls the rope to their own
   line (g.goal points ahead) wins at once; after the last round the side the
   rope is on wins.

   Pattern A: the current visit is counted live, it is committed in
   onTurn. */
import { defineGame } from "../core/game.js";
import { scoreOf, segOf } from "../core/board.js";
import { esc } from "../core/dom.js";
import { GAME } from "../config.js";

const side = (p) => (p % 2 === 0 ? -1 : 1);       // -1 left (A, C), +1 right (B, D)

export default defineGame({
  id: "tugofwar",
  title: "Tug of War",
  icon: "rope",
  group: "table",
  players: [2, 4],
  blurb: "Every point pulls the rope to your side.",
  rules: [
    "Player A pulls to the left, Player B to the right. With three or four players, A and C pull together against B and D.",
    "With three players B pulls alone, so B's points count double.",
    "Every point of a visit pulls the rope exactly that far towards your own side.",
    "Whoever pulls the rope to their own line wins at once.",
    "After the last round the side the rope is on wins. Exactly in the middle: a draw.",
  ],
  setup: [
    { key: "goal", type: "select", label: "To the line", options: [[150, "150 points"], [250, "250 points"], [400, "400 points"]], def: GAME.tugofwar.goal },
    { key: "rounds", type: "select", label: "Rounds", options: [5, 7, 10], def: GAME.tugofwar.rounds },
  ],
  stats: [
    { key: "pulled", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Rope", kind: "table", cls: "tug" },
  stage: { first: false },

  newState() { return { pos: 0, pulled: this.arr(0), round: 1, last: null }; },

  startNote() { return `${this.g.goal} points to the line`; },

  pts(darts) { return darts.reduce((s, t) => s + scoreOf(t), 0); },
  /* With three players B stands alone against A and C: double weight keeps it fair. */
  weight(p) { return this.n() === 3 && side(p) === 1 ? 2 : 1; },
  livePos() {
    const g = this.g;
    if (g.phase !== "play") return g.pos;
    return g.pos + side(g.thrower) * this.weight(g.thrower) * this.pts(this.pending);
  },

  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const k = this.pts(darts);
    g.pos += side(p) * this.weight(p) * k;
    g.pulled[p] += k;
    g.last = { p, k };
    if (Math.abs(g.pos) >= g.goal) {
      this.finish(`${this.team(side(p))} wins`, `The rope is over the line · ${this.name(p)} pulled ${k} last`);
      return null;
    }
    return { main: `${this.name(p)} pulls ${k}` + (this.weight(p) > 1 && k ? " (counts double)" : ""), cue: k ? "turn" : "miss" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= g.rounds) {
      if (!g.pos) return this.finish("Draw", "The rope is exactly in the middle");
      return this.finish(`${this.team(Math.sign(g.pos))} wins`,
        `The rope is ${Math.abs(g.pos)} points on the ${g.pos < 0 ? "left" : "right"} side`);
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round} – ${this.name(g.starter)} starts`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  /* Name of a side: the player with two, otherwise the pair. */
  team(s) {
    const who = this.seats().filter((p) => side(p) === s).map((p) => this.name(p));
    return who.join(" & ");
  },

  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${this.g.rounds}`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "";
    const k = this.pts(this.pending);
    return k ? `Pulling ${k}` : `Pull to the ${side(g.thrower) < 0 ? "left ←" : "right →"}`;
  },

  stat(p) {
    const g = this.g;
    const mine = g.phase === "play" && p === g.thrower ? this.pts(this.pending) : 0;
    return { pulled: g.pulled[p] + mine, info: (side(p) < 0 ? "← pulls left" : "pulls right →") };
  },

  /* The rope: a track from line to line, the knot shows the score. */
  sideHtml() {
    const g = this.g, pos = this.livePos();
    const f = Math.max(-1, Math.min(1, pos / (g.goal || 1)));
    const left = 50 + f * 50;
    return `<tr><td><div class="tugHead"><span style="color:${this.col(0)}">${esc(this.team(-1))}</span>` +
      `<span style="color:${this.col(1)}">${esc(this.team(1))}</span></div>` +
      `<div class="tugTrack"><i class="tugLine l"></i><i class="tugLine r"></i><i class="tugMid"></i>` +
      `<i class="tugRope"></i><b class="tugKnot" style="left:${left}%;background:${pos < 0 ? this.col(0) : pos > 0 ? this.col(1) : "#cbd5e1"}"></b></div>` +
      `<div class="tugNum">${pos ? `${Math.abs(pos)} ${pos < 0 ? "left" : "right"}` : "Middle"} · line at ${g.goal}</div></td></tr>`;
  },

  box(t) {
    const k = scoreOf(t);
    return k ? { main: k, sub: segOf(t).name } : { main: "–", sub: "miss", cls: "dead" };
  },
});
