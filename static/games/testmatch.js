/* Test Match – cricket as played on the grass, not darts cricket. One
   bats, one bowls, one visit each in turn. The batter collects runs:
   everything over 40 points in a visit counts. The bowler takes wickets:
   Bull 1, Bullseye 2. If the batter misses the board, that is a wicket
   too. After 10 wickets (configurable) the sides change; in the second
   innings the batter wins at once as soon as they are ahead, otherwise
   after the last wicket whoever has more runs wins.

   Pattern A: simulate() works out the current visit from g, it is
   committed in onTurnEnd. */
import { defineGame } from "../core/game.js";
import { R, scoreOf, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const PAR = 40;

export default defineGame({
  id: "testmatch",
  title: "Test Match",
  icon: "bat",
  group: "table",
  players: [2, 2],
  blurb: "Bat and bowl: runs over 40, wickets in the bull.",
  rules: [
    "Whoever wins the bull-off bats first, the other bowls. You take turns, one visit each.",
    `Batter: everything over ${PAR} points in a visit is runs (60 points = 20 runs).`,
    "A dart from the batter that misses the board costs a wicket at once.",
    "Bowler: Bull takes 1 wicket, Bullseye 2. Other hits do nothing.",
    "Once all wickets have fallen, the sides change (second innings).",
    "In the second innings the batter wins at once as soon as they have more runs. If the last wicket falls first, the first batter wins – on equal runs it is a draw.",
  ],
  setup: [{ key: "wickets", type: "select", label: "Wickets per innings", options: [3, 5, 10], def: GAME.testmatch.wickets }],
  stats: [
    { key: "runs", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Score", kind: "list" },

  newState() { return { runs: this.arr(0), inn: 1, bat: 0, down: 0, log: [] }; },

  onStart(p) { this.g.bat = p; },

  startNote() { return `${this.name(this.g.bat)} bats first`; },

  bowler() { return 1 - this.g.bat; },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    const g = this.g;
    const batting = g.thrower === g.bat;
    let down = g.down, total = 0;
    const marks = darts.map((t) => {
      if (down >= g.wickets) return { kind: "void" };
      const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      if (batting) {
        if (!n || !m) { down++; return { kind: "out" }; }
        total += scoreOf(t);
        return { kind: "pts", v: scoreOf(t) };
      }
      if (n === 25 && m) { down = Math.min(g.wickets, down + m); return { kind: "wicket", k: m }; }
      return { kind: "dot" };
    });
    const runs = batting ? Math.max(0, total - PAR) : 0;
    return { batting, total, runs, down, marks };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const m = this.live().marks[this.pending.indexOf(t)] || {};
    if (m.kind === "out" || m.kind === "wicket") play("hurt");
  },

  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const p = g.thrower;
    const st = this.simulate(darts);
    const fell = st.down - g.down;
    g.runs[g.bat] += st.runs;
    g.down = st.down;
    const text = st.batting
      ? `${st.total} points → ${st.runs} runs` + (fell ? ` · ${fell} wicket${fell > 1 ? "s" : ""}` : "")
      : fell ? `${fell} wicket${fell > 1 ? "s" : ""}` : "no wicket";
    g.log.unshift({ p, text: `Innings ${g.inn}: ${text}` });

    // Second innings: being ahead means winning.
    if (g.inn === 2 && g.runs[g.bat] > g.runs[this.bowler()]) {
      return this.finish(this.name(g.bat) + " wins", `${this.stand(g.runs)} runs · with ${g.wickets - g.down} wickets left`);
    }
    if (g.down >= g.wickets) {
      if (g.inn === 2) {
        const w = this.leader(g.runs);
        return this.finish(w === null ? "Draw" : this.name(w) + " wins", `${this.stand(g.runs)} runs`);
      }
      g.inn = 2;
      g.down = 0;
      g.bat = this.bowler();
      // Visits keep alternating: whoever took the last wicket does not throw
      // twice in a row just because they bat now.
      g.thrower = 1 - p;
      const first = g.thrower === g.bat ? "" : ` · ${this.name(g.thrower)} bowls first`;
      return this.next("Change of sides", `${this.name(g.bat)} bats – target: ${g.runs[1 - g.bat] + 1} runs${first}`, "turn");
    }
    g.thrower = 1 - p;
    this.next(this.name(g.thrower) + (g.thrower === g.bat ? " bats" : " bowls"), `${this.name(p)}: ${text}`,
      fell ? "hurt" : st.runs ? "turn" : "miss");
  },

  /* ---------- Display ---------- */
  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Game over" : `Innings ${g.inn} · ${this.live().down} / ${g.wickets} wickets`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "";
    const st = this.live();
    if (st.batting) return this.pending.length ? `${st.total} points · ${st.runs} runs` : `Batting – over ${PAR} counts`;
    return "Bowling – hit the bull";
  },

  stat(p) {
    const g = this.g, st = this.live();
    const add = g.phase === "play" && p === g.bat ? st.runs : 0;
    return { runs: g.runs[p] + add, info: g.phase !== "play" ? "runs" : p === g.bat ? "batting" : "bowling" };
  },

  sideHtml() {
    const g = this.g;
    const head = g.phase === "play" ? `<li class="table">${esc(this.name(g.bat))} bats · ${this.live().down}/${g.wickets} wickets` +
      (g.inn === 2 ? ` · target ${g.runs[1 - g.bat] + 1}` : "") + "</li>" : "";
    return head + g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "pts") return { main: m.v, sub: segOf(t).name };
    if (m.kind === "out") return { main: "OUT", sub: "miss – wicket", cls: "dead" };
    if (m.kind === "wicket") return { main: m.k === 2 ? "2 W" : "W", sub: m.k === 2 ? "Bullseye" : "Bull" };
    if (m.kind === "dot") return { main: "·", sub: segOf(t).name || "", cls: "dead" };
    return { main: "–", sub: "void", cls: "dead" };
  },

  /* For the bowler the bull lights up – that is the only place to take wickets. */
  paint(layer) {
    const g = this.g;
    if (g.thrower === g.bat) return;
    layer.appendChild(svg("circle", { r: R.obull, fill: "none", stroke: this.col(g.thrower), "stroke-width": 0.03, opacity: 0.9 }));
  },
});
