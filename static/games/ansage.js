/* Ansage – der erste Pfeil ist die Wette.
   Der erste Pfeil einer Aufnahme, der auf einem freien Feld landet, sagt dieses
   Feld an (Zahl + Ring, also z. B. "Triple 20"). Die restlichen Pfeile muessen
   genau dieses Feld noch einmal treffen: jede Bestaetigung bringt den Feldwert,
   ab der zweiten gibt es eine Bestaetigung geschenkt. Ohne Bestaetigung ist die
   Aufnahme null wert – eine hohe Ansage ist also eine echte Wette. Wer punktet,
   verbrennt sein Feld: es ist fuer beide gesperrt, das Brett wird enger.

   Reines Muster A: waehrend der Aufnahme wird nichts in this.g geschrieben.
   evalTurn(darts) ist eine reine Funktion (kein Zufall, keine Seiteneffekte) aus
   this.g.burnt + den uebergebenen Pfeilen; Anzeige, Wurf-Felder, Spielerkarten und
   paint() lesen darueber. Festgeschrieben wird erst in onTurn – dadurch wirken
   sich manuell gesetzte und per Ziehen korrigierte Pfeile von selbst richtig aus. */
import { defineGame, OTHER } from "../core/game.js";
import { ORDER, R, bedWedge, nameOf, pt, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

/* Ein Feld ist Zahl + Ring: "20:3" = Triple 20, "25:2" = Bullseye, "25:1" = Bull. */
const keyOf = (n, m) => n + ":" + m;
const partsOf = (key) => key.split(":").map(Number);
const valueOf = (key) => { const [n, m] = partsOf(key); return n * m; };

/* Kurzform fuer die Kacheln auf der Spielerkarte (wie die Wurf-Namen: T20, D5, SB). */
const shortOf = (key) => {
  const [n, m] = partsOf(key);
  if (n === 25) return m === 2 ? "DB" : "SB";
  return (m === 3 ? "T" : m === 2 ? "D" : "S") + n;
};

/* Langform fuer Meldungen und den Verlauf. */
const textOf = (key) => {
  const [n, m] = partsOf(key);
  if (n === 25) return m === 2 ? "Bullseye" : "Bull";
  return (m === 3 ? "Triple " : m === 2 ? "Double " : "Single ") + n;
};

export default defineGame({
  id: "ansage",
  title: "Ansage",
  icon: "call",
  group: "mini",
  blurb: "Dein erster Pfeil ist die Wette: die nächsten müssen genau dieses Feld bestätigen. Getroffene Felder verbrennen.",
  rules: [
    "Der erste Pfeil einer Aufnahme, der auf einem freien Feld landet, ist die Ansage – es gilt das genaue Feld: Zahl und Ring (Single, Double, Triple, Bull, Bullseye).",
    "Die restlichen Pfeile der Aufnahme müssen genau dieses Feld treffen. Jede Bestätigung bringt den Feldwert (Single 20 = 20, Triple 20 = 60, Bull = 25, Bullseye = 50).",
    "Ab zwei Bestätigungen gibt es eine Bestätigung geschenkt: Triple 20 zweimal bestätigt sind 3 x 60 = 180 Punkte.",
    "Keine Bestätigung = 0 Punkte. Die Ansage allein zählt nie – wer hoch ansagt, riskiert eine leere Aufnahme.",
    "Wer mit einem Feld punktet, verbrennt es: es ist für beide Spieler gesperrt und kann nicht mehr angesagt werden (abschaltbar).",
    "Ein Pfeil auf ein gesperrtes Feld sagt nichts an und bestätigt nichts – der nächste Pfeil auf einem freien Feld übernimmt die Ansage.",
    "Ein Wurf neben die Scheibe ist wirkungslos, kostet aber den Pfeil.",
    "Eine Runde ist eine Aufnahme je Spieler, der Anwurf wechselt jede Runde.",
    "Wer am Ende einer Runde die Zielpunkte erreicht hat, gewinnt; bei Gleichstand am Ziel geht es in die Verlängerung.",
  ],
  setup: [
    { key: "target", type: "select", label: "Zielpunkte", options: [150, 250, 400, 600], def: GAME.ansage.target },
    { key: "lock", type: "check", label: "Getroffene Felder verbrennen", def: GAME.ansage.lock },
  ],
  stats: [
    { key: "score", kind: "big", init: 0 },
    { key: "info", kind: "small", init: "–" },
    { key: "mine", kind: "nums" },
  ],
  side: { title: "Ansagen", kind: "list" },

  newState() { return { score: [0, 0], burnt: [], mine: [[], []], round: 1, log: [] }; },

  startNote() { return `Ziel: ${this.g.target} Punkte`; },

  /* ---------- Wertung ----------
     Rein: haengt nur an this.g.burnt/this.g.lock und den uebergebenen Pfeilen.
     Liefert die Ansage, die Zahl der Bestaetigungen, die Punkte und je Pfeil ein
     Ergebnis (kind + Zuwachs), aus dem box() die Wurf-Felder baut. */
  evalTurn(darts) {
    const g = this.g;
    const out = { call: null, confirms: 0, points: 0, marks: [] };
    darts.forEach((t) => {
      const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
      if (!n || !m) return out.marks.push({ kind: "miss" });        // neben die Scheibe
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

  /* Feldwert je Bestaetigung, ab der zweiten eine geschenkt.
     Bewusst so formuliert, dass es auch bei mehr Pfeilen je Aufnahme aufgeht
     (UI.dartsPerTurn ist im Einstellungsfenster verstellbar). */
  pointsFor(key, confirms) {
    if (!confirms) return 0;
    return valueOf(key) * (confirms >= 2 ? confirms + 1 : confirms);
  },

  /* Vorschau der laufenden Aufnahme – ausserhalb des Spiels eine leere Wertung. */
  live() { return this.evalTurn(this.g.phase === "play" ? this.pending : []); },

  /* Eine Bestaetigung soll man hoeren, nicht nur sehen. Nur fuer vom Board
     erkannte Pfeile – gewertet wird ausschliesslich ueber evalTurn. */
  onDart() {
    const e = this.live();
    const last = e.marks[e.marks.length - 1];
    if (last && last.kind === "ok") play(e.confirms >= 2 ? "win" : "heal");
  },

  /* ---------- Aufnahme ---------- */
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

    const stand = `${g.score[0]} : ${g.score[1]}`;
    const who = this.name(g.thrower);
    if (!e.call) return { main: `${who}: keine Ansage`, sub: `0 Punkte · ${stand}`, cue: "miss" };
    if (!e.points) {
      return { main: `${who}: 0 Punkte`,
        sub: `${textOf(e.call)} angesagt, nicht bestätigt · ${stand}`, cue: "miss" };
    }
    return {
      main: `${who}: +${e.points}`,
      sub: `${textOf(e.call)} ${e.confirms}x bestätigt` +
        (e.confirms >= 2 ? " · volle Ansage!" : "") +
        (g.lock ? ` · ${shortOf(e.call)} verbrannt` : "") + ` · ${stand}`,
      cue: e.confirms >= 2 ? "win" : "heal",
    };
  },

  /* ---------- Runde ----------
     Erst wenn beide geworfen haben, wird auf die Zielpunkte geprueft – so hat
     niemand eine Aufnahme mehr als der andere. */
  onRound(turns, msg) {
    const g = this.g;
    const done = g.score.some((s) => s >= g.target);
    const w = this.leader(g.score);
    if (done && w !== null) {
      return this.finish(this.name(w) + " gewinnt",
        `${this.versus(g.score)} · Ziel ${g.target} · Runde ${g.round}`);
    }
    g.round++;
    g.starter = OTHER(g.starter);              // der Anwurf wechselt jede Runde
    g.thrower = g.starter;
    if (done) {
      return this.next("Verlaengerung",
        `Gleichstand bei ${g.score[0]} · ${this.name(g.starter)} wirft an`, "win");
    }
    this.next((msg && msg.main) || `${this.name(g.thrower)} ist dran`,
      ((msg && msg.sub) ? msg.sub + " · " : "") + `jetzt Runde ${g.round}, ${this.name(g.starter)} wirft an`,
      (msg && msg.cue) || "turn");
  },

  /* ---------- Anzeige ---------- */
  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Entschieden"
      : `Runde ${g.round} · Ziel ${g.target}` + (g.lock ? ` · ${g.burnt.length} verbrannt` : "");
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") return `${this.winnerText(g.score)} · ${this.versus(g.score)}`;
    const e = this.live();
    const head = `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile)`;
    if (!this.pending.length) return `${head} · der erste Pfeil sagt an`;
    if (!e.call) return `${head} · noch keine Ansage`;
    const left = this.maxDarts() - this.pending.length;
    return `${head} · ${textOf(e.call)} angesagt` +
      (e.confirms ? ` · ${e.confirms}x bestätigt · +${e.points}` : "") +
      (left ? ` · ${left} ${left === 1 ? "Pfeil" : "Pfeile"} übrig` : "");
  },

  stat(p) {
    const g = this.g, bull = this.isBull();
    const e = this.live();
    const score = g.score[p] + (!bull && p === g.thrower ? e.points : 0);
    const rest = g.target - score;
    const own = g.mine[p].slice(-3);
    return {
      score,
      info: bull ? "–" : rest > 0 ? `noch ${rest}` : "am Ziel",
      mine: own.length ? own.map((k) => `<span class="num">${shortOf(k)}</span>`).join("")
        : `<span class="num empty">–</span>`,
    };
  },

  sideHtml() {
    return this.g.log.slice(0, UI.logLines).map((l) => this.li(l.p,
      `R${l.round}: ` + (l.call ? esc(textOf(l.call)) : "keine Ansage") +
      (l.confirms ? ` ${l.confirms}x` : "") + " → " +
      (l.points ? `<b style="color:${UI.good}">+${l.points}</b>` : `<b style="color:${UI.bad}">0</b>`) +
      ` · ${l.score[0]} : ${l.score[1]}`)).join("");
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    const nm = nameOf(t);
    if (m.kind === "miss") return { main: "–", sub: nm + " · daneben", cls: "dead" };
    if (m.kind === "burnt") return { main: "–", sub: nm + " · verbrannt", cls: "dead" };
    if (m.kind === "off") return { main: "–", sub: nm + " · nicht bestätigt", cls: "dead" };
    if (m.kind === "call") return { main: m.value, sub: nm + " · Ansage" };
    return { main: `<span style="color:${UI.good}">+${m.gain}</span>`, sub: nm + " · bestätigt" };
  },

  /* Verbrannte Felder werden dunkel abgedeckt, das angesagte Feld leuchtet in der
     Farbe des Werfers – so sieht man auf der Scheibe, worauf es gerade ankommt. */
  paint(layer) {
    const g = this.g;
    if (g.lock) g.burnt.forEach((key) => this.paintField(layer, key, "#05070c", 0.72));
    const e = this.live();
    if (!e.call) return;
    this.paintField(layer, e.call, this.col(g.thrower), 0.55, "#ffffff");
    this.paintTag(layer, e.call, e.points ? "+" + e.points : String(valueOf(e.call)));
  },

  /* Ein Feld (Zahl + Ring) einfaerben – mit Rand, damit auch ein schmaler
     Doppel- oder Dreifachring auffaellt (bedWedge kommt aus board.js). */
  paintField(layer, key, fill, opacity, stroke) {
    const [n, m] = partsOf(key);
    const attrs = stroke ? { opacity, stroke, "stroke-width": 0.012 } : { opacity };
    bedWedge(n, m, fill, attrs).forEach((el) => layer.appendChild(el));
  },

  /* Einsatz bzw. bisheriger Ertrag als Schild beim angesagten Feld – knapp
     neben dem Ring, damit es die farbige Markierung nicht selbst verdeckt. */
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
