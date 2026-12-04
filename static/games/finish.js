/* Finish Duel – checkout practice, solo or with up to four.

   Each round all players get the SAME score to check out and one visit
   each to do it (exactly to zero, last dart a double, Bullseye counts as a
   double). Points are measured against the par of the number – that is,
   how few darts it needs at all. Whoever misses sees, at the end of the
   round, the route the checkout table would have suggested.

   Why as practice: the finish decides real games but hardly gets practised
   in a normal 501 (you get there once or twice per leg). Here every visit
   is a checkout attempt – with setup darts at the trebles and doubles under
   pressure. Because everyone gets the same number the comparison is fair, and
   the practice card next to the board shows afterwards exactly which numbers
   you have nailed and which you have not.

   Pattern A: nothing is written to this.g during a visit; everything goes
   through the pure function attempt(darts, rest). The new target is only
   drawn between rounds (onStart/onRound), never during a visit – so the
   preview stays free of randomness. */
import { defineGame } from "../core/game.js";
import { ORDER, R, bedWedge, nameOf, pt, scoreOf, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

/* ---------- Finish ranges ----------
   Which scores get drawn. 2–40 is pure doubles practice, 41–98 the everyday
   range (setup + double), from 99 on it takes three darts. */
const RANGES = {
  doubles:  { label: "Doubles (2–40)", min: 2, max: 40 },
  standard: { label: "Standard (41–98)", min: 41, max: 98 },
  big:      { label: "Big (99–170)", min: 99, max: 170 },
  mixed:    { label: "Mixed (2–170)", min: 2, max: 170 },
};
/* Cannot be done with three darts – never drawn as a target. */
const BOGEY = [159, 162, 163, 165, 166, 168, 169];

/* ---------- Checkout routes ----------
   The suggested route is built like a printed checkout table: first leave
   the most popular double possible, then set it up with the highest dart
   possible. Pure functions without state. */
const DOUBLE_PREF = [16, 20, 8, 12, 10, 4, 18, 2, 14, 6, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
const SETUP = [];                             // setup darts, from high to low
for (let n = 20; n >= 1; n--) SETUP.push({ name: "T" + n, value: 3 * n });
SETUP.push({ name: "SB", value: 25 });
for (let n = 20; n >= 1; n--) SETUP.push({ name: "S" + n, value: n });
const ALL = SETUP.slice();                    // plus the doubles – only for the fallback search
for (let n = 20; n >= 1; n--) ALL.push({ name: "D" + n, value: 2 * n });
ALL.push({ name: "DB", value: 50 });

/* The obvious setup dart for exactly this value – or nothing.
   Deliberately without doubles: nobody sets up on a double by choice. */
function dartFor(v) {
  if (v <= 0) return null;
  if (v === 50) return "DB";
  if (v === 25) return "SB";
  if (v <= 20) return "S" + v;
  if (v % 3 === 0 && v / 3 <= 20) return "T" + v / 3;
  return null;
}

/* The nice route: leave a preferred double, set it up high. */
function nice(n, darts) {
  if (n < 2 || darts < 1) return null;
  if (n === 50) return ["DB"];
  if (n <= 40 && n % 2 === 0) return ["D" + n / 2];
  if (darts < 2) return null;
  for (const d of DOUBLE_PREF) {              // two darts: leave double d
    const s = dartFor(n - 2 * d);
    if (s) return [s, "D" + d];
  }
  const bull = dartFor(n - 50);               // Bullseye to finish
  if (bull) return [bull, "DB"];
  if (darts < 3) return null;
  for (const f of SETUP) {                    // three darts: set up high
    const rest = nice(n - f.value, darts - 1);
    if (rest) return [f.name, ...rest];
  }
  return null;
}

/* Exhaustive search as a safety net: finds every route there is – including
   the odd ones "nice" leaves out for taste. That also makes route() the
   reliable answer to "can this still be done at all?". */
function any(n, darts) {
  if (n < 2 || darts < 1) return null;
  if (n === 50) return ["DB"];
  if (n <= 40 && n % 2 === 0) return ["D" + n / 2];
  if (darts < 2) return null;
  for (const d of ALL) {
    const rest = any(n - d.value, darts - 1);
    if (rest) return [d.name, ...rest];
  }
  return null;
}

function route(n, darts = 3) { return nice(n, darts) || any(n, darts); }

/* The par per number is needed on every render – computing it once is enough. */
const PAR = {};

/* "T20" -> [20, 3], "DB" -> [25, 2] – for the highlight on the board. */
function partsOfName(name) {
  if (name === "DB") return [25, 2];
  if (name === "SB") return [25, 1];
  return [parseInt(name.slice(1), 10), name[0] === "T" ? 3 : name[0] === "D" ? 2 : 1];
}

export default defineGame({
  id: "finish",
  title: "Finish Duel",
  icon: "checkered",
  group: "classic",
  players: [1, 4],
  blurb: "Checkout practice: everyone gets the same score.",
  rules: [
    "Each round a score is drawn – all players get the same one.",
    "Each player has one visit (three darts) to check it out: exactly to zero, and the last dart must be a double (Bullseye counts as a double).",
    "Bust (below zero, exactly 1 or zero without a double): the attempt is over and the remaining darts are lost.",
    "Each number has a par: the fewest darts it needs (40 = one dart, 76 = two, 141 = three).",
    "Points: checked out on par 3, one dart over 2, two over 1 – not checked out 0.",
    "Once you are done, take your darts out; darts not thrown cost nothing.",
    "The first throw moves on to the next player every round, so nobody always goes last and watches how it is done.",
    "At the end of each round the message shows the route from the checkout table – that is part of the practice.",
    "If you like, the suggested route is shown on the board during the visit (switch it off and it becomes a test).",
    "After the last round, most points wins. The practice card lists every number with its result.",
  ],
  setup: [
    { key: "rounds", type: "select", label: "Rounds", options: [5, 10, 15, 20], def: GAME.finish.rounds },
    { key: "range", type: "select", label: "Finish range",
      options: Object.entries(RANGES).map(([k, r]) => [k, r.label]), def: GAME.finish.range },
    { key: "hint", type: "check", label: "Suggest the route on the board", def: GAME.finish.hint },
  ],
  stats: [
    { key: "rest", kind: "big", init: "–", color: true },
    { key: "pts", kind: "small" },
    { key: "rate", kind: "small" },
  ],
  side: { title: "Practice card", kind: "table" },

  newState() {
    return { target: null, round: 1, pts: this.arr(0), hits: this.arr(0), tries: this.arr(0),
             used: this.arr(0), rest: this.arr(null), card: [], said: "" };
  },

  onStart() { this.newRound(); },
  startNote() { return `first finish: ${this.g.target}`; },

  /* ---------- Prepare the round ----------
     The random number is drawn right here – between visits, never during one
     (otherwise every render would roll again, see pattern B). */
  newRound() {
    const g = this.g;
    g.target = this.pickTarget(g.target);
    g.rest = this.arr(g.target);
    g.card.push({ target: g.target, res: this.arr(null) });
    this.startRound(g.starter);
    g.said = "";
    this.clearTurn();
  },

  pickTarget(avoid) {
    const r = RANGES[this.g.range] || RANGES.standard;
    let n = avoid;
    while (n === avoid || BOGEY.includes(n)) n = r.min + Math.floor(Math.random() * (r.max - r.min + 1));
    return n;
  },

  /* ---------- Scoring ----------
     Pure function: apply a visit to the remaining score. Returns the score
     left, darts used, points and a result per dart for the dart boxes. */
  attempt(darts, start) {
    let rest = start, used = 0, out = false, bust = false;
    const marks = [];
    for (const t of darts) {
      if (out || bust) { marks.push({ kind: "dead" }); continue; }
      used++;
      const r = rest - scoreOf(t);
      if (r === 0 && (segOf(t).multiplier || 0) === 2) {
        rest = 0; out = true;
        marks.push({ kind: "out", rest: 0 });
      } else if (r < 2) {                      // below zero, exactly 1 or zero without a double
        bust = true;
        marks.push({ kind: "bust", rest });
      } else {
        rest = r;
        marks.push({ kind: "ok", rest });
      }
    }
    // A bust means, as in a real game: back to the score before the visit –
    // the running scores of the single darts stay in marks.
    return { rest: bust ? start : rest, used, out, bust, marks,
             points: out ? Math.max(1, 3 - (used - this.par(start))) : 0 };
  },

  /* Par of a number: the fewest darts it needs. Points depend on that, not on
     the bare dart count – otherwise the 99–170 range (always three darts)
     could never score more than one point. */
  par(n) {
    if (PAR[n] === undefined) PAR[n] = route(n, 1) ? 1 : route(n, 2) ? 2 : 3;
    return PAR[n];
  },
  parText(n) { const k = this.par(n); return `${k} ${k === 1 ? "dart" : "darts"}`; },

  /* State of the current visit – outside of one, the start of the round. */
  live() {
    const g = this.g;
    const start = g.target || 0;
    if (g.phase !== "play") return this.attempt([], start);
    return this.attempt(this.pending, start);
  },

  /* How many darts are left in the visit? */
  left() { return Math.max(0, UI.dartsPerTurn - this.pending.length); },

  /* The route from here: if it still fits into the darts left, otherwise the
     route for a full visit – then the first dart simply means "set up". */
  way(rest, left) {
    return route(rest, Math.max(1, left)) || route(rest, UI.dartsPerTurn) || ["T20"];
  },
  canFinish(rest, left) { return !!route(rest, Math.max(1, left)); },

  /* Announce a checkout or a bust straight away – as in x01. */
  onDart() {
    const g = this.g;
    const e = this.live();
    const key = e.out ? "out" : e.bust ? "bust" : "";
    if (!key || key === g.said) return;
    g.said = key;
    if (e.out) {
      this.flash("Checkout!", `${this.name(g.thrower)} in ${e.used} ${e.used === 1 ? "dart" : "darts"} – ${e.points} points`);
      play("win");
    } else {
      this.flash("Bust", `${this.name(g.thrower)} stays on ${e.rest} – the attempt is over`);
      play("miss");
    }
  },

  /* ---------- Visit ---------- */
  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const e = this.attempt(darts, g.target);
    g.pts[p] += e.points;
    g.tries[p]++;
    if (e.out) { g.hits[p]++; g.used[p] += e.used; }
    g.rest[p] = e.out ? 0 : e.rest;
    g.card[g.round - 1].res[p] = { out: e.out, bust: e.bust, used: e.used, rest: e.rest, pts: e.points };
    g.said = "";
    return {
      main: `${this.name(p)}: ${this.resultText(g.card[g.round - 1].res[p])}`,
      cue: e.out ? "win" : "miss",
    };
  },

  resultText(res) {
    if (!res) return "–";
    if (res.out) return `checked out in ${res.used} ${res.used === 1 ? "dart" : "darts"} (+${res.pts})`;
    if (res.bust) return `bust, stays on ${res.rest}`;
    return `not checked out, ${res.rest} left`;
  },

  /* ---------- Round ---------- */
  onRound() {
    const g = this.g;
    const row = g.card[g.round - 1];
    const way = route(row.target, UI.dartsPerTurn);
    const both = this.seats().map((p) => `${this.name(p)}: ${this.resultText(row.res[p])}`).join(" · ");
    const got = row.res.some((r) => r && r.out);

    if (g.round >= g.rounds) {
      const w = this.leader(g.pts);
      return this.finish(this.n() === 1 ? `Practice over: ${g.pts[0]} points`
        : w === null ? "Draw" : this.name(w) + " wins the practice",
        `Points ${this.stand(g.pts)} · ` + this.seats().map((p) => this.rateText(p)).join(" · "));
    }
    g.round++;
    g.starter = this.after(g.starter);          // the first throw moves round in order
    this.newRound();
    // At the top the new number, below it who throws first and – as a learning
    // aid – how the old number would have gone by the checkout table.
    this.next(`Next finish: ${g.target}`,
      (this.n() > 1 ? `${this.name(g.starter)} to throw first · ` : "") +
      (way ? `${row.target} went like this: ${way.join(" ")}` : both),
      got ? "win" : "turn");
  },

  /* Checkout rate – the real result of the practice. */
  rate(p) {
    const g = this.g;
    return `${g.hits[p]} of ${g.tries[p]} checked out` +
      (g.hits[p] ? ` · avg ${(g.used[p] / g.hits[p]).toFixed(1)} darts` : "");
  },
  rateText(p) { return `${this.name(p)}: ${this.rate(p)}`; },

  /* ---------- Display ---------- */
  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Practice over"
      : `Round ${g.round} / ${g.rounds} · Finish ${g.target} (${this.parText(g.target)})`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") {
      return `${this.winnerText(g.pts)} · ${this.versus(g.pts)} points`;
    }
    const e = this.live();
    if (e.out) return `checked out in ${e.used} · ${e.points} points`;
    if (e.bust) return `bust · back to ${e.rest}`;
    const left = this.left();
    // The remaining score is shown large on the player card; here only the route.
    return !g.hint ? ""
      : this.canFinish(e.rest, left) ? `Route: ${this.way(e.rest, left).join(" ")}`
      : `no finish left – set up with ${this.way(e.rest, left)[0]}`;
  },

  stat(p) {
    const g = this.g;
    if (this.isBull() || !g.target) return { rest: "–", pts: "", rate: "" };
    // At the end the points count, not what was left in the last round.
    if (g.phase === "done") return { rest: g.pts[p], restColor: "", pts: "points", rate: this.rate(p) };
    const e = this.live();
    const mine = g.phase === "play" && p === g.thrower;
    const rest = mine ? (e.out ? 0 : e.rest) : g.rest[p];
    const res = g.card[g.round - 1] && g.card[g.round - 1].res[p];
    return {
      rest: rest === 0 ? "out" : rest,
      restColor: rest === 0 ? UI.good : (res && res.bust) ? UI.bad : "",
      pts: `${g.pts[p]} points`,
      rate: g.tries[p] ? this.rate(p) : "",
    };
  },

  /* Practice card: every number with every player's result. That is what you
     play this for – afterwards you see which finishes you have nailed. */
  shortName(p) { return this.name(p).trim().slice(0, this.n() > 2 ? 6 : 10); },

  cell(res) {
    if (!res) return `<td>·</td>`;
    if (res.out) return `<td class="ace">✓ ${res.used}</td>`;
    if (res.bust) return `<td class="bad">bust</td>`;
    return `<td>${res.rest}</td>`;
  },

  sideHtml() {
    const g = this.g;
    const head = `<tr><th>Finish</th>` +
      this.seats().map((p) => `<th style="color:${this.col(p)}">${esc(this.shortName(p))}</th>`).join("") +
      `</tr>`;
    const rows = g.card.map((row, i) =>
      `<tr><td>${i + 1}. ${row.target}</td>` +
      this.seats().map((p) => this.cell(row.res[p])).join("") + `</tr>`).join("");
    const sum = `<tr><td class="sum">Points</td>` +
      this.seats().map((p) => `<td class="sum">${g.pts[p]}</td>`).join("") + `</tr>`;
    return head + rows + sum;
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    const nm = nameOf(t);
    if (m.kind === "out") return { main: `<span style="color:${UI.good}">0</span>`, sub: nm + " · out!" };
    if (m.kind === "bust") return { main: `<span style="color:${UI.bad}">Bust</span>`, sub: nm, cls: "dead" };
    if (m.kind === "dead") return { main: "–", sub: nm + " · lost", cls: "dead" };
    return { main: m.rest, sub: nm };
  },

  /* The next dart of the route lights up on the board – that is the actual
     learning aid: you see at once where to aim. */
  paint(layer) {
    const g = this.g;
    if (!g.hint || g.phase !== "play" || !g.target) return;
    const e = this.live();
    if (e.out || e.bust) return;
    const aim = this.way(e.rest, this.left())[0];
    const [n, m] = partsOfName(aim);
    bedWedge(n, m, this.col(g.thrower), { opacity: 0.55, stroke: "#ffffff", "stroke-width": 0.012 })
      .forEach((el) => layer.appendChild(el));
    this.paintTag(layer, n, m, String(e.rest));
  },

  /* Tag with the remaining score next to the highlighted bed. */
  paintTag(layer, n, m, text) {
    const r = n === 25 ? 0.17
      : m === 3 ? R.tIn - 0.115
      : m === 2 ? R.dIn - 0.125
      : (R.tOut + R.dIn) / 2;
    const [x, y] = pt(r, n === 25 ? 0 : ORDER.indexOf(n) * 18);
    const g = svg("g", { transform: `translate(${x} ${y})` });
    g.dataset.tag = `translate(${x} ${y})`;     // same size when zooming (board.js)
    g.appendChild(svg("circle", { r: 0.072, fill: "#12141a", opacity: 0.85 }));
    const t = svg("text", { "font-size": 0.054, fill: "#ffffff", "font-weight": "700",
      "text-anchor": "middle", "dominant-baseline": "central" });
    t.textContent = text;
    g.appendChild(t);
    layer.appendChild(g);
  },
});
