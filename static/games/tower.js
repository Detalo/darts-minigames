/* Tower Defence – the Bull is the castle, each of the 20 numbers a path of attack.
   Enemies do NOT advance in real time but exactly when a dart hits the board
   (every dart that lands = one step for all of them) – so there is time to
   look at the board before throwing. A hit on a number fights the front enemy
   in that lane: Single = 1 hit point, Double = 2, Triple = 3. Bull triggers a
   sweep. All players defend together and take turns in order (three darts,
   then clear the board) – it works solo too.

   Important: the wave simulation does NOT write into the game state (g) dart by
   dart; it is recalculated on every render from g + the current pending list
   (simulate()) and only committed to g at the end of the visit (onTurnEnd).
   That is the only way manually placed or drag-corrected darts take effect at
   all – the base (core/game.js) only allows corrections via the pending list,
   never via a per-dart hook. */
import { clone, defineGame } from "../core/game.js";
import { ORDER, R, nameOf, pt, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const LANES = Array.from({ length: 20 }, (_, i) => i + 1);
/* Difficulty = path length in steps (landed darts) to the castle. */
const DIFFICULTY = { easy: 6, medium: 5, hard: 4, hell: 3 };

/* Enemy types: hp(wave) = hit points needed, dmg = castle damage on a breakthrough.
   Colours deliberately far from the board colours (red/green/cream/black) and
   from the player colours – plus a circle with a white rim + halo in paint(). */
const KIND = {
  grunt: { hp: (n) => 1 + Math.floor(n / 5), dmg: 1, gold: 2, col: "#9b8cff", label: "G" },
  brute: { hp: (n) => 2 + Math.floor(n / 4), dmg: 1, gold: 4, col: "#ff8a3d", label: "B" },
  tank:  { hp: (n) => 4 + Math.floor(n / 3), dmg: 2, gold: 7, col: "#ff4fa3", label: "T" },
  boss:  { hp: (n) => 7 + Math.floor(n / 2), dmg: 5, gold: 25, col: "#00e5ff", label: "!" },
};

/* A wave as a list of enemy types that arrive one after another.
   The chance of stronger enemies rises with the wave number. */
function buildWave(n) {
  const list = [];
  const count = Math.min(5 + n, 22);
  const tankP = Math.min(0.42, 0.03 * n), bruteP = Math.min(0.5, 0.05 * n);
  for (let i = 0; i < count; i++) {
    const r = Math.random();
    list.push(r < tankP ? "tank" : r < tankP + bruteP ? "brute" : "grunt");
  }
  if (n % 5 === 0) for (let i = 0; i < n / 5; i++) list.push("boss");
  return list;
}

export default defineGame({
  id: "tower",
  title: "Tower Defence",
  icon: "castle",
  group: "arcade",
  players: [1, 4],
  blurb: "Defend the castle in the Bull together against waves of enemies.",
  rules: [
    "The Bull is your shared castle. Enemies appear on a random number and march towards the Bull.",
    "Every dart that hits the board moves ALL enemies one step closer – even if it lands in an empty bed.",
    "A hit on a number fights the front enemy in that lane: Single = 1 hit point, Double = 2, Triple = 3.",
    "Bull triggers a sweep: 1 hit point on every lane at once, Bullseye even 2.",
    "An enemy reaching the castle costs lives – how many depends on the enemy type.",
    "Think tactically: a Triple kills more in one go, but every dart also moves the other lanes closer.",
    "All players defend the same castle and take turns in order: three darts, then clear the board. It works solo too.",
  ],
  setup: [
    { key: "lives", type: "select", label: "Castle lives", options: [10, 15, 20, 30], def: GAME.tower.lives },
    { key: "winWave", type: "select", label: "Waves to win", options: [10, 15, 20], def: GAME.tower.winWave },
    { key: "difficulty", type: "select", label: "Difficulty",
      options: [["easy", "Easy – 6 steps"], ["medium", "Medium – 5 steps"],
        ["hard", "Hard – 4 steps"], ["hell", "Hell – 3 steps"]],
      def: GAME.tower.difficulty },
  ],
  stats: [
    { key: "kills", kind: "big", init: 0 },
    { key: "dmg", kind: "small" },
  ],
  side: { title: "Events", kind: "list" },

  newState(cfg) {
    return {
      lives: cfg.lives, winWave: cfg.winWave, difficulty: cfg.difficulty,
      wave: 0, gold: 0, enemies: [], queue: [], spawnGap: 0,
      kills: this.arr(0), dmg: this.arr(0), log: [],
    };
  },

  onStart() {
    this.g.maxDist = DIFFICULTY[this.g.difficulty] || DIFFICULTY.medium;
    this.nextWave(this.g, 1);
  },
  startNote() { return `Castle ${this.g.lives} ♥ · ${this.g.winWave} waves`; },

  /* ---------- Wave/spawn helpers: they work on a state passed in (st), so the
     same logic serves both the live preview (simulate) and the final commit
     to g (onTurnEnd, onStart). ---------- */
  nextWave(st, n) {
    st.wave = n;
    st.queue = buildWave(n);
    st.spawnGap = Math.max(1, 3 - Math.floor(n / 4));
    this.spawnOne(st);      // a wave never starts empty – the first enemy is there straight away
  },

  spawnOne(st) {
    if (!st.queue.length) return;
    const kind = st.queue.shift();
    const k = KIND[kind];
    st.enemies.push({ kind, lane: LANES[Math.floor(Math.random() * LANES.length)], dist: this.g.maxDist, hp: k.hp(st.wave), gold: k.gold });
  },

  /* Spawn early, out of turn, when the field has been cleared while the wave is
     not through yet – there should never be nothing to aim at. */
  spawnCheck(st) {
    st.spawnGap--;
    const urgent = st.enemies.length === 0 && st.queue.length > 0;
    if (!urgent && st.spawnGap > 0) return;
    if (!st.queue.length) return;
    this.spawnOne(st);
    st.spawnGap = Math.max(1, 3 - Math.floor(st.wave / 4));
  },

  /* Find the front (closest to the castle) living enemy in a lane. */
  frontIn(enemies, lane) {
    return enemies.filter((e) => e.lane === lane).sort((a, b) => a.dist - b.dist)[0] || null;
  },

  /* Every dart that lands moves all enemies one step closer. */
  advanceAll(st) {
    st.enemies = st.enemies.filter((e) => {
      e.dist -= 1;
      if (e.dist > 0) return true;
      st.lives = Math.max(0, st.lives - KIND[e.kind].dmg);
      st.log.unshift({ text: `${KIND[e.kind].label} enemy reaches the castle (−${KIND[e.kind].dmg} ♥)` });
      return false;
    });
  },

  /* Effect of a single dart on state st (mutates st, sets t._fx for the display
     below the board). st.done is set when the castle falls or is saved in this
     simulation – any further darts then have no effect. */
  applyOne(st, t, thrower) {
    if (st.done) { t._fx = undefined; return; }
    const seg = segOf(t), n = seg.number || 0, m = seg.multiplier || 0;
    if (!n) { t._fx = undefined; return; }             // complete miss: no progress

    if (n === 25) {
      let kills = 0, goldGain = 0;
      LANES.forEach((lane) => {
        const e = this.frontIn(st.enemies, lane);
        if (!e) return;
        e.hp -= m;
        st.dmg[thrower] += m;
        if (e.hp <= 0) {
          st.enemies = st.enemies.filter((x) => x !== e);
          st.gold += e.gold;
          st.kills[thrower]++;
          st.deaths.push({ lane: e.lane, dist: e.dist, kind: e.kind });
          kills++; goldGain += e.gold;
        }
      });
      t._fx = { kind: "volley", amount: m, kills };
      st.log.unshift({ p: thrower, text: `${nameOf(t)} – sweep on all lanes` + (kills ? ` (${kills} defeated, +${goldGain} gold)` : "") });
    } else {
      const e = this.frontIn(st.enemies, n);
      if (!e) {
        t._fx = { kind: "empty" };
        st.log.unshift({ p: thrower, text: `${nameOf(t)} – lane ${n} is clear` });
      } else {
        e.hp -= m;
        st.dmg[thrower] += m;
        if (e.hp <= 0) {
          st.enemies = st.enemies.filter((x) => x !== e);
          st.gold += e.gold;
          st.kills[thrower]++;
          st.deaths.push({ lane: e.lane, dist: e.dist, kind: e.kind });
          t._fx = { kind: "kill", amount: m };
          st.log.unshift({ p: thrower, text: `${KIND[e.kind].label} enemy in lane ${n} defeated (+${e.gold} gold)` });
        } else {
          t._fx = { kind: "hit", amount: m };
          st.log.unshift({ p: thrower, text: `${nameOf(t)} hits lane ${n} (${e.hp} hit points left)` });
        }
      }
    }

    this.advanceAll(st);
    this.spawnCheck(st);

    if (st.lives <= 0) { st.done = { title: "Castle fallen", sub: `In wave ${st.wave} of ${st.winWave} · ${st.gold} gold collected` }; return; }
    if (st.queue.length === 0 && st.enemies.length === 0) {
      if (st.wave >= st.winWave) { st.done = { title: "Castle saved!", sub: `All ${st.winWave} waves survived · ${st.gold} gold collected` }; return; }
      this.nextWave(st, st.wave + 1);
      st.log.unshift({ text: `Wave ${st.wave} begins` });
    }
  },

  /* Apply all darts of the current visit (in throwing order) to a copy of the
     last committed state – without changing g itself. Called again on every
     render so that a correction (dragging/placing again) shows a different
     result straight away. */
  simulate(darts) {
    const g = this.g;
    const st = clone({ lives: g.lives, wave: g.wave, winWave: g.winWave, gold: g.gold,
      enemies: g.enemies, queue: g.queue, spawnGap: g.spawnGap, kills: g.kills, dmg: g.dmg });
    st.log = [];
    st.done = null;
    st.deaths = [];             // enemies defeated in this simulation, for the death effect in paint()
    darts.forEach((t) => this.applyOne(st, t, g.thrower));
    return st;
  },

  /* Live preview for the display during a visit; outside a visit (no dart
     placed yet) this is simply the real state g. Cached by a key per visit,
     otherwise the several reads per render (paint/stat/turnText) would roll
     the random lane of a newly spawned enemy again each time and contradict
     each other. */
  live() {
    if (this.g.phase !== "play" || !this.pending.length) return this.g;
    return this.preview(this.pending);
  },
  preview(darts) {
    const key = (this._turnSeq || 0) + ":" + darts.map((t) => segOf(t).name).join(",");
    if (this._liveKey !== key) { this._liveKey = key; this._live = this.simulate(darts); }
    return this._live;
  },

  /* At the end of the visit the simulation is committed to g for good – this
     applies equally to darts detected by the board and to darts placed manually
     or corrected afterwards, because at this point all of them are in darts. */
  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const before = g.lives;
    // The same result the preview showed - simulating again would roll the
    // lanes of new enemies once more.
    const st = this.preview(darts);
    Object.assign(g, { lives: st.lives, wave: st.wave, gold: st.gold, enemies: st.enemies,
      queue: st.queue, spawnGap: st.spawnGap, kills: st.kills, dmg: st.dmg });
    g.log = st.log.concat(g.log);
    this._recentDeaths = { list: st.deaths, at: Date.now() };
    this._turnSeq = (this._turnSeq || 0) + 1;
    if (g.lives < before) play("hurt");
    if (st.done) return this.finish(st.done.title, st.done.sub);
    // Below it what the visit achieved, then the state of the castle.
    const p = g.thrower, got = st.deaths.length;
    g.thrower = this.after(p);
    this.next(this.name(g.thrower) + " to throw",
      (this.n() > 1 ? `${this.name(p)}: ` : "") + (got ? `${got} defeated` : "nobody defeated") +
      (g.lives < before ? ` · castle loses ${before - g.lives} ♥` : "") +
      ` · Wave ${g.wave} of ${g.winWave} · castle ${g.lives} ♥`, g.lives < before ? "hurt" : "turn");
  },

  /* ---------- Display ---------- */
  phaseText() { const st = this.live(); return `Wave ${st.wave} / ${st.winWave}`; },
  turnText() {
    const g = this.g;
    if (g.phase === "done") return `${g.lives <= 0 ? "Castle fallen" : "Castle saved"} · ${g.gold} gold`;
    const st = this.live();
    return `Castle ${st.lives} ♥ · gold ${st.gold}`;
  },

  stat(p) {
    const st = this.live();
    return { kills: st.kills[p], dmg: st.dmg[p] ? st.dmg[p] + " hit points" : "" };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines)
      .map((l) => (l.p !== undefined ? this.li(l.p, esc(l.text)) : `<li>${esc(l.text)}</li>`))
      .join("");
  },

  box(t) {
    const seg = segOf(t), n = seg.number || 0;
    if (!n) return { main: 0, sub: "miss", cls: "dead" };
    const fx = t._fx || {};
    if (n === 25) {
      return { main: `<span style="color:${UI.bad}">−${fx.amount ?? 0}</span>`,
        sub: nameOf(t) + ` · sweep${fx.kills ? ` (${fx.kills}×)` : ""}` };
    }
    if (fx.kind === "empty") return { main: 0, sub: nameOf(t) + " · lane " + n + " clear", cls: "dead" };
    const label = fx.kind === "kill" ? " · defeated" : " · lane " + n;
    return { main: `<span style="color:${UI.bad}">−${fx.amount ?? 0}</span>`, sub: nameOf(t) + label };
  },

  /* One ring per step, so you can see how far a hit moves everyone forward. */
  drawRings(layer) {
    const max = this.g.maxDist;
    for (let i = 1; i < max; i++) {
      const r = R.obull + (R.dOut - R.obull) * (i / max);
      layer.appendChild(svg("circle", {
        r, fill: "none", stroke: "rgba(255,255,255,.16)", "stroke-width": 0.004, "stroke-dasharray": "0.012 0.016",
      }));
    }
  },

  /* Draw the enemies on the real board: radius = distance to the castle (Bull).
     Halo + white rim so the markers stay easy to see at the edge too (light
     beds, double/triple ring). Shows the live preview so you see straight away
     during your own visit what a dart does. */
  paint(layer) {
    this.drawRings(layer);
    const st = this.live();
    const recent = this._recentDeaths && (Date.now() - this._recentDeaths.at < 700) ? this._recentDeaths.list : [];
    (st.deaths || []).concat(recent).forEach((d) => this.drawDeath(layer, d));
    st.enemies.forEach((e) => {
      const i = ORDER.indexOf(e.lane);
      if (i < 0) return;
      const k = KIND[e.kind];
      const big = e.kind === "boss";
      const r = R.obull + (R.dOut - R.obull) * (e.dist / this.g.maxDist);
      const [x, y] = pt(r, i * 18);
      const g = svg("g", { transform: `translate(${x} ${y})` });
      g.appendChild(svg("circle", { r: big ? 0.095 : 0.075, fill: k.col, opacity: 0.3 }));
      g.appendChild(svg("circle", { r: big ? 0.058 : 0.046, fill: k.col, stroke: "#ffffff", "stroke-width": 0.015 }));
      const txt = svg("text", { "font-size": 0.052, fill: "#12141a", "font-weight": "700",
        "text-anchor": "middle", "dominant-baseline": "central" });
      txt.textContent = e.hp;
      g.appendChild(txt);
      layer.appendChild(g);
    });
  },

  /* Short ring that expands and fades where an enemy was defeated – even if
     that happened (e.g. through a Bull sweep) in a completely different lane
     from the one you aimed at. Runs out on its own as a SMIL animation, no JS
     timer needed. */
  drawDeath(layer, d) {
    const i = ORDER.indexOf(d.lane);
    if (i < 0) return;
    const k = KIND[d.kind];
    const r = R.obull + (R.dOut - R.obull) * (d.dist / this.g.maxDist);
    const [x, y] = pt(r, i * 18);
    const g = svg("g", { transform: `translate(${x} ${y})` });
    const c = svg("circle", { r: 0.05, fill: "none", stroke: k.col, "stroke-width": 0.02 });
    c.appendChild(svg("animate", { attributeName: "r", from: 0.045, to: 0.17, dur: "0.6s", fill: "freeze" }));
    c.appendChild(svg("animate", { attributeName: "opacity", from: 0.9, to: 0, dur: "0.6s", fill: "freeze" }));
    g.appendChild(c);
    layer.appendChild(g);
  },
});
