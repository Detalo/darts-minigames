/* Turmverteidigung – das Bull ist die Burg, jede der 20 Zahlen ein Anmarschweg.
   Gegner ruecken NICHT in Echtzeit vor, sondern genau dann, wenn ein Pfeil das
   Brett trifft (jeder gelandete Pfeil = ein Schritt fuer alle) – so bleibt Zeit,
   das Brett anzuschauen, bevor man wirft. Ein Treffer auf eine Zahl bekaempft
   den vordersten Gegner dieser Spur: Single = 1 Trefferpunkt, Double = 2,
   Triple = 3. Bull loest einen Rundumschlag aus. Beide Spieler verteidigen
   gemeinsam und wechseln sich wie ueblich ab (drei Pfeile, dann Board abraeumen).

   Wichtig: die Wellen-Simulation laeuft NICHT einzeln je erkanntem Pfeil in den
   Spielstand (g), sondern wird bei jeder Anzeige aus g + der aktuellen pending-
   Liste frisch berechnet (simulate()) und erst am Ende der Aufnahme in g
   uebernommen (onTurnEnd). Nur so wirken sich manuell gesetzte oder per Ziehen
   korrigierte Pfeile ueberhaupt aus – die Basis (core/game.js) laesst Korrekturen
   nur ueber die pending-Liste zu, nie ueber einen Pfeil-fuer-Pfeil-Hook. */
import { defineGame, OTHER } from "../core/game.js";
import { ORDER, R, nameOf, pt, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

const LANES = Array.from({ length: 20 }, (_, i) => i + 1);
/* Schwierigkeit = Weglaenge in Schritten (gelandete Pfeile) bis zur Burg. */
const DIFFICULTY = { easy: 6, medium: 5, hard: 4, hell: 3 };

/* Gegnerarten: hp(welle) = noetige Trefferpunkte, dmg = Burgschaden bei Durchbruch.
   Farben bewusst weit weg von den Scheibenfarben (rot/gruen/creme/schwarz) und
   von den Spielerfarben – dazu Kreis mit weissem Rand + Halo in paint(). */
const KIND = {
  grunt: { hp: (n) => 1 + Math.floor(n / 5), dmg: 1, gold: 2, col: "#9b8cff", label: "G" },
  brute: { hp: (n) => 2 + Math.floor(n / 4), dmg: 1, gold: 4, col: "#ff8a3d", label: "B" },
  tank:  { hp: (n) => 4 + Math.floor(n / 3), dmg: 2, gold: 7, col: "#ff4fa3", label: "T" },
  boss:  { hp: (n) => 7 + Math.floor(n / 2), dmg: 5, gold: 25, col: "#00e5ff", label: "!" },
};

/* Eine Welle als Liste von Gegnerarten, die nach und nach einlaufen.
   Die Chance auf staerkere Gegner steigt mit der Wellenzahl. */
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

const clone = (o) => (typeof structuredClone === "function" ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

export default defineGame({
  id: "tower",
  title: "Turmverteidigung",
  icon: "castle",
  group: "mini",
  blurb: "Das Bull ist eure Burg: Gegner marschieren über die Zahlen heran – jeder Wurf lässt sie einen Schritt näher rücken.",
  rules: [
    "Das Bull ist eure gemeinsame Burg. Gegner erscheinen zufällig auf einer Zahl und marschieren auf das Bull zu.",
    "Jeder Pfeil, der das Brett trifft, lässt ALLE Gegner einen Schritt näher rücken – auch wenn man daneben in ein leeres Feld trifft.",
    "Ein Treffer auf eine Zahl bekämpft den vordersten Gegner dieser Spur: Single = 1 Trefferpunkt, Double = 2, Triple = 3.",
    "Bull löst einen Rundumschlag aus: 1 Trefferpunkt auf jeder Spur gleichzeitig, Bullseye sogar 2.",
    "Erreicht ein Gegner die Burg, kostet das Leben – wie viele, hängt von der Gegnerart ab.",
    "Überlegt taktisch: ein Triple tötet mehr auf einen Schlag, aber jeder Wurf lässt auch die anderen Spuren näher rücken.",
    "Beide Spieler verteidigen dieselbe Burg und wechseln sich wie gewohnt ab: drei Pfeile, dann Board abräumen.",
  ],
  setup: [
    { key: "lives", type: "select", label: "Burgleben", options: [10, 15, 20, 30], def: GAME.tower.lives },
    { key: "winWave", type: "select", label: "Wellen bis zum Sieg", options: [10, 15, 20], def: GAME.tower.winWave },
    { key: "difficulty", type: "select", label: "Schwierigkeit",
      options: [["easy", "Leicht – 6 Schritte"], ["medium", "Mittel – 5 Schritte"],
        ["hard", "Schwer – 4 Schritte"], ["hell", "Hölle – 3 Schritte"]],
      def: GAME.tower.difficulty },
  ],
  stats: [
    { key: "kills", kind: "big", init: 0 },
    { key: "dmg", kind: "small", init: "0 Trefferpunkte" },
  ],
  side: { title: "Ereignisse", kind: "list" },

  newState(cfg) {
    return {
      lives: cfg.lives, winWave: cfg.winWave, difficulty: cfg.difficulty,
      wave: 0, gold: 0, enemies: [], queue: [], spawnGap: 0,
      kills: [0, 0], dmg: [0, 0], log: [],
    };
  },

  onStart() {
    this.g.maxDist = DIFFICULTY[this.g.difficulty] || DIFFICULTY.medium;
    this.nextWave(this.g, 1);
  },
  startNote() { return `Burg: ${this.g.lives} ❤ · Welle 1 von ${this.g.winWave}`; },

  /* ---------- Wellen-/Spawn-Hilfen: arbeiten auf einem uebergebenen Zustand (st),
     damit dieselbe Logik sowohl fuer die Live-Vorschau (simulate) als auch fuer
     die endgueltige Uebernahme in g (onTurnEnd, onStart) gilt. ---------- */
  nextWave(st, n) {
    st.wave = n;
    st.queue = buildWave(n);
    st.spawnGap = Math.max(1, 3 - Math.floor(n / 4));
    this.spawnOne(st);      // eine Welle beginnt nie leer – der erste Gegner steht sofort da
  },

  spawnOne(st) {
    if (!st.queue.length) return;
    const kind = st.queue.shift();
    const k = KIND[kind];
    st.enemies.push({ kind, lane: LANES[Math.floor(Math.random() * LANES.length)], dist: this.g.maxDist, hp: k.hp(st.wave), gold: k.gold });
  },

  /* Ausser der Reihe sofort nachlegen, wenn das Feld leergeraeumt wurde, solange
     die Welle noch nicht durch ist – es soll nie ohne Ziel dastehen. */
  spawnCheck(st) {
    st.spawnGap--;
    const urgent = st.enemies.length === 0 && st.queue.length > 0;
    if (!urgent && st.spawnGap > 0) return;
    if (!st.queue.length) return;
    this.spawnOne(st);
    st.spawnGap = Math.max(1, 3 - Math.floor(st.wave / 4));
  },

  /* Vordersten (am naechsten an der Burg) lebenden Gegner einer Spur finden. */
  frontIn(enemies, lane) {
    return enemies.filter((e) => e.lane === lane).sort((a, b) => a.dist - b.dist)[0] || null;
  },

  /* Jeder gelandete Pfeil laesst alle Gegner einen Schritt naeher ruecken. */
  advanceAll(st) {
    st.enemies = st.enemies.filter((e) => {
      e.dist -= 1;
      if (e.dist > 0) return true;
      st.lives = Math.max(0, st.lives - KIND[e.kind].dmg);
      st.log.unshift({ text: `${KIND[e.kind].label}-Gegner erreicht die Burg (−${KIND[e.kind].dmg} ❤)` });
      return false;
    });
  },

  /* Wirkung eines einzelnen Pfeils auf den Zustand st (mutiert st, setzt t._fx
     fuer die Anzeige unter dem Board). st.done wird gesetzt, wenn die Burg in
     dieser Simulation faellt oder gerettet ist – weitere Pfeile bleiben dann wirkungslos. */
  applyOne(st, t, thrower) {
    if (st.done) { t._fx = undefined; return; }
    const seg = segOf(t), n = seg.number || 0, m = seg.multiplier || 0;
    if (!n) { t._fx = undefined; return; }             // komplett daneben: kein Fortschritt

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
      st.log.unshift({ p: thrower, text: `${nameOf(t)} – Rundumschlag auf allen Spuren` + (kills ? ` (${kills} besiegt, +${goldGain} Gold)` : "") });
    } else {
      const e = this.frontIn(st.enemies, n);
      if (!e) {
        t._fx = { kind: "empty" };
        st.log.unshift({ p: thrower, text: `${nameOf(t)} – Spur ${n} ist frei` });
      } else {
        e.hp -= m;
        st.dmg[thrower] += m;
        if (e.hp <= 0) {
          st.enemies = st.enemies.filter((x) => x !== e);
          st.gold += e.gold;
          st.kills[thrower]++;
          st.deaths.push({ lane: e.lane, dist: e.dist, kind: e.kind });
          t._fx = { kind: "kill", amount: m };
          st.log.unshift({ p: thrower, text: `${KIND[e.kind].label}-Gegner in Spur ${n} besiegt (+${e.gold} Gold)` });
        } else {
          t._fx = { kind: "hit", amount: m };
          st.log.unshift({ p: thrower, text: `${nameOf(t)} trifft Spur ${n} (${e.hp} Trefferpunkte übrig)` });
        }
      }
    }

    this.advanceAll(st);
    this.spawnCheck(st);

    if (st.lives <= 0) { st.done = { title: "Burg gefallen", sub: `Welle ${st.wave} · ${st.gold} Gold gesammelt.` }; return; }
    if (st.queue.length === 0 && st.enemies.length === 0) {
      if (st.wave >= st.winWave) { st.done = { title: "Burg gerettet!", sub: `Alle ${st.winWave} Wellen überstanden · ${st.gold} Gold gesammelt.` }; return; }
      this.nextWave(st, st.wave + 1);
      st.log.unshift({ text: `Welle ${st.wave} beginnt` });
    }
  },

  /* Alle Pfeile der laufenden Aufnahme (in Wurf-Reihenfolge) auf eine Kopie des
     zuletzt festgeschriebenen Zustands anwenden – ohne g selbst zu veraendern.
     Wird bei jeder Anzeige neu aufgerufen, damit eine Korrektur (Ziehen/erneut
     setzen) sofort ein anderes Ergebnis zeigt. */
  simulate(darts) {
    const g = this.g;
    const st = clone({ lives: g.lives, wave: g.wave, winWave: g.winWave, gold: g.gold,
      enemies: g.enemies, queue: g.queue, spawnGap: g.spawnGap, kills: g.kills, dmg: g.dmg });
    st.log = [];
    st.done = null;
    st.deaths = [];             // besiegte Gegner dieser Simulation, fuer den Sterbe-Effekt in paint()
    darts.forEach((t) => this.applyOne(st, t, g.thrower));
    return st;
  },

  /* Live-Vorschau fuer die Anzeige waehrend einer laufenden Aufnahme; ausserhalb
     einer Aufnahme (noch kein Pfeil gesetzt) ist das einfach der echte Stand g.
     Ueber einen Schluessel je Aufnahme gecacht, sonst wuerden mehrere Lesezugriffe
     pro Anzeige (paint/stat/turnText) die zufaellige Spur eines Nachschub-Gegners
     jedes Mal neu auswuerfeln und sich gegenseitig widersprechen. */
  live() {
    if (this.g.phase !== "play" || !this.pending.length) return this.g;
    const key = (this._turnSeq || 0) + ":" + this.pending.map((t) => segOf(t).name).join(",");
    if (this._liveKey !== key) { this._liveKey = key; this._live = this.simulate(this.pending); }
    return this._live;
  },

  /* Am Ende der Aufnahme wird die Simulation endgueltig in g uebernommen – das
     gilt gleichermassen fuer vom Board erkannte wie fuer manuell gesetzte oder
     nachtraeglich korrigierte Pfeile, denn beide stecken zu diesem Zeitpunkt in darts. */
  onTurnEnd(darts) {
    const g = this.g;
    if (g.phase === "done") return;
    const before = g.lives;
    const st = this.simulate(darts);
    Object.assign(g, { lives: st.lives, wave: st.wave, gold: st.gold, enemies: st.enemies,
      queue: st.queue, spawnGap: st.spawnGap, kills: st.kills, dmg: st.dmg });
    g.log = st.log.concat(g.log);
    this._recentDeaths = { list: st.deaths, at: Date.now() };
    this._turnSeq = (this._turnSeq || 0) + 1;
    if (g.lives < before) play("hurt");
    if (st.done) return this.finish(st.done.title, st.done.sub);
    g.thrower = OTHER(g.thrower);
    this.next(this.name(g.thrower) + " ist dran", `Welle ${g.wave} · Burg ${g.lives} ❤ · Gold ${g.gold}`);
  },

  /* ---------- Anzeige ---------- */
  phaseText() { const st = this.live(); return `Welle ${st.wave} / ${st.winWave}`; },
  turnText() {
    const g = this.g;
    if (g.phase === "done") return `${g.lives <= 0 ? "Burg gefallen" : "Burg gerettet"} · ${g.gold} Gold`;
    const st = this.live();
    return `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile) · Burg ${st.lives} ❤ · Gold ${st.gold}`;
  },

  stat(p) {
    const st = this.live();
    return { kills: st.kills[p], dmg: st.dmg[p] + " Trefferpunkte" };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines)
      .map((l) => (l.p !== undefined ? this.li(l.p, esc(l.text)) : `<li>${esc(l.text)}</li>`))
      .join("");
  },

  box(t) {
    const seg = segOf(t), n = seg.number || 0;
    if (!n) return { main: 0, sub: "daneben", cls: "dead" };
    const fx = t._fx || {};
    if (n === 25) {
      return { main: `<span style="color:${UI.bad}">−${fx.amount ?? 0}</span>`,
        sub: nameOf(t) + ` · Rundumschlag${fx.kills ? ` (${fx.kills}×)` : ""}` };
    }
    if (fx.kind === "empty") return { main: 0, sub: nameOf(t) + " · Spur " + n + " frei", cls: "dead" };
    const label = fx.kind === "kill" ? " · besiegt" : " · Spur " + n;
    return { main: `<span style="color:${UI.bad}">−${fx.amount ?? 0}</span>`, sub: nameOf(t) + label };
  },

  /* Ring je Schritt, damit man sieht, wie weit ein Treffer alle vorruecken laesst. */
  drawRings(layer) {
    const max = this.g.maxDist;
    for (let i = 1; i < max; i++) {
      const r = R.obull + (R.dOut - R.obull) * (i / max);
      layer.appendChild(svg("circle", {
        r, fill: "none", stroke: "rgba(255,255,255,.16)", "stroke-width": 0.004, "stroke-dasharray": "0.012 0.016",
      }));
    }
  },

  /* Gegner auf dem echten Brett zeichnen: Radius = Abstand zur Burg (Bull).
     Halo + weisser Rand, damit die Marker auch am Rand (helle Felder,
     Doppel-/Triple-Ring) gut zu erkennen bleiben. Zeigt die Live-Vorschau,
     damit man waehrend der eigenen Aufnahme sofort sieht, was ein Pfeil bewirkt. */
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

  /* Kurzer, sich ausdehnender und verblassender Ring an der Stelle, an der ein
     Gegner besiegt wurde – auch wenn das (z. B. durch einen Bull-Rundumschlag)
     in einer ganz anderen Spur passiert ist, als man selbst gezielt hat.
     Laeuft per SMIL-Animation von selbst aus, braucht keinen JS-Timer. */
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
