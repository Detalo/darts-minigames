/* Call Shot – the first dart is the bet.
   The first dart of a visit that lands on a free bed calls that bed (number +
   ring, e.g. "Triple 20"). The remaining darts have to hit exactly that bed
   again: every confirmation scores the bed's value, and from the second one on
   you get one confirmation free. Without a confirmation the visit is worth
   nothing – so a high call is a real bet. Whoever scores burns their bed: it is
   locked for both players and the board gets tighter.

   Pure pattern A: nothing is written to this.g during a visit.
   evalTurn(darts) is a pure function (no randomness, no side effects) of
   this.g.burnt + the darts passed in; the display, dart boxes, player cards and
   paint() all read through it. Nothing is committed until onTurn – so manually
   placed and drag-corrected darts are handled correctly on their own. */
import { defineGame, OTHER } from "../core/game.js";
import { ORDER, R, bedWedge, nameOf, pt, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

/* A bed is number + ring: "20:3" = Triple 20, "25:2" = Bullseye, "25:1" = Bull. */
const keyOf = (n, m) => n + ":" + m;
const partsOf = (key) => key.split(":").map(Number);
const valueOf = (key) => { const [n, m] = partsOf(key); return n * m; };

/* Short form for the tiles on the player card (like the dart names: T20, D5, SB). */
const shortOf = (key) => {
  const [n, m] = partsOf(key);
  if (n === 25) return m === 2 ? "DB" : "SB";
  return (m === 3 ? "T" : m === 2 ? "D" : "S") + n;
};

/* Long form for messages and the history. */
const textOf = (key) => {
  const [n, m] = partsOf(key);
  if (n === 25) return m === 2 ? "Bullseye" : "Bull";
  return (m === 3 ? "Triple " : m === 2 ? "Double " : "Single ") + n;
};

export default defineGame({
  id: "callshot",
  title: "Call Shot",
  icon: "call",
  group: "mini",
  blurb: "Your first dart is the bet: the next ones have to confirm exactly that bed. Beds you score with burn.",
  rules: [
    "The first dart of a visit that lands on a free bed is the call – the exact bed counts: number and ring (Single, Double, Triple, Bull, Bullseye).",
    "The remaining darts of the visit must hit exactly that bed. Every confirmation scores the bed's value (Single 20 = 20, Triple 20 = 60, Bull = 25, Bullseye = 50).",
    "From two confirmations on you get one confirmation free: Triple 20 confirmed twice is 3 x 60 = 180 points.",
    "No confirmation = 0 points. The call on its own never counts – a high call risks an empty visit.",
    "Scoring with a bed burns it: it is locked for both players and cannot be called again (can be switched off).",
    "A dart on a locked bed neither calls nor confirms anything – the next dart on a free bed makes the call instead.",
    "A dart off the board has no effect but still uses up the dart.",
    "A round is one visit per player; the first throw alternates every round.",
    "Whoever has reached the target score at the end of a round wins; if both are level at the target, it goes to extra time.",
  ],
  setup: [
    { key: "target", type: "select", label: "Target score", options: [150, 250, 400, 600], def: GAME.callshot.target },
    { key: "lock", type: "check", label: "Scored beds burn", def: GAME.callshot.lock },
  ],
  stats: [
    { key: "score", kind: "big", init: 0 },
    { key: "info", kind: "small", init: "–" },
    { key: "mine", kind: "nums" },
  ],
  side: { title: "Calls", kind: "list" },

  newState() { return { score: [0, 0], burnt: [], mine: [[], []], round: 1, log: [] }; },

  startNote() { return `Target: ${this.g.target} points`; },

  /* ---------- Scoring ----------
     Pure: depends only on this.g.burnt/this.g.lock and the darts passed in.
     Returns the call, the number of confirmations, the points and a result per
     dart (kind + gain), from which box() builds the dart boxes. */
  evalTurn(darts) {
    const g = this.g;
    const out = { call: null, confirms: 0, points: 0, marks: [] };
    darts.forEach((t) => {
      const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      if (!n || !m) return out.marks.push({ kind: "miss" });        // off the board
      const key = keyOf(n, m);
      if (!out.call) {
        if (g.lock && g.burnt.includes(key)) return out.marks.push({ kind: "burnt" });
        out.call = key;
        return out.marks.push({ kind: "call", value: valueOf(key) });
      }
      if (key !== out.call) return out.marks.push({ kind: "off" });
      const before = out.points;
      out.confirms++;
      out.points = this.pointsFor(out.call, out.confirms);
      out.marks.push({ kind: "ok", gain: out.points - before });
    });
    return out;
  },

  /* Bed value per confirmation, one free from the second on.
     Deliberately written so it also works with more darts per visit
     (UI.dartsPerTurn can be changed in the settings). */
  pointsFor(key, confirms) {
    if (!confirms) return 0;
    return valueOf(key) * (confirms >= 2 ? confirms + 1 : confirms);
  },

  /* Preview of the current visit – outside of play an empty result. */
  live() { return this.evalTurn(this.g.phase === "play" ? this.pending : []); },

  /* A confirmation should be heard, not just seen. Only for darts detected by
     the board – scoring happens solely via evalTurn. */
  onDart() {
    const e = this.live();
    const last = e.marks[e.marks.length - 1];
    if (last && last.kind === "ok") play(e.confirms >= 2 ? "win" : "heal");
  },

  /* ---------- Visit ---------- */
  onTurn(darts) {
    const g = this.g;
    const e = this.evalTurn(darts);
    g.score[g.thrower] += e.points;
    if (e.points > 0) {
      g.mine[g.thrower].push(e.call);
      if (g.lock) g.burnt.push(e.call);
    }
    g.log.unshift({ p: g.thrower, round: g.round, call: e.call,
      confirms: e.confirms, points: e.points, score: g.score.slice() });

    const standing = `${g.score[0]} : ${g.score[1]}`;
    const who = this.name(g.thrower);
    if (!e.call) return { main: `${who}: no call`, sub: `0 points · ${standing}`, cue: "miss" };
    if (!e.points) {
      return { main: `${who}: 0 points`,
        sub: `${textOf(e.call)} called, not confirmed · ${standing}`, cue: "miss" };
    }
    return {
      main: `${who}: +${e.points}`,
      sub: `${textOf(e.call)} confirmed ${e.confirms}x` +
        (e.confirms >= 2 ? " · full call!" : "") +
        (g.lock ? ` · ${shortOf(e.call)} burnt` : "") + ` · ${standing}`,
      cue: e.confirms >= 2 ? "win" : "heal",
    };
  },

  /* ---------- Round ----------
     The target score is only checked once both have thrown – so nobody gets
     one visit more than the other. */
  onRound(turns, msg) {
    const g = this.g;
    const done = g.score.some((s) => s >= g.target);
    const w = this.leader(g.score);
    if (done && w !== null) {
      return this.finish(this.name(w) + " wins",
        `${this.versus(g.score)} · target ${g.target} · Round ${g.round}`);
    }
    g.round++;
    g.starter = OTHER(g.starter);              // the first throw alternates every round
    g.thrower = g.starter;
    if (done) {
      return this.next("Extra time",
        `Level on ${g.score[0]} · ${this.name(g.starter)} throws first`, "win");
    }
    this.next((msg && msg.main) || `${this.name(g.thrower)} to throw`,
      ((msg && msg.sub) ? msg.sub + " · " : "") + `now round ${g.round}, ${this.name(g.starter)} throws first`,
      (msg && msg.cue) || "turn");
  },

  /* ---------- Display ---------- */
  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Decided"
      : `Round ${g.round} · target ${g.target}` + (g.lock ? ` · ${g.burnt.length} burnt` : "");
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return `${this.winnerText(g.score)} · ${this.versus(g.score)}`;
    const e = this.live();
    const head = `${this.name(g.thrower)} to throw (${this.pending.length} / ${UI.dartsPerTurn} darts)`;
    if (!this.pending.length) return `${head} · the first dart makes the call`;
    if (!e.call) return `${head} · no call yet`;
    const left = this.maxDarts() - this.pending.length;
    return `${head} · ${textOf(e.call)} called` +
      (e.confirms ? ` · confirmed ${e.confirms}x · +${e.points}` : "") +
      (left ? ` · ${left} ${left === 1 ? "dart" : "darts"} left` : "");
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const e = this.live();
    const score = g.score[p] + (!bull && p === g.thrower ? e.points : 0);
    const rest = g.target - score;
    const own = g.mine[p].slice(-3);
    return {
      score,
      info: bull ? "–" : rest > 0 ? `${rest} to go` : "target reached",
      mine: own.length ? own.map((k) => `<span class="num">${shortOf(k)}</span>`).join("")
        : `<span class="num empty">–</span>`,
    };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p,
      `R${l.round}: ` + (l.call ? esc(textOf(l.call)) : "no call") +
      (l.confirms ? ` ${l.confirms}x` : "") + " → " +
      (l.points ? `<b style="color:${UI.good}">+${l.points}</b>` : `<b style="color:${UI.bad}">0</b>`) +
      ` · ${l.score[0]} : ${l.score[1]}`)).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    const nm = nameOf(t);
    if (m.kind === "miss") return { main: "–", sub: nm + " · miss", cls: "dead" };
    if (m.kind === "burnt") return { main: "–", sub: nm + " · burnt", cls: "dead" };
    if (m.kind === "off") return { main: "–", sub: nm + " · not confirmed", cls: "dead" };
    if (m.kind === "call") return { main: m.value, sub: nm + " · call" };
    return { main: `<span style="color:${UI.good}">+${m.gain}</span>`, sub: nm + " · confirmed" };
  },

  /* Burnt beds are covered in dark, the called bed lights up in the thrower's
     colour – so the board itself shows what matters right now. */
  paint(layer) {
    const g = this.g;
    if (g.lock) g.burnt.forEach((key) => this.paintField(layer, key, "#05070c", 0.72));
    const e = this.live();
    if (!e.call) return;
    this.paintField(layer, e.call, this.col(g.thrower), 0.55, "#ffffff");
    this.paintTag(layer, e.call, e.points ? "+" + e.points : String(valueOf(e.call)));
  },

  /* Colour a bed (number + ring) – with an outline so that even a narrow
     double or triple ring stands out (bedWedge comes from board.js). */
  paintField(layer, key, fill, opacity, stroke) {
    const [n, m] = partsOf(key);
    const attrs = stroke ? { opacity, stroke, "stroke-width": 0.012 } : { opacity };
    bedWedge(n, m, fill, attrs).forEach((el) => layer.appendChild(el));
  },

  /* Stake or points so far as a tag at the called bed – just beside the ring
     so it does not cover the coloured highlight itself. */
  paintTag(layer, key, text) {
    const [n, m] = partsOf(key);
    const r = n === 25 ? 0.17
      : m === 3 ? R.tIn - 0.115
      : m === 2 ? R.dIn - 0.125
      : (R.tOut + R.dIn) / 2;
    const [x, y] = pt(r, n === 25 ? 0 : ORDER.indexOf(n) * 18);
    const g = svg("g", { transform: `translate(${x} ${y})` });
    g.appendChild(svg("circle", { r: 0.066, fill: "#12141a", opacity: 0.85 }));
    const t = svg("text", { "font-size": 0.054, fill: "#ffffff", "font-weight": "700",
      "text-anchor": "middle", "dominant-baseline": "central" });
    t.textContent = text;
    g.appendChild(t);
    layer.appendChild(g);
  },
});
