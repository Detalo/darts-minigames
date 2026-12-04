/* Finish-Duell – Checkout-Training zu zweit.

   Beide Spieler bekommen in jeder Runde DIESELBE Restzahl und haben je eine
   Aufnahme, um sie auszumachen (genau auf null, letzter Pfeil ein Doppel,
   Bullseye zaehlt als Doppel). Punkte gibt es gemessen an der Vorgabe der
   Zahl – also daran, wie wenige Pfeile sie ueberhaupt braucht. Wer daneben
   liegt, sieht am Ende der Runde den Weg, den die Finish-Tabelle
   vorgeschlagen haette.

   Warum als Training: das Finish entscheidet echte Spiele, wird aber im
   normalen 501 kaum geuebt (man kommt pro Leg ein- bis zweimal hin). Hier ist
   jede Aufnahme ein Finishversuch – mit Vorlegepfeil auf die Trebles und
   Doppel unter Druck. Weil beide dieselbe Zahl bekommen, ist der Vergleich
   fair, und die Trainingskarte neben der Scheibe zeigt hinterher genau,
   welche Zahlen sitzen und welche nicht.

   Muster A: waehrend der Aufnahme wird nichts in this.g geschrieben, alles
   laeuft ueber die reine Funktion attempt(darts, rest). Die neue Zielzahl
   wird nur zwischen den Runden ausgelost (onStart/onRound), nie waehrend
   einer Aufnahme – so bleibt die Vorschau frei von Zufall. */
import { defineGame, OTHER } from "../core/game.js";
import { ORDER, R, bedWedge, nameOf, pt, scoreOf, segOf } from "../core/board.js";
import { esc, svg } from "../core/dom.js";
import { play } from "../core/sound.js";
import { GAME, UI } from "../config.js";

/* ---------- Finish-Bereiche ----------
   Welche Restzahlen ausgelost werden. 2–40 ist reines Doppeltraining,
   41–98 die Alltagsstrecke (Vorlegen + Doppel), ab 99 wird es dreipfeilig. */
const RANGES = {
  doppel:   { label: "Doppel (2–40)", min: 2, max: 40 },
  standard: { label: "Standard (41–98)", min: 41, max: 98 },
  gross:    { label: "Gross (99–170)", min: 99, max: 170 },
  gemischt: { label: "Gemischt (2–170)", min: 2, max: 170 },
};
/* Mit drei Pfeilen nicht zu schaffen – kommt als Zielzahl nicht vor. */
const BOGEY = [159, 162, 163, 165, 166, 168, 169];

/* ---------- Finish-Wege ----------
   Der vorgeschlagene Weg entsteht wie in der gedruckten Finish-Tabelle:
   zuerst ein moeglichst beliebtes Doppel stehen lassen, dann mit moeglichst
   hohem Pfeil dorthin vorlegen. Reine Funktionen ohne Zustand. */
const DOUBLE_PREF = [16, 20, 8, 12, 10, 4, 18, 2, 14, 6, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
const SETUP = [];                             // Vorlegepfeile, von hoch nach niedrig
for (let n = 20; n >= 1; n--) SETUP.push({ name: "T" + n, value: 3 * n });
SETUP.push({ name: "SB", value: 25 });
for (let n = 20; n >= 1; n--) SETUP.push({ name: "S" + n, value: n });
const ALL = SETUP.slice();                    // dazu die Doppel – nur fuer die Notsuche
for (let n = 20; n >= 1; n--) ALL.push({ name: "D" + n, value: 2 * n });
ALL.push({ name: "DB", value: 50 });

/* Der naheliegende Vorlegepfeil fuer genau diesen Wert – oder nichts.
   Bewusst ohne Doppel: auf ein Doppel legt niemand freiwillig vor. */
function dartFor(v) {
  if (v <= 0) return null;
  if (v === 50) return "DB";
  if (v === 25) return "SB";
  if (v <= 20) return "S" + v;
  if (v % 3 === 0 && v / 3 <= 20) return "T" + v / 3;
  return null;
}

/* Der schoene Weg: bevorzugtes Doppel stehen lassen, hoch vorlegen. */
function nice(n, darts) {
  if (n < 2 || darts < 1) return null;
  if (n === 50) return ["DB"];
  if (n <= 40 && n % 2 === 0) return ["D" + n / 2];
  if (darts < 2) return null;
  for (const d of DOUBLE_PREF) {              // zwei Pfeile: Doppel d stehen lassen
    const s = dartFor(n - 2 * d);
    if (s) return [s, "D" + d];
  }
  const bull = dartFor(n - 50);               // Bullseye als Abschluss
  if (bull) return [bull, "DB"];
  if (darts < 3) return null;
  for (const f of SETUP) {                    // drei Pfeile: hoch vorlegen
    const rest = nice(n - f.value, darts - 1);
    if (rest) return [f.name, ...rest];
  }
  return null;
}

/* Vollstaendige Suche als Netz darunter: findet jeden Weg, den es gibt –
   auch die krummen, die "nice" aus Geschmacksgruenden auslaesst. Damit ist
   route() zugleich die verlaessliche Antwort auf "geht das ueberhaupt noch?". */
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

/* Die Vorgabe je Zahl wird bei jeder Anzeige gebraucht – einmal rechnen reicht. */
const PAR = {};

/* "T20" -> [20, 3], "DB" -> [25, 2] – fuer die Markierung auf der Scheibe. */
function partsOfName(name) {
  if (name === "DB") return [25, 2];
  if (name === "SB") return [25, 1];
  return [parseInt(name.slice(1), 10), name[0] === "T" ? 3 : name[0] === "D" ? 2 : 1];
}

export default defineGame({
  id: "finish",
  title: "Finish-Duell",
  icon: "checkered",
  group: "klassisch",
  blurb: "Checkout-Training: beide bekommen dieselbe Restzahl und eine Aufnahme, um sie auszumachen – je näher an der Vorgabe, desto mehr Punkte.",
  rules: [
    "Jede Runde wird eine Restzahl ausgelost – beide Spieler bekommen dieselbe.",
    "Jeder hat eine Aufnahme (drei Pfeile), um sie auszumachen: genau auf null, der letzte Pfeil muss ein Doppel sein (Bullseye zählt als Doppel).",
    "Überworfen (unter null, genau 1 oder null ohne Doppel): der Versuch ist vorbei, die restlichen Pfeile verfallen.",
    "Jede Zahl hat eine Vorgabe: so wenige Pfeile, wie sie mindestens braucht (40 = ein Pfeil, 76 = zwei, 141 = drei).",
    "Punkte: ausgemacht in der Vorgabe 3, ein Pfeil mehr 2, zwei mehr 1 – nicht ausgemacht 0.",
    "Wer fertig ist, nimmt die Pfeile ab; nicht geworfene Pfeile kosten nichts.",
    "Der Anwurf wechselt jede Runde, damit niemand immer als Zweiter sieht, wie es geht.",
    "Am Ende jeder Runde zeigt die Meldung den Weg aus der Finish-Tabelle – der ist Teil des Trainings.",
    "Der vorgeschlagene Weg steht auf Wunsch schon während der Aufnahme auf der Scheibe (abschaltbar, dann ist es eine Prüfung).",
    "Nach der letzten Runde gewinnt, wer mehr Punkte hat. Die Trainingskarte zeigt jede Zahl mit Ergebnis.",
  ],
  setup: [
    { key: "rounds", type: "select", label: "Runden", options: [5, 10, 15, 20], def: GAME.finish.rounds },
    { key: "range", type: "select", label: "Finish-Bereich",
      options: Object.entries(RANGES).map(([k, r]) => [k, r.label]), def: GAME.finish.range },
    { key: "hint", type: "check", label: "Weg auf der Scheibe vorschlagen", def: GAME.finish.hint },
  ],
  stats: [
    { key: "rest", kind: "big", init: "–", color: true },
    { key: "pts", kind: "small", init: "0 Punkte" },
    { key: "rate", kind: "small", init: "–" },
  ],
  side: { title: "Trainingskarte", kind: "table" },

  newState() {
    return { target: null, round: 1, pts: [0, 0], hits: [0, 0], tries: [0, 0],
             used: [0, 0], rest: [null, null], card: [], said: "" };
  },

  onStart() { this.newRound(); },
  startNote() { return `${this.g.rounds} Finishes · ${RANGES[this.g.range].label}`; },

  /* ---------- Runde vorbereiten ----------
     Die Zufallszahl faellt genau hier – zwischen den Aufnahmen, nie waehrend
     einer (sonst wuerde jede Anzeige neu wuerfeln, siehe Muster B). */
  newRound() {
    const g = this.g;
    g.target = this.pickTarget(g.target);
    g.rest = [g.target, g.target];
    g.card.push({ target: g.target, res: [null, null] });
    g.thrower = g.starter;
    g.firstDone = false;
    g.turns = [[], []];
    g.said = "";
    this.clearTurn();
  },

  pickTarget(avoid) {
    const r = RANGES[this.g.range] || RANGES.standard;
    let n = avoid;
    while (n === avoid || BOGEY.includes(n)) n = r.min + Math.floor(Math.random() * (r.max - r.min + 1));
    return n;
  },

  /* ---------- Wertung ----------
     Reine Funktion: eine Aufnahme auf den Rest anwenden. Liefert Reststand,
     gebrauchte Pfeile, Punkte und je Pfeil ein Ergebnis fuer die Wurf-Felder. */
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
      } else if (r < 2) {                      // unter null, genau 1 oder null ohne Doppel
        bust = true;
        marks.push({ kind: "bust", rest });
      } else {
        rest = r;
        marks.push({ kind: "ok", rest });
      }
    }
    // Ueberworfen heisst wie im echten Spiel: zurueck auf den Stand vor der
    // Aufnahme – die Zwischenstaende der einzelnen Pfeile bleiben in marks.
    return { rest: bust ? start : rest, used, out, bust, marks,
             points: out ? Math.max(1, 3 - (used - this.par(start))) : 0 };
  },

  /* Vorgabe einer Zahl: so wenige Pfeile braucht sie mindestens. Die Punkte
     haengen daran, nicht an der reinen Pfeilzahl – sonst waere im Bereich
     99–170 (immer drei Pfeile) nie mehr als ein Punkt zu holen. */
  par(n) {
    if (PAR[n] === undefined) PAR[n] = route(n, 1) ? 1 : route(n, 2) ? 2 : 3;
    return PAR[n];
  },
  parText(n) { const k = this.par(n); return `${k} ${k === 1 ? "Pfeil" : "Pfeile"}`; },

  /* Stand der laufenden Aufnahme – ausserhalb davon der Rundenstart. */
  live() {
    const g = this.g;
    const start = g.target || 0;
    if (g.phase !== "play") return this.attempt([], start);
    return this.attempt(this.pending, start);
  },

  /* Wieviele Pfeile stehen noch in der Aufnahme? */
  left() { return Math.max(0, UI.dartsPerTurn - this.pending.length); },

  /* Der Weg von hier aus: passt er noch in die restlichen Pfeile, sonst der
     Weg mit voller Aufnahme – dann heisst der erste Pfeil eben "vorlegen". */
  way(rest, left) {
    return route(rest, Math.max(1, left)) || route(rest, UI.dartsPerTurn) || ["T20"];
  },
  canFinish(rest, left) { return !!route(rest, Math.max(1, left)); },

  /* Ausgemacht oder ueberworfen sofort melden – wie im x01. */
  onDart() {
    const g = this.g;
    const e = this.live();
    const key = e.out ? "out" : e.bust ? "bust" : "";
    if (!key || key === g.said) return;
    g.said = key;
    if (e.out) {
      this.flash("Ausgemacht!", `${this.name(g.thrower)} mit ${e.used} ${e.used === 1 ? "Pfeil" : "Pfeilen"} – ${e.points} Punkte`);
      play("win");
    } else {
      this.flash("Ueberworfen", `${this.name(g.thrower)} bleibt bei ${e.rest}`);
      play("miss");
    }
  },

  /* ---------- Aufnahme ---------- */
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
      sub: `Finish ${g.target} · ${this.name(OTHER(p))} ist dran`,
      cue: e.out ? "win" : "miss",
    };
  },

  resultText(res) {
    if (!res) return "–";
    if (res.out) return `ausgemacht mit ${res.used} ${res.used === 1 ? "Pfeil" : "Pfeilen"} (+${res.pts})`;
    if (res.bust) return `überworfen, bleibt bei ${res.rest}`;
    return `${res.rest} übrig`;
  },

  /* ---------- Runde ---------- */
  onRound() {
    const g = this.g;
    const row = g.card[g.round - 1];
    const way = route(row.target, UI.dartsPerTurn);
    const both = [0, 1].map((p) => `${this.name(p)}: ${this.resultText(row.res[p])}`).join(" · ");
    const got = row.res.some((r) => r && r.out);

    if (g.round >= g.rounds) {
      const w = this.leader(g.pts);
      return this.finish(w === null ? "Unentschieden" : this.name(w) + " gewinnt das Training",
        `Punkte ${g.pts[0]} : ${g.pts[1]} · ${this.rateText(0)} · ${this.rateText(1)}`);
    }
    g.round++;
    g.starter = OTHER(g.starter);
    this.newRound();
    this.next(way ? "Weg: " + way.join(" ") : "Runde " + (g.round - 1),
      `${row.target} – ${both} · Punkte ${g.pts[0]} : ${g.pts[1]} · jetzt ${g.target}`,
      got ? "win" : "turn");
  },

  /* Trefferquote – das eigentliche Trainingsergebnis. */
  rate(p) {
    const g = this.g;
    return `${g.hits[p]} von ${g.tries[p]} aus` +
      (g.hits[p] ? ` · Ø ${(g.used[p] / g.hits[p]).toFixed(1)} Pfeile` : "");
  },
  rateText(p) { return `${this.name(p)}: ${this.rate(p)}`; },

  /* ---------- Anzeige ---------- */
  phaseText() {
    const g = this.g;
    return g.phase === "done" ? "Training beendet"
      : `Runde ${g.round} / ${g.rounds} · Finish ${g.target} (${this.parText(g.target)})`;
  },

  turnText() {
    const g = this.g;
    if (g.phase === "done") {
      return `${this.winnerText(g.pts)} · ${this.versus(g.pts)} Punkte`;
    }
    const e = this.live();
    const head = `${this.name(g.thrower)} ist dran (${this.pending.length} / ${UI.dartsPerTurn} Pfeile)`;
    if (e.out) return `${head} · ausgemacht mit ${e.used} · ${e.points} Punkte`;
    if (e.bust) return `${head} · überworfen · zurück auf ${e.rest}`;
    const left = this.left();
    const tail = !g.hint ? ""
      : this.canFinish(e.rest, left) ? ` · Weg: ${this.way(e.rest, left).join(" ")}`
      : ` · kein Finish mehr – ${this.way(e.rest, left)[0]} vorlegen`;
    return `${head} · Rest ${e.rest}${tail}`;
  },

  stat(p) {
    const g = this.g;
    if (this.isBull() || !g.target) return { rest: "–", pts: `${g.pts[p]} Punkte`, rate: "–" };
    // Am Ende zaehlen die Punkte, nicht der Rest der letzten Runde.
    if (g.phase === "done") return { rest: g.pts[p], restColor: "", pts: "Punkte", rate: this.rate(p) };
    const e = this.live();
    const mine = g.phase === "play" && p === g.thrower;
    const rest = mine ? (e.out ? 0 : e.rest) : g.rest[p];
    const res = g.card[g.round - 1] && g.card[g.round - 1].res[p];
    return {
      rest: rest === 0 ? "aus" : rest,
      restColor: rest === 0 ? UI.good : (res && res.bust) ? UI.bad : "",
      pts: `${g.pts[p]} Punkte`,
      rate: this.rate(p),
    };
  },

  /* Trainingskarte: jede Zahl mit dem Ergebnis beider Spieler. Genau dafuer
     spielt man das – hinterher sieht man, welche Finishes sitzen. */
  shortName(p) { return this.name(p).trim().slice(0, 10); },

  cell(res) {
    if (!res) return `<td>·</td>`;
    if (res.out) return `<td class="ace">✓ ${res.used}</td>`;
    if (res.bust) return `<td class="bad">bust</td>`;
    return `<td>${res.rest}</td>`;
  },

  sideHtml() {
    const g = this.g;
    const head = `<tr><th>Finish</th>` +
      [0, 1].map((p) => `<th style="color:${this.col(p)}">${esc(this.shortName(p))}</th>`).join("") +
      `</tr>`;
    const rows = g.card.map((row, i) =>
      `<tr><td>${i + 1}. ${row.target}</td>${this.cell(row.res[0])}${this.cell(row.res[1])}</tr>`).join("");
    const sum = `<tr><td class="sum">Punkte</td>` +
      [0, 1].map((p) => `<td class="sum">${g.pts[p]}</td>`).join("") + `</tr>`;
    return head + rows + sum;
  },

  box(t, i) {
    const m = this.live().marks[i] || {};
    const nm = nameOf(t);
    if (m.kind === "out") return { main: `<span style="color:${UI.good}">0</span>`, sub: nm + " · aus!" };
    if (m.kind === "bust") return { main: `<span style="color:${UI.bad}">Bust</span>`, sub: nm, cls: "dead" };
    if (m.kind === "dead") return { main: "–", sub: nm + " · verfällt", cls: "dead" };
    return { main: m.rest, sub: nm };
  },

  /* Der naechste Pfeil des Weges leuchtet auf der Scheibe – das ist die
     eigentliche Lernhilfe: man sieht sofort, wohin man zielen sollte. */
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

  /* Schild mit dem Reststand neben dem markierten Feld. */
  paintTag(layer, n, m, text) {
    const r = n === 25 ? 0.17
      : m === 3 ? R.tIn - 0.115
      : m === 2 ? R.dIn - 0.125
      : (R.tOut + R.dIn) / 2;
    const [x, y] = pt(r, n === 25 ? 0 : ORDER.indexOf(n) * 18);
    const g = svg("g", { transform: `translate(${x} ${y})` });
    g.appendChild(svg("circle", { r: 0.072, fill: "#12141a", opacity: 0.85 }));
    const t = svg("text", { "font-size": 0.054, fill: "#ffffff", "font-weight": "700",
      "text-anchor": "middle", "dominant-baseline": "central" });
    t.textContent = text;
    g.appendChild(t);
    layer.appendChild(g);
  },
});
