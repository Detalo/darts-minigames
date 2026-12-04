/* Fightclub – zwei Spieler, je zwei eigene Felder.
   Trifft ein Spieler ein Feld des Gegners, kostet das Leben (Single 1, Double 2,
   Triple 3). Trifft er ein eigenes Feld, heilt es ihn um denselben Betrag.
   Alle X Runden werden neue Felder ausgelost. Wer auf 0 Leben faellt, verliert. */
import { defineGame, OTHER } from "../core/game.js";
import { ORDER, R, nameOf, numberWedge, segOf } from "../core/board.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

export default defineGame({
  id: "fight",
  title: "Fightclub",
  icon: "swords",
  group: "mini",
  blurb: "Je zwei eigene Felder: der Gegner nimmt dir Leben, eigene Treffer heilen.",
  rules: [
    "Jeder Spieler besitzt zwei Felder (Zahlen), die auf der Scheibe farbig markiert sind.",
    "Triffst du ein Feld des Gegners, verliert er Leben: Single 1, Double 2, Triple 3.",
    "Triffst du ein eigenes Feld, heilst du dich um denselben Betrag – höchstens bis zu den Startleben.",
    "Alle X Runden werden neue Felder ausgelost (einstellbar). Eine Runde ist eine Aufnahme je Spieler.",
    "Bull und Bullseye gehören zu keinem Feld und bleiben wirkungslos.",
    "Wer auf 0 Leben fällt, verliert.",
  ],
  setup: [
    { key: "lives", type: "select", label: "Leben", options: [3, 5, 7, 10, 15], def: GAME.fight.lives },
    { key: "rotate", type: "select", label: "Feldwechsel alle", suffix: "Runden",
      options: [1, 2, 3, 5, 99], def: GAME.fight.rotate },
  ],
  stats: [{ key: "life", kind: "big", init: "5 ♥", color: true }, { key: "fields", kind: "nums" }],
  side: { title: "Aufnahmen", kind: "list" },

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

  // Vier verschiedene Zahlen ziehen: zwei je Spieler.
  rollFields() {
    const pool = ORDER.slice();
    const pick = Array.from({ length: 4 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return [[pick[0], pick[1]], [pick[2], pick[3]]];
  },

  /* ---------- Wirkung eines Pfeils ----------
     Bull zaehlt zu keinem Feld und bleibt wirkungslos. */
  effect(t, thrower) {
    const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
    if (!n || !m || n === 25) return null;
    const g = this.g;
    if (g.fields[thrower].includes(n)) return { kind: "heal", who: thrower, amount: m };
    if (g.fields[OTHER(thrower)].includes(n)) return { kind: "hit", who: OTHER(thrower), amount: m };
    return null;
  },

  // Leben nach der laufenden Aufnahme (Vorschau, ohne sie festzuschreiben)
  preview() {
    const g = this.g, hp = g.hp.slice();
    this.pending.forEach((t) => {
      const e = this.effect(t, g.thrower);
      if (e) hp[e.who] = e.kind === "heal"
        ? Math.min(g.max, hp[e.who] + e.amount) : Math.max(0, hp[e.who] - e.amount);
    });
    return hp;
  },

  // Wirkung des Pfeils hoerbar machen
  onDart(t) {
    const e = this.effect(t, this.g.thrower);
    if (e) play(e.kind === "heal" ? "heal" : "hurt");
  },

  /* ---------- Aufnahme ---------- */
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
      this.finish(this.name(OTHER(dead)) + " gewinnt",
        `${this.name(dead)} ist bei 0 Leben · Runde ${g.round}`);
      return null;
    }
    const sub = [dmg && `${dmg} Schaden`, heal && `${heal} geheilt`].filter(Boolean).join(" · ");
    return { sub: sub || "keine Wirkung" };
  },

  /* ---------- Runde ---------- */
  onRound(turns, msg) {
    const g = this.g;
    g.round++;
    g.thrower = g.starter;
    if ((g.round - 1) % g.rotate === 0) {          // neue Felder auslosen
      g.fields = this.rollFields();
      return this.next("Neue Felder", this.fieldNote(), "win");
    }
    this.next(this.name(g.thrower) + " ist dran",
      `Runde ${g.round} · ` + ((msg && msg.sub) || "Scheibe ist frei"));
  },

  /* ---------- Anzeige ---------- */
  paint(layer) {
    const g = this.g;
    [0, 1].forEach((p) => g.fields[p].forEach((num) => {
      const w = numberWedge(num, R.obull, R.dOut, this.col(p), GAME.fight.fieldOpacity);
      if (w) layer.appendChild(w);
    }));
  },

  phaseText() { return this.g.phase === "done" ? "K.o." : `Runde ${this.g.round}`; },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return "Sieger: " + this.name(g.hp[0] > 0 ? 0 : 1);
    const next = g.rotate - ((g.round - 1) % g.rotate);
    return `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile) · ` +
      `Feldwechsel in ${next} ${next === 1 ? "Runde" : "Runden"}`;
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
      sub: `${nameOf(t)} · ${heal ? "geheilt" : this.name(e.who)}`,
    };
  },
});
