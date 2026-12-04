/* Kaiju – a monster takes the city apart. Each of the 20 numbers is a
   district with a few floors (g.floors). Single knocks down one floor,
   Double is a tail swipe (the number and its two neighbours one each),
   Triple a laser beam (the whole district falls, double points), Bull
   a stomp (one floor in every district). Every floor brings points.
   Over after the last round or when the city lies in rubble.

   Pattern A: simulate() works it out from this.g and the darts, and it is
   only committed in onTurn. */
import { defineGame } from "../core/game.js";
import { ORDER, R, boardTag, markWedge, numberWedge, pt, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const PTS = 10;

export default defineGame({
  id: "kaiju",
  title: "Kaiju",
  icon: "kaiju",
  group: "arcade",
  players: [1, 4],
  blurb: "Take the city apart as a giant monster – whoever makes more rubble wins.",
  rules: [
    "Every number is a district with a few floors. Damaged districts turn orange and show how many floors are still standing; rubble is black.",
    "Single: punch – one floor in this district.",
    "Double: tail swipe – one floor each in the number and its two neighbours.",
    "Triple: laser beam – the whole district falls at once, every floor counts double.",
    "Bull (outer bull or bullseye): stomp – one floor in every district that is still standing.",
    `Every floor knocked down brings ${PTS} points (${2 * PTS} with the laser). Rubble brings nothing more.`,
    "Over after the last round or as soon as the whole city lies in rubble. The most points win.",
  ],
  setup: [
    { key: "floors", type: "select", label: "Floors per district", options: [3, 5, 8], def: GAME.kaiju.floors },
    { key: "rounds", type: "select", label: "Rounds", options: [5, 8, 12], def: GAME.kaiju.rounds },
  ],
  stats: [
    { key: "score", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Log", kind: "list" },

  newState() { return { city: {}, score: this.arr(0), round: 1, log: [] }; },

  afterSetup() {
    const g = this.g;
    g.city = Object.fromEntries(ORDER.map((n) => [n, g.floors]));
  },

  startNote() { return "Single, Double, Triple or Bull – every hit knocks something down"; },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const g = this.g;
    const city = Object.assign({}, g.city);
    const hits = darts.map((t) => {
      const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      if (!n || !m) return { pts: 0, what: "miss" };
      if (n === 25) {
        let k = 0;
        ORDER.forEach((x) => { if (city[x] > 0) { city[x]--; k++; } });
        return { pts: k * PTS, what: `Stomp: ${k} floors` };
      }
      if (m === 3) {
        const k = city[n];
        city[n] = 0;
        return { pts: k * 2 * PTS, what: k ? `Laser: ${n} falls (${k})` : `${n} is already rubble` };
      }
      if (m === 2) {
        const i = ORDER.indexOf(n);
        let k = 0;
        [n, ORDER[(i + 19) % 20], ORDER[(i + 1) % 20]].forEach((x) => { if (city[x] > 0) { city[x]--; k++; } });
        return { pts: k * PTS, what: `Tail swipe: ${k} floors` };
      }
      if (city[n] > 0) { city[n]--; return { pts: PTS, what: `Punch on ${n}` }; }
      return { pts: 0, what: `${n} is already rubble` };
    });
    const pts = hits.reduce((s, h) => s + h.pts, 0);
    const razed = ORDER.every((x) => city[x] <= 0);
    return { city, hits, pts, razed };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const h = this.live().hits[this.pending.indexOf(t)];
    if (h && h.pts >= 3 * PTS) play("hurt");
  },

  /* ---------- Visit and round ---------- */
  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const st = this.simulate(darts);
    g.city = st.city;
    g.score[p] += st.pts;
    g.log.unshift({ p, text: `R${g.round}: +${st.pts}` });
    if (st.razed) {
      const w = this.leader(g.score);
      this.finish("The city lies in rubble",
        (w === null ? "Draw" : this.name(w) + " wins") + ` · ${this.stand(g.score)}`);
      return null;
    }
    return { main: `${this.name(p)}: +${st.pts}`, cue: st.pts ? "turn" : "miss" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= g.rounds) {
      const w = this.leader(g.score);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins",
        `${this.stand(g.score)} · ${this.standing()} floors still standing`);
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round} – ${this.name(g.starter)} starts`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  standing(city = this.g.city) { return ORDER.reduce((s, n) => s + Math.max(0, city[n] || 0), 0); },

  /* ---------- Display ---------- */
  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Game over" : `Round ${g.round} / ${g.rounds} · ${this.standing(this.live().city)} floors`;
  },

  turnText() {
    if (this.g.phase === "done") return this.winnerText(this.g.score);
    const st = this.live();
    return this.pending.length ? `+${st.pts}` : "Knock the city down";
  },

  stat(p) {
    const g = this.g, st = this.live();
    const mine = p === g.thrower && g.phase === "play" ? st.pts : 0;
    return { score: g.score[p] + mine, info: mine ? `+${mine} this visit` : "" };
  },

  sideHtml() { return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p, l.text)).join(""); },

  box(t, i) {
    const h = this.live().hits[i] || {};
    return h.pts ? { main: `+${h.pts}`, sub: h.what } : { main: "–", sub: h.what, cls: "dead" };
  },

  /* The city: undamaged districts stay untouched (the board should stay
     calm). Damaged ones turn orange, the more is missing the stronger, and
     carry the number of floors still standing. Whatever is hit in this visit
     lights up brightly. Rubble is dark. */
  paint(layer) {
    const g = this.g, st = this.live();
    if (!g.floors) return;
    ORDER.forEach((n, i) => {
      const h = Math.max(0, st.city[n] || 0);
      if (!h) {
        layer.appendChild(numberWedge(n, R.obull, R.dOut, "#0b0d12", 0.75));
        return;
      }
      if (h >= g.floors) return;
      const fresh = h < (g.city[n] || 0);
      const lost = 1 - h / g.floors;
      layer.appendChild(markWedge(n, fresh ? "#e11d48" : "#f97316", 0.3 + 0.45 * lost));
      boardTag(layer, pt((R.tOut + R.dIn) / 2, i * 18), h);
    });
  },
});
