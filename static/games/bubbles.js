/* Bubbles – in every visit four bubbles float across the board. Hitting
   one makes it pop: small bubbles bring more points, a hit just at the edge
   only half. The three darts have a time limit (g.limit seconds from
   "X to throw").

   Where a bubble is depends only on the time since the start of the visit
   (g.turnStart) and a fixed randomness from g.seed and g.seq: every bubble
   follows a Lissajous path. A dart remembers in onDart when it landed
   (_shape.at); that keeps simulate() pure, and corrections, "undo" and
   online play all come to the same result. */
import { defineGame } from "../core/game.js";
import { coordsOf, distTo, onBoard } from "../core/board.js";
import { svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const BUBBLES = [{ r: 0.22, pts: 10 }, { r: 0.17, pts: 20 }, { r: 0.13, pts: 30 }, { r: 0.1, pts: 50 }];
const AMP = 0.6;           // how far the paths swing out (board radius 1)
const GRAZE = 0.06;        // this close a miss still counts half
const LEAD = 1500;         // time for the "X to throw" overlay, ms
const COLS = ["#38bdf8", "#a78bfa", "#f472b6", "#facc15"];

function rnd(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export default defineGame({
  id: "bubbles",
  title: "Bubbles",
  icon: "bubbles",
  group: "arcade",
  players: [1, 4],
  blurb: "Pop the floating bubbles – against the clock.",
  rules: [
    "In every visit four bubbles float across the board. Hit one, and it pops.",
    "The smaller the bubble, the more points: 10, 20, 30 or 50. A hit just next to the edge brings half.",
    "The three darts have a time limit. Whatever lands after it does not count.",
    "Numbers and rings do not matter – only where the dart sits counts.",
    "After the last round the most points win.",
  ],
  setup: [
    { key: "limit", type: "select", label: "Time per visit", options: [[20, "20 s"], [30, "30 s"], [45, "45 s"]], def: GAME.bubbles.limit },
    { key: "rounds", type: "select", label: "Rounds", options: [5, 8, 10], def: GAME.bubbles.rounds },
  ],
  stats: [
    { key: "score", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Log", kind: "list" },

  newState() { return { score: this.arr(0), round: 1, seed: 0, seq: 0, turnStart: 0, log: [] }; },

  onStart() {
    this.g.seed = Math.floor(Math.random() * 1e9);
    this.g.turnStart = Date.now() + LEAD;
  },

  startNote() { return `${this.g.limit} seconds for three darts`; },

  /* ---------- The bubbles ---------- */
  bubbles() {
    const g = this.g;
    return BUBBLES.map((b, i) => {
      const r = (k) => rnd(g.seed + g.seq * 97, i * 8 + k);
      return { i, r: b.r, pts: b.pts, col: COLS[i],
        w1: 0.45 + 0.6 * r(1), w2: 0.45 + 0.6 * r(2), p1: 6.283 * r(3), p2: 6.283 * r(4) };
    });
  },
  posAt(b, t) {
    const s = Math.max(0, t - this.g.turnStart) / 1000;
    return { x: AMP * Math.sin(b.w1 * s + b.p1), y: AMP * Math.sin(b.w2 * s + b.p2) };
  },
  deadline() { return this.g.turnStart + this.g.limit * 1000; },

  atOf(t) { return (t._shape && t._shape.at) || Date.now(); },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const bs = this.bubbles();
    const popped = {};
    const hits = darts.map((t) => {
      const at = this.atOf(t), c = coordsOf(t);
      if (at > this.deadline()) return { pts: 0, what: "too late" };
      if (!onBoard(c)) return { pts: 0, what: "miss" };
      let best = null;
      bs.forEach((b) => {
        if (popped[b.i]) return;
        const d = distTo(c, this.posAt(b, at));
        if (d <= b.r + GRAZE && (!best || d < best.d)) best = { b, d };
      });
      if (!best) return { pts: 0, what: "missed" };
      popped[best.b.i] = { at, by: this.g.thrower };
      const full = best.d <= best.b.r;
      const pts = full ? best.b.pts : Math.floor(best.b.pts / 2);
      return { pts, what: full ? "popped" : "grazed", b: best.b.i };
    });
    return { bs, popped, hits, pts: hits.reduce((s, h) => s + h.pts, 0) };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    if (!t._shape) t._shape = { at: Date.now() };
    const h = this.live().hits[this.pending.indexOf(t)];
    if (h && h.pts) play("win");
  },

  /* Clock: move the bubbles and show the time left without rebuilding the
     whole view. */
  init() {
    setInterval(() => {
      const g = this.g;
      if (!g || g.phase !== "play") return;
      if (document.getElementById(this.id).classList.contains("hidden")) return;
      const layer = this.board && this.board.hitLayer.querySelector("[data-pop]");
      if (layer) this.drawBubbles(layer, this.live());
      const turn = this.el("Turn");
      if (turn) turn.textContent = this.turnText();
    }, 50);
  },

  /* ---------- Visit and round ---------- */
  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const st = this.simulate(darts);
    g.score[p] += st.pts;
    g.log.unshift({ p, text: `R${g.round}: +${st.pts}` });
    g.seq++;
    g.turnStart = Date.now() + LEAD;
    return { main: `${this.name(p)}: +${st.pts}`, cue: st.pts ? "turn" : "miss" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= g.rounds) {
      const w = this.leader(g.score);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins", this.stand(g.score));
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round} – ${this.name(g.starter)} starts`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  /* ---------- Display ---------- */
  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${this.g.rounds}`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.score);
    const left = Math.ceil((this.deadline() - Date.now()) / 1000);
    const pts = this.live().pts;
    return (left > g.limit ? "Get ready" : left > 0 ? `${left} s left` : "Time's up") +
      (pts ? ` · +${pts}` : "");
  },

  stat(p) {
    const g = this.g;
    const mine = g.phase === "play" && p === g.thrower ? this.live().pts : 0;
    return { score: g.score[p] + mine, info: mine ? `+${mine} this visit` : "" };
  },

  sideHtml() { return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, l.text)).join(""); },

  box(t, i) {
    const h = this.live().hits[i] || {};
    return h.pts ? { main: `+${h.pts}`, sub: h.what } : { main: "–", sub: h.what, cls: "dead" };
  },

  paint(layer) {
    const g = svg("g", { "data-pop": "1" });
    layer.appendChild(g);
    this.drawBubbles(g, this.live());
  },

  drawBubbles(layer, st) {
    layer.innerHTML = "";
    const now = Date.now();
    const over = now > this.deadline();
    st.bs.forEach((b) => {
      const pop = st.popped[b.i];
      if (pop && now - pop.at > 700) return;
      const c = this.posAt(b, pop ? pop.at : Math.min(now, this.deadline()));
      const gEl = svg("g", { transform: `translate(${c.x} ${-c.y})`, opacity: over && !pop ? 0.35 : 1 });
      if (pop) {
        const k = (now - pop.at) / 700;
        gEl.setAttribute("opacity", String(1 - k));
        gEl.appendChild(svg("circle", { r: b.r * (1 + k), fill: "none", stroke: b.col, "stroke-width": 0.02 }));
      } else {
        gEl.appendChild(svg("circle", { r: b.r, fill: b.col, "fill-opacity": 0.5, stroke: "#ffffff", "stroke-width": 0.012 }));
        gEl.appendChild(svg("circle", { r: b.r * 0.3, cx: -b.r * 0.35, cy: -b.r * 0.35, fill: "#ffffff", opacity: 0.45 }));
        const t = svg("text", { "font-size": 0.075, fill: "#ffffff", "font-weight": "800", stroke: "#12141a", "stroke-width": 0.006, "paint-order": "stroke",
          "text-anchor": "middle", "dominant-baseline": "central" });
        t.textContent = b.pts;
        gEl.appendChild(t);
      }
      layer.appendChild(gEl);
    });
  },
});
