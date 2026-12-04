/* Fight Club – two players, two numbers of their own each.
   Hitting one of the opponent's numbers costs them lives (Single 1, Double 2,
   Triple 3). Hitting one of your own heals you by the same amount.
   Every X rounds new numbers are drawn. Whoever drops to 0 lives loses. */
import { defineGame, OTHER } from "../core/game.js";
import { ORDER, R, nameOf, numberWedge, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "fight",
  title: "Fight Club",
  icon: "swords",
  group: "mini",
  blurb: "Two numbers each: your opponent takes your lives, hits on your own heal you.",
  rules: [
    "Each player owns two numbers, marked in their colour on the board.",
    "Hit one of your opponent's numbers and they lose lives: Single 1, Double 2, Triple 3.",
    "Hit one of your own and you heal by the same amount – up to your starting lives at most.",
    "Every X rounds new numbers are drawn (configurable). A round is one visit per player.",
    "Bull and Bullseye belong to nobody and have no effect.",
    "Whoever drops to 0 lives loses.",
  ],
  setup: [
    { key: "lives", type: "select", label: "Lives", options: [3, 5, 7, 10, 15], def: GAME.fight.lives },
    { key: "rotate", type: "select", label: "New numbers every", suffix: "rounds",
      options: [1, 2, 3, 5, 99], def: GAME.fight.rotate },
  ],
  stats: [{ key: "life", kind: "big", init: "5 ♥", color: true }, { key: "fields", kind: "nums" }],
  side: { title: "Visits", kind: "list" },

  newState(cfg) {
    return { max: cfg.lives, hp: [cfg.lives, cfg.lives], fields: this.rollFields(), round: 1, log: [] };
  },

  afterSetup() {
    const g = this.g;
    g.max = g.lives;
    g.hp = [g.lives, g.lives];
    g.fields = this.rollFields();
  },

  startNote() { return this.fieldNote(); },
  fieldNote() {
    return [0, 1].map((p) => `${this.name(p)}: ${this.g.fields[p].join(" & ")}`).join(" · ");
  },

  // Draw four different numbers: two per player.
  rollFields() {
    const pool = ORDER.slice();
    const pick = Array.from({ length: 4 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return [[pick[0], pick[1]], [pick[2], pick[3]]];
  },

  /* ---------- Effect of a dart ----------
     Bull belongs to nobody and has no effect. */
  effect(t, thrower) {
    const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
    if (!n || !m || n === 25) return null;
    const g = this.g;
    if (g.fields[thrower].includes(n)) return { kind: "heal", who: thrower, amount: m };
    if (g.fields[OTHER(thrower)].includes(n)) return { kind: "hit", who: OTHER(thrower), amount: m };
    return null;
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
    darts.forEach((t) => {
      const e = this.effect(t, g.thrower);
      if (!e) return;
      const before = g.hp[e.who];
      g.hp[e.who] = e.kind === "heal"
        ? Math.min(g.max, before + e.amount) : Math.max(0, before - e.amount);
      if (e.kind === "heal") heal += g.hp[e.who] - before; else dmg += before - g.hp[e.who];
    });
    g.log.unshift({ p: g.thrower, round: g.round, hit: this.hits(darts), dmg, heal, hp: g.hp.slice() });

    const dead = g.hp.findIndex((l) => l <= 0);
    if (dead >= 0) {
      this.finish(this.name(OTHER(dead)) + " wins",
        `${this.name(dead)} is on 0 lives · Round ${g.round}`);
      return null;
    }
    const sub = [dmg && `${dmg} damage`, heal && `${heal} healed`].filter(Boolean).join(" · ");
    return { sub: sub || "no effect" };
  },

  /* ---------- Round ---------- */
  onRound(turns, msg) {
    const g = this.g;
    g.round++;
    g.thrower = g.starter;
    if ((g.round - 1) % g.rotate === 0) {          // draw new numbers
      g.fields = this.rollFields();
      return this.next("New numbers", this.fieldNote(), "win");
    }
    this.next(this.name(g.thrower) + " to throw",
      `Round ${g.round} · ` + ((msg && msg.sub) || "board is clear"));
  },

  /* ---------- Display ---------- */
  paint(layer) {
    const g = this.g;
    [0, 1].forEach((p) => g.fields[p].forEach((num) => {
      const w = numberWedge(num, R.obull, R.dOut, this.col(p), GAME.fight.fieldOpacity);
      if (w) layer.appendChild(w);
    }));
  },

  phaseText() { return this.g.phase === "done" ? "K.O." : `Round ${this.g.round}`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "Winner: " + this.name(g.hp[0] > 0 ? 0 : 1);
    const next = g.rotate - ((g.round - 1) % g.rotate);
    return `${this.name(g.thrower)} to throw (${this.pending.length} / ${UI.dartsPerTurn} darts) · ` +
      `new numbers in ${next} ${next === 1 ? "round" : "rounds"}`;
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
      `→ ${l.hp[0]} : ${l.hp[1]}`)).join("");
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
