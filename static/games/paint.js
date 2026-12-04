/* Paint Battle – splats colour the board, later darts paint over earlier ones.
   The area is counted on an invisible canvas, so overlaps are exact. */
import { areaGame } from "../core/area.js";
import { coordsOf, R } from "../core/board.js";
import { svg } from "../core/dom.js";
import { GAME } from "../config.js";

const C = GAME.paint;

/* Random splat shape as radii over C.blobPoints angles. All radii are then scaled so
   that the area is exactly that of a circle with radius 1 – every splat covers the
   same area, however bumpy it is. */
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
  const s = Math.sqrt(Math.PI / area);                // normalise to the area of a circle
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
  id: "paint",
  title: "Paint Battle",
  icon: "drop",
  group: "mini",
  blurb: "Every dart paints a splat – the most area wins.",
  task: "Paint as much area as you can",
  roundsDef: C.rounds,
  rules: [
    "A bull-off decides who throws first. Each player plays 2–5 rounds (visits of 3 darts).",
    "Every dart paints a splat in the player's colour around where it lands. All splats have the same area, just different shapes.",
    "Throw into someone else's colour and you paint over it – the later dart is always on top.",
    "Splats at the edge are cut off at the rim of the board and are worth less.",
    "A dart off the board paints nothing but still counts as thrown.",
    "Whoever holds the most area at the end wins.",
  ],

  init() {
    this.cv = document.createElement("canvas");
    this.cv.width = this.cv.height = C.px;
    this.cx = this.cv.getContext("2d", { willReadFrequently: true });
  },

  // every dart keeps its shape, even when it is moved
  dartOf(t, p) {
    if (!t._shape) t._shape = blobShape();
    const c = coordsOf(t);
    return { p, x: c.x || 0, y: c.y || 0, shape: t._shape };
  },

  /* Count the areas. Every player paints with a pure counting colour: a red
     value of 60, 120, 180 or 240 (A–D). Edges are drawn anti-aliased, so a pixel
     only counts when it is mostly covered, and the player is the one with the
     nearest red value. */
  count(blobs) {
    const cx = this.cx, s = C.px / 2, n = this.n();
    cx.clearRect(0, 0, C.px, C.px);
    blobs.forEach((b) => {
      cx.fillStyle = `rgb(${(b.p + 1) * 60},0,0)`;
      cx.beginPath();
      blobPoints(b).forEach(([x, y], i) => {
        const px = s + x * s, py = s - y * s;
        if (i === 0) cx.moveTo(px, py); else cx.lineTo(px, py);
      });
      cx.closePath();
      cx.fill();
    });
    const px = cx.getImageData(0, 0, C.px, C.px).data;
    const hits = new Array(n).fill(0);
    let total = 0;
    for (let y = 0; y < C.px; y++) {
      const dy = y - s + 0.5;
      for (let x = 0; x < C.px; x++) {
        const dx = x - s + 0.5;
        if (dx * dx + dy * dy > s * s) continue;
        total++;
        const i = (y * C.px + x) * 4;
        if (px[i + 3] < 128) continue;
        const p = Math.round(px[i] / 60) - 1;
        if (p >= 0 && p < n) hits[p]++;
      }
    }
    return hits.map((h) => h / total);
  },

  paint(layer) {
    layer.appendChild(svg("defs", {}, `<clipPath id="paintClip"><circle r="${R.dOut}"/></clipPath>`));
    const g = svg("g", { "clip-path": "url(#paintClip)", opacity: C.opacity });
    this.live().forEach((b) => g.appendChild(svg("polygon", {
      points: blobPoints(b).map(([x, y]) => `${x},${-y}`).join(" "), fill: this.col(b.p),
    })));
    layer.appendChild(g);
  },
});
