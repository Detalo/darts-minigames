/* Vault – a new code in every visit, a number. The points of the darts
   are subtracted; whoever gets to exactly zero cracks the vault and takes
   the code as loot. Below zero sets off the alarm, still above zero after
   three darts the vault stays shut – neither earns anything.

   The code is drawn when the visit changes and is stored in g.code, so
   "undo" and online play see the same one. Pattern A for the darts. */
import { defineGame } from "../core/game.js";
import { scoreOf } from "../core/board.js";
import { esc } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const SAFES = {
  small: { text: "small vault (20–50)", lo: 20, hi: 50 },
  bank: { text: "bank vault (51–100)", lo: 51, hi: 100 },
  reserve: { text: "central bank (101–170)", lo: 101, hi: 170 },
};

export default defineGame({
  id: "vault",
  title: "Vault",
  icon: "safe",
  group: "mini",
  players: [1, 4],
  blurb: "Bring the code down to exactly zero with three darts.",
  rules: [
    "In every visit the thrower gets a new code – a number between 20 and 170, depending on the vault.",
    "The points of the darts are subtracted. Exactly zero: vault cracked, the code goes into your account as loot.",
    "Below zero: alarm, the visit is over. Still above zero after three darts: the vault stays shut. Neither earns anything.",
    "No double needed at the end – any way of getting to exactly zero counts.",
    "After the last round the biggest loot wins.",
  ],
  setup: [
    { key: "safe", type: "select", label: "Vault",
      options: [["small", "small (20–50)"], ["bank", "Bank (51–100)"], ["reserve", "Central bank (101–170)"]], def: GAME.vault.safe },
    { key: "rounds", type: "select", label: "Rounds", options: [5, 8, 10], def: GAME.vault.rounds },
  ],
  stats: [
    { key: "loot", kind: "big", init: 0 },
    { key: "info", kind: "small" },
  ],
  side: { title: "Vault", kind: "list" },

  newState() { return { loot: this.arr(0), cracked: this.arr(0), round: 1, code: 0, log: [] }; },

  newCode() {
    const s = SAFES[this.g.safe] || SAFES.small;
    this.g.code = s.lo + Math.floor(Math.random() * (s.hi - s.lo + 1));
  },
  onStart() { this.newCode(); },

  startNote() { return `First code: ${this.g.code}`; },

  /* ---------- Scoring ---------- */
  simulate(darts) {
    let rest = this.g.code, alarm = false, open = false;
    const marks = darts.map((t) => {
      if (alarm || open) return { kind: "void" };
      const v = scoreOf(t);
      rest -= v;
      if (rest < 0) { alarm = true; return { kind: "alarm", v }; }
      if (rest === 0) { open = true; return { kind: "open", v }; }
      return { kind: "sub", v, rest };
    });
    return { rest: Math.max(0, rest), marks, alarm, open };
  },

  live() { return this.simulate(this.g.phase === "play" ? this.pending : []); },

  onDart(t) {
    const st = this.live();
    if (st.alarm) play("hurt");
    else if (st.open) play("win");
  },

  onTurn(darts) {
    const g = this.g, p = g.thrower;
    const st = this.simulate(darts);
    const code = g.code;
    if (st.open) { g.loot[p] += code; g.cracked[p]++; }
    const text = st.open ? `${code} cracked` : st.alarm ? `${code}: alarm` : `${code}: shut (${st.rest} left)`;
    g.log.unshift({ p, text });
    this.newCode();
    return { main: `${this.name(p)}: ${text}`, sub: `New code: ${g.code}`, cue: st.open ? "win" : st.alarm ? "hurt" : "miss" };
  },

  onRound(turns, msg) {
    const g = this.g;
    if (g.round >= g.rounds) {
      const w = this.leader(g.loot);
      return this.finish(w === null ? "Draw" : this.name(w) + " wins", this.stand(g.loot));
    }
    g.round++;
    this.startRound(g.starter);
    this.next(`Round ${g.round} – ${this.name(g.starter)} starts`, this.msgText(msg), (msg && msg.cue) || "turn");
  },

  /* ---------- Display ---------- */
  phaseText() { return this.g.phase === "done" ? "Game over" : `Round ${this.g.round} / ${this.g.rounds}`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return this.winnerText(g.loot);
    const st = this.live();
    return st.open ? "Cracked!" : st.alarm ? "Alarm!" : `Code ${g.code} – bring it down to 0` + (this.pending.length ? ` · ${st.rest} left` : "");
  },

  stat(p) {
    const g = this.g;
    return { loot: g.loot[p], info: `${g.cracked[p]} cracked` };
  },

  sideHtml() {
    const g = this.g;
    const st = this.live();
    const head = g.phase === "play"
      ? `<li class="table vault"><span>Code</span><b>${g.code}</b><span>left</span><b class="${st.alarm ? "bad" : st.open ? "good" : ""}">${st.alarm ? "Alarm" : st.rest}</b></li>` : "";
    return head + g.log.slice(0, UI.logLines).map((l) => this.li(l.p, esc(l.text))).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    if (m.kind === "sub") return { main: `−${m.v}`, sub: `${m.rest} left` };
    if (m.kind === "open") return { main: `−${m.v}`, sub: "cracked" };
    if (m.kind === "alarm") return { main: `−${m.v}`, sub: "Alarm", cls: "dead" };
    return { main: "–", sub: "void", cls: "dead" };
  },
});
