/* Farbschlacht – Kleckse faerben die Scheibe, spaeter geworfen uebermalt frueher.
   Die Flaeche wird auf einem unsichtbaren Canvas ausgezaehlt; dadurch stimmen
   Ueberlappungen exakt. */
import { areaGame } from "../core/area.js";
import { coordsOf, R } from "../core/board.js";
import { svg } from "../core/dom.js";
import { GAME } from "../config.js";

const C = GAME.farbe;

/* Zufaellige Klecksform als Radien ueber C.blobPoints Winkel. Anschliessend werden alle
   Radien so skaliert, dass die Flaeche exakt der eines Kreises mit Radius 1 entspricht –
   jeder Klecks deckt dieselbe Flaeche ab, egal wie ausgebeult er ist. */
function blobShape() {
  const n = C.blobPoints;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const h = [[2, rnd(0.05, 0.20)], [3, rnd(0.05, 0.18)], [5, rnd(0.03, 0.12)], [7, rnd(0.02, 0.07)]]
    .map(([k, a]) => ({ k, a, p: rnd(0, 6.283) }));
  const r = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const th = (2 * Math.PI * i) / n;
    r[i] = Math.max(0.55, h.reduce((v, x) => v + x.a * Math.sin(x.k * th + x.p), 1));
  }
  const dth = (2 * Math.PI) / n;
  let area = 0;                                       // 1/2 * Σ r_i * r_(i+1) * sin(Δθ)
  for (let i = 0; i < n; i++) area += 0.5 * r[i] * r[(i + 1) % n] * Math.sin(dth);
  const s = Math.sqrt(Math.PI / area);                // auf Kreisflaeche normieren
  return Array.from(r, (v) => v * s);
}

function blobPoints(b) {
  const n = C.blobPoints;
  return Array.from({ length: n }, (_, i) => {
    const th = (2 * Math.PI * i) / n;
    const rr = C.blobR * (b.shape ? b.shape[i] : 1);
    return [b.x + rr * Math.cos(th), b.y + rr * Math.sin(th)];
  });
}

export default areaGame({
  id: "farbe",
  title: "Farbschlacht",
  icon: "drop",
  group: "mini",
  blurb: "Zwei Spieler färben die Scheibe ein – wer am Ende mehr Fläche hält, gewinnt.",
  roundsDef: C.rounds,
  rules: [
    "Ausbullen entscheidet, wer beginnt. Gespielt werden 2–5 Runden je Spieler (Aufnahmen zu 3 Pfeilen).",
    "Jeder Pfeil färbt einen Klecks um den Einschlag in Spielerfarbe. Alle Kleckse haben dieselbe Fläche, nur unterschiedliche Form.",
    "Wirfst du in gegnerische Farbe, übermalst du sie – später geworfen liegt immer oben.",
    "Kleckse am Rand werden an der Scheibenkante abgeschnitten und bringen weniger.",
    "Ein Pfeil neben die Scheibe färbt nichts, zählt aber als verbraucht.",
    "Wer am Ende mehr Fläche hält, gewinnt.",
  ],

  init() {
    this.cv = document.createElement("canvas");
    this.cv.width = this.cv.height = C.px;
    this.cx = this.cv.getContext("2d", { willReadFrequently: true });
  },

  // jeder Pfeil behaelt seine Form, auch beim Verschieben
  dartOf(t, p) {
    if (!t._shape) t._shape = blobShape();
    const c = coordsOf(t);
    return { p, x: c.x || 0, y: c.y || 0, shape: t._shape };
  },

  /* Flaechen auszaehlen: Spieler A rot, Spieler B gruen als reine Zaehlfarben. */
  count(blobs) {
    const cx = this.cx, s = C.px / 2;
    cx.clearRect(0, 0, C.px, C.px);
    blobs.forEach((b) => {
      cx.fillStyle = b.p === 0 ? "#ff0000" : "#00ff00";
      cx.beginPath();
      blobPoints(b).forEach(([x, y], i) => {
        const px = s + x * s, py = s - y * s;
        if (i === 0) cx.moveTo(px, py); else cx.lineTo(px, py);
      });
      cx.closePath();
      cx.fill();
    });
    const px = cx.getImageData(0, 0, C.px, C.px).data;
    let a = 0, b = 0, total = 0;
    for (let y = 0; y < C.px; y++) {
      const dy = y - s + 0.5;
      for (let x = 0; x < C.px; x++) {
        const dx = x - s + 0.5;
        if (dx * dx + dy * dy > s * s) continue;
        total++;
        const i = (y * C.px + x) * 4;
        if (px[i] > 127) a++; else if (px[i + 1] > 127) b++;
      }
    }
    return [a / total, b / total];
  },

  paint(layer) {
    layer.appendChild(svg("defs", {}, `<clipPath id="farbeClip"><circle r="${R.dOut}"/></clipPath>`));
    const g = svg("g", { "clip-path": "url(#farbeClip)", opacity: C.opacity });
    this.live().forEach((b) => g.appendChild(svg("polygon", {
      points: blobPoints(b).map(([x, y]) => `${x},${-y}`).join(" "), fill: this.col(b.p),
    })));
    layer.appendChild(g);
  },
});
