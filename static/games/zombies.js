/* Zombies – real-time defence. Zombies appear at the top, walk down across the
   board to the base and carry a target: a number, often with a ring
   ("D16", "T5"). Whoever hits the number – at least in the required ring –
   takes it out. If a zombie reaches the base, that costs a life. Everyone
   defends the same base, in turn with three darts; the zombies keep walking
   the whole time, even while the board is being cleared.

   Time is part of the rules, so everything is a calculation from the clock:
   when a zombie appears, how fast it walks, where to and which target it
   carries all follow fixed from g.seed and its number (horde()). Where it is
   right now follows from the time of day. this.g only holds the start (t0),
   the settings and who took out whom when (g.kills).

   A dart remembers in onDart when it landed (_shape.at – the base keeps the
   field when dragging, see place() in core/game.js). simulate() works out
   from g, the darts and the clock which zombies they caught; it is only
   committed in onTurnEnd. That way corrected darts work too. */
import { defineGame } from "../core/game.js";
import { ORDER, R, MARK, bedWedge, markWedge, numberWedge, segOf } from "../core/board.js";
import { svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const TOP = 1.2;             // they appear here (board coordinates, y upwards)
const BASE = -1.0;           // the base is here
const FIRST = 4000;          // quiet time after the bull-off, ms
const SPEED = { slow: 90000, normal: 60000, fast: 40000 };   // walking time top -> base
const POOF_MS = 900;
const MAX = 2000;             // horde() never works out more zombies than this

/* Fixed randomness: same input, same number (0 <= x < 1). */
function rnd(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const label = (z) => (z.m === 3 ? "T" : z.m === 2 ? "D" : "") + z.n;

export default defineGame({
  id: "zombies",
  title: "Zombies",
  icon: "zombie",
  group: "arcade",
  players: [1, 4],
  blurb: "Zombies walk towards the base – hit their target before they get there.",
  rules: [
    "Zombies appear at the top and walk down across the board to the base – in real time, even while the board is being cleared.",
    "Every zombie carries a target: a number, sometimes with a ring (D16 = Double 16, T5 = Triple 5). The matching segments light up on the board – red when it is close to the base.",
    "If you hit the number at least in the required ring, it is taken out: for a 7 any segment of the 7 counts, for D7 Double or Triple, for T7 only the Triple.",
    "Points: 10 per ring of the dart (Single 10, Double 20, Triple 30). One dart takes out all zombies with a matching target at once.",
    "If a zombie reaches the base, that costs a life. Over time they come more often.",
    "Everyone defends the same base together and throws three darts in turn.",
    "You win when the whole horde is taken out or through and the base is still standing – then the points count. With “endless” it goes on until the base falls.",
  ],
  setup: [
    { key: "speed", type: "select", label: "Speed",
      options: [["slow", "slow"], ["normal", "normal"], ["fast", "fast"]], def: GAME.zombies.speed },
    { key: "horde", type: "select", label: "Horde",
      options: [[20, "20 zombies"], [40, "40 zombies"], [0, "endless"]], def: GAME.zombies.horde },
    { key: "lives", type: "select", label: "Base lives", options: [5, 10, 20], def: GAME.zombies.lives },
  ],
  stats: [
    { key: "score", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Log", kind: "list" },

  newState() {
    return { t0: 0, seed: 0, kills: {}, score: this.arr(0), count: this.arr(0), visits: 0 };
  },

  onStart() {
    this.g.t0 = Date.now();
    this.g.seed = Math.floor(Math.random() * 1e9);
  },

  startNote() { return "Here they come – hit their target before they reach the bottom"; },

  /* ---------- The horde ----------
     Zombie i: appears at spawn, reaches the base at arrive. The gaps get
     shorter over time – at first about four at once, later more. */
  horde(until) {
    const g = this.g, fall = SPEED[g.speed] || SPEED.normal;
    const list = [];
    // Before the bull-off there is no clock - with "endless" the loop would
    // otherwise run from 1970 until today. MAX catches any other outlier.
    if (!g.t0) return list;
    let t = g.t0 + FIRST;
    for (let i = 0; i < MAX && (g.horde ? i < g.horde : t <= until); i++) {
      const r = (k) => rnd(g.seed, i * 8 + k);
      const roll = r(1);
      const m = roll < 0.16 ? 3 : roll < 0.36 ? 2 : 1;
      const dur = fall * (0.8 + 0.4 * r(2));
      list.push({ id: i, spawn: t, arrive: t + dur, x: -0.78 + 1.56 * r(3),
        n: ORDER[Math.floor(r(4) * 20)], m });
      const gap = Math.max(fall / 9, fall / 4 - i * (fall / 160));
      t += gap * (0.7 + 0.6 * r(5));
    }
    return list;
  },

  /* ---------- Scoring ----------
     State at time now: which zombies are walking, which are taken out
     (by earlier visits or the current one), which are through. */
  simulate(darts, now = Date.now()) {
    const g = this.g, p = g.thrower;
    const kills = Object.assign({}, g.kills);
    const score = g.score.slice(), count = g.count.slice();
    const zs = this.horde(now);
    const hits = [];
    darts.forEach((t, i) => {
      const at = this.atOf(t), s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      const got = [];
      if (n && m && n !== 25) {
        zs.forEach((z) => {
          if (kills[z.id] || z.spawn > at || z.arrive <= at) return;
          if (z.n !== n || m < z.m) return;
          kills[z.id] = { p, at, m };
          got.push(z);
        });
      }
      if (got.length) { score[p] += 10 * m * got.length; count[p] += got.length; }
      hits[i] = got;
    });
    const breached = zs.filter((z) => !kills[z.id] && z.arrive <= now);
    const lives = Math.max(0, g.lives - breached.length);
    const resolved = g.horde && zs.length === g.horde && zs.every((z) => kills[z.id] || z.arrive <= now);
    return { zs, kills, score, count, hits, breached, lives, resolved, now };
  },

  atOf(t) { return (t._shape && t._shape.at) || Date.now(); },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  /* Hold the moment the dart lands. */
  onDart(t) {
    if (!t._shape) t._shape = { at: Date.now() };
    const i = this.pending.indexOf(t);
    const st = this.live();
    if (st.hits[i] && st.hits[i].length) play("win");
  },

  /* ---------- Clock ----------
     Ten times a second, reposition the zombies (only their own SVG group,
     not the whole view). If one gets through or the game is over, everything
     is redrawn; the end is only decided by whoever is in control right now. */
  init() {
    setInterval(() => {
      const g = this.g;
      if (!g || g.phase !== "play") return;
      if (document.getElementById(this.id).classList.contains("hidden")) return;
      const st = this.live();
      const layer = this.board && this.board.hitLayer.querySelector("[data-zombies]");
      if (layer) this.drawZombies(layer, st);
      const lost = st.breached.length;
      if (this._lost !== undefined && lost > this._lost) {
        play("hurt");
        this.flash("Breakthrough!", `The base has ${st.lives} lives left`);
        this.render();
      }
      this._lost = lost;
      if ((st.lives <= 0 || st.resolved) && this.inControl()) this.endGame(st);
    }, 100);
  },

  endGame(st) {
    const g = this.g;
    Object.assign(g, { kills: st.kills, score: st.score, count: st.count });
    this.pending = [];
    const best = this.leader(g.score);
    const who = this.n() > 1 && best !== null ? ` · Best defence: ${this.name(best)}` : "";
    if (st.lives <= 0) {
      return this.finish("The base has fallen",
        `${Object.keys(g.kills).length} taken out · ${this.stand(g.score)}${who}`);
    }
    this.finish("Horde fought off!", `Base holds with ${st.lives} lives · ${this.stand(g.score)}${who}`);
  },

  /* ---------- Visit ---------- */
  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    Object.assign(g, { kills: st.kills, score: st.score, count: st.count });
    g.visits++;
    if (st.lives <= 0 || st.resolved) return this.endGame(st);
    const got = st.hits.reduce((s, h) => s + (h ? h.length : 0), 0);
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw",
      `${this.name(p)}: ` + (got ? `${got} taken out` : "caught none") + ` · Base ${st.lives} ❤`,
      got ? "turn" : "miss");
  },

  /* ---------- Display ---------- */
  phaseText() {
    const g = this.g;
    if (g.phase === "done") return "Game over";
    const st = this.live();
    const left = g.horde ? ` · ${g.horde - Object.keys(st.kills).length - st.breached.length} left` : "";
    return `Base ${st.lives} ❤${left}`;
  },

  turnText() {
    if (this.g.phase === "done") return this.winnerText(this.g.score);
    const st = this.live();
    const walking = st.zs.filter((z) => !st.kills[z.id] && z.spawn <= st.now && z.arrive > st.now)
      .sort((a, b) => a.arrive - b.arrive);
    return walking.length ? `Most urgent: ${label(walking[0])}` : "All quiet for now";
  },

  stat(p) {
    const st = this.live();
    return { score: st.score[p], info: `${st.count[p]} taken out` };
  },

  /* Log built from the events themselves: who took out whom, who got through. */
  sideHtml() {
    const st = this.live();
    const ev = [];
    st.zs.forEach((z) => {
      const k = st.kills[z.id];
      if (k) ev.push({ at: k.at, html: this.li(k.p, `${label(z)} taken out (+${10 * k.m})`) });
      else if (z.arrive <= st.now) ev.push({ at: z.arrive, html: `<li>🧟 ${label(z)} broke through</li>` });
    });
    return ev.sort((a, b) => b.at - a.at).slice(0, UI.logLines).map((e) => e.html).join("");
  },

  box(t, i) {
    const s = segOf(t);
    const got = (this.live().hits[i] || []);
    if (!got.length) return { main: "–", sub: (s.name || "?") + " · nothing", cls: "dead" };
    return { main: `+${10 * s.multiplier * got.length}`, sub: got.map(label).join(" ") + " taken out" };
  },

  /* The base as a line at the bottom, above it the zombies' own group –
     the clock (init) keeps refilling it. */
  paint(layer) {
    layer.appendChild(svg("line", { x1: -1.1, x2: 1.1, y1: -BASE, y2: -BASE,
      stroke: "#ef4444", "stroke-width": 0.02, "stroke-dasharray": "0.06 0.03", opacity: 0.8 }));
    const zl = svg("g", { "data-zombies": "1" });
    layer.appendChild(zl);
    this.drawZombies(zl, this.live());
  },

  drawZombies(layer, st) {
    layer.innerHTML = "";
    const now = st.now;
    // Below the zombies: the segments that take them out - turquoise, red when
    // one is close to the base. A zombie with "D7" can also be taken out with
    // T7, so then Double and Triple light up.
    st.zs.forEach((z) => {
      if (st.kills[z.id] || z.spawn > now || z.arrive <= now) return;
      const f = (now - z.spawn) / (z.arrive - z.spawn);
      const col = f > 0.75 ? "#ef4444" : "#22d3ee";
      if (z.m === 1) layer.appendChild(markWedge(z.n, col, 0.45));
      else [z.m, 3].filter((m, i, a) => a.indexOf(m) === i)
        .forEach((m) => bedWedge(z.n, m, col, { "fill-opacity": 0.7, ...MARK }).forEach((el) => layer.appendChild(el)));
    });
    st.zs.forEach((z) => {
      const k = st.kills[z.id];
      if (z.spawn > now) return;
      if (k && now - k.at > POOF_MS) return;
      if (!k && z.arrive <= now) return;
      const at = k ? k.at : now;
      const f = Math.min(1, (at - z.spawn) / (z.arrive - z.spawn));
      const y = TOP + (BASE - TOP) * f;
      const g = svg("g", { transform: `translate(${z.x} ${-y})` });
      if (k) {
        g.setAttribute("opacity", String(Math.max(0, 1 - (now - k.at) / POOF_MS)));
        g.appendChild(svg("circle", { r: 0.1 + 0.12 * ((now - k.at) / POOF_MS), fill: "none",
          stroke: this.col(k.p), "stroke-width": 0.02 }));
      }
      const danger = f > 0.75;
      const body = svg("text", { "font-size": 0.22, "text-anchor": "middle", "dominant-baseline": "central" });
      body.textContent = k ? "💥" : "🧟";
      g.appendChild(body);
      if (!k) {
        const w = 0.07 + 0.06 * label(z).length;
        g.appendChild(svg("rect", { x: -w / 2, y: -0.27, width: w, height: 0.12, rx: 0.03,
          fill: danger ? "#ef4444" : "#12141a", opacity: 0.9 }));
        const t = svg("text", { y: -0.21, "font-size": 0.095, fill: "#ffffff", "font-weight": "700",
          "text-anchor": "middle", "dominant-baseline": "central" });
        t.textContent = label(z);
        g.appendChild(t);
      }
      layer.appendChild(g);
    });
  },
});
