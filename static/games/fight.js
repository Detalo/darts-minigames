/* Fight Club – two to four players, two numbers of their own each.
   Hitting someone else's number costs its owner lives (Single 1, Double 2,
   Triple 3) – no matter who throws. Hitting one of your own heals you by the
   same amount. Every X rounds new numbers are drawn. Whoever drops to 0 lives
   is out; play goes on until only one is left standing. */
import { defineGame } from "../core/game.js";
import { ORDER, R, markWedge, nameOf, numberWedge, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "fight",
  title: "Fight Club",
  icon: "swords",
  group: "mini",
  players: [2, 4],
  blurb: "Hit other players' numbers, heal yourself with your own.",
  rules: [
    "Each player owns two numbers, marked in their colour on the board.",
    "Hit someone else's number and its owner loses lives: Single 1, Double 2, Triple 3.",
    "Hit one of your own and you heal by the same amount – up to your starting lives at most.",
    "Every X rounds new numbers are drawn (configurable). A round is one visit per player.",
    "Bull and Bullseye belong to nobody and have no effect.",
    "Whoever drops to 0 lives is out – their numbers then have no effect. The last one standing wins.",
  ],
  setup: [
    { key: "lives", type: "select", label: "Lives", options: [3, 5, 7, 10, 15], def: GAME.fight.lives },
    { key: "rotate", type: "select", label: "New numbers every … rounds",
      options: [1, 2, 3, 5, [99, "never"]], def: GAME.fight.rotate },
  ],
  stats: [{ key: "life", kind: "big", init: "5 ♥", color: true }, { key: "fields", kind: "nums" }],
  side: { title: "Visits", kind: "list" },

  newState(cfg) {
    return { max: cfg.lives, hp: this.arr(cfg.lives), fields: this.rollFields(), round: 1, log: [] };
  },

  afterSetup() {
    const g = this.g;
    g.max = g.lives;
    g.hp = this.arr(g.lives);
    g.fields = this.rollFields();
  },

  /* Whoever is on 0 lives does not throw any more. */
  isOut(p) { return this.g.hp[p] <= 0; },

  startNote() { return this.fieldNote(); },
  fieldNote() {
    return this.active().map((p) => `${this.name(p)}: ${this.g.fields[p].join(" & ")}`).join(" · ");
  },

  // Draw different numbers: two per player.
  rollFields() {
    const pool = ORDER.slice();
    return this.arr(() => [0, 1].map(() => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]));
  },

  /* Who owns number n? -1 if nobody. */
  ownerOf(n) { return this.g.fields.findIndex((f) => f.includes(n)); },

  /* ---------- Effect of a dart ----------
     Bull belongs to nobody and has no effect. */
  effect(t, thrower) {
    const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
    if (!n || !m || n === 25) return null;
    const g = this.g;
    const who = this.ownerOf(n);
    if (who < 0 || g.hp[who] <= 0) return null;      // nobody's or already out
    return { kind: who === thrower ? "heal" : "hit", who, amount: m };
  },

  // Lives after the current visit (preview, without committing it)
  preview() {
    const g = this.g, hp = g.hp.slice();
    this.pending.forEach((t) => {
      const e = this.effect(t, g.thrower);
      if (e) hp[e.who] = e.kind === "heal"
        ? Math.min(g.max, hp[e.who] + e.amount) : Math.max(0, hp[e.who] - e.amount);
    });
    return hp;
  },

  // Make the dart's effect audible
  onDart(t) {
    const e = this.effect(t, this.g.thrower);
    if (e) play(e.kind === "heal" ? "heal" : "hurt");
  },

  /* ---------- Visit ---------- */
  onTurn(darts) {
    const g = this.g;
    let dmg = 0, heal = 0;
    const hurt = {};                               // damage per player hit
    darts.forEach((t) => {
      const e = this.effect(t, g.thrower);
      if (!e) return;
      const before = g.hp[e.who];
      g.hp[e.who] = e.kind === "heal"
        ? Math.min(g.max, before + e.amount) : Math.max(0, before - e.amount);
      if (e.kind === "heal") heal += g.hp[e.who] - before;
      else { dmg += before - g.hp[e.who]; hurt[e.who] = (hurt[e.who] || 0) + before - g.hp[e.who]; }
    });
    g.log.unshift({ p: g.thrower, round: g.round, hit: this.hits(darts), dmg, heal, hp: g.hp.slice() });

    const fresh = this.seats().filter((p) => g.hp[p] <= 0 && !(g.ko || []).includes(p));
    g.ko = (g.ko || []).concat(fresh);
    const alive = this.active();
    if (alive.length <= 1) {
      const w = alive[0];
      this.finish(w === undefined ? "All K.O." : this.name(w) + " wins",
        `${fresh.map((p) => this.name(p)).join(" & ")} on 0 lives · Round ${g.round}`);
      return null;
    }
    // "Ann: Ben −3, +1 healed" – who took how much.
    const parts = Object.keys(hurt).map((q) => `${this.name(+q)} −${hurt[q]}`);
    if (heal) parts.push(`+${heal} healed`);
    const what = `${this.name(g.thrower)}: ${parts.join(", ") || "no effect"}`;
    if (fresh.length) {
      return { main: `${fresh.map((p) => this.name(p)).join(" & ")} K.O.`, sub: what, cue: "hurt" };
    }
    return { main: what, cue: dmg ? "hurt" : heal ? "heal" : "turn" };
  },

  /* ---------- Round ---------- */
  onRound(turns, msg) {
    const g = this.g;
    g.round++;
    this.startRound(g.starter);
    if ((g.round - 1) % g.rotate === 0) {          // draw new numbers
      g.fields = this.rollFields();
      return this.next(`Round ${g.round}: new numbers`, this.fieldNote(), "win");
    }
    this.next(this.name(g.thrower) + " to throw", `Round ${g.round} · ${this.msgText(msg)}`);
  },

  /* ---------- Display ---------- */
  paint(layer) {
    const g = this.g;
    this.active().forEach((p) => g.fields[p].forEach((num) => {
      const w = markWedge(num, this.col(p), GAME.fight.fieldOpacity);
      if (w) layer.appendChild(w);
    }));
  },

  /* At the top the situation (round, number change), in large the thrower's
     task: which numbers to attack, which ones heal. */
  phaseText() {
    const g = this.g;
    if (g.phase === "done") return "K.O.";
    const next = g.rotate - ((g.round - 1) % g.rotate);
    return `Round ${g.round}` + (g.rotate >= 99 ? "" : ` · new numbers in ${next} ${next === 1 ? "round" : "rounds"}`);
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") {
      const alive = this.active();
      return alive.length === 1 ? "Winner: " + this.name(alive[0]) : "All K.O.";
    }
    const p = g.thrower;
    const foes = this.active().filter((q) => q !== p).flatMap((q) => g.fields[q]);
    return `Attack: ${foes.join(", ")} · heal: ${g.fields[p].join(", ")}`;
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const hp = bull ? g.hp : this.preview();
    return {
      life: hp[p] + " ♥",
      lifeColor: hp[p] <= Math.max(1, g.max * 0.25) ? UI.bad : "",
      fields: bull ? '<span class="num empty">?</span><span class="num empty">?</span>'
        : g.fields[p].map((n) => `<span class="num">${n}</span>`).join(""),
    };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p,
      `R${l.round}: ${l.hit} ` +
      (l.dmg ? `<b style="color:${UI.bad}">-${l.dmg}</b> ` : "") +
      (l.heal ? `<b style="color:${UI.good}">+${l.heal}</b> ` : "") +
      `→ ${this.stand(l.hp)}`)).join("");
  },

  box(t) {
    const e = this.effect(t, this.g.thrower);
    if (!e) return { main: 0, sub: nameOf(t), cls: "dead" };
    const heal = e.kind === "heal";
    return {
      main: `<span style="color:${heal ? UI.good : UI.bad}">${heal ? "+" : "−"}${e.amount}</span>`,
      sub: `${nameOf(t)} · ${heal ? "healed" : this.name(e.who)}`,
    };
  },
});
