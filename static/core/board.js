/* The board: drawing, converting coordinates, marking hits, zooming.
   Purely geometric – no game, no rules. */
import { BOARD } from "../config.js";
import { NS, svg } from "./dom.js";
import { play } from "./sound.js";

export const ORDER = BOARD.order;
export const R = BOARD.r;
export const MM = BOARD.mm;
const VB = BOARD.viewBox;
const M = BOARD.marker;
const HOME = [-VB, -VB, 2 * VB, 2 * VB];

/* Point on the board: deg 0 = top, clockwise. */
export function pt(r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/* Ring segment between two radii and two angles. */
export function wedge(r0, r1, a0, a1, fill, attrs = {}) {
  const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1);
  const [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
  return svg("path", {
    d: `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`,
    fill, ...attrs,
  });
}

/* Mark a complete field (number) – used by Fight Club and Golf. */
export function numberWedge(num, r0, r1, fill, opacity) {
  const i = ORDER.indexOf(num);
  if (i < 0) return null;
  return wedge(r0, r1, i * 18 - 9, i * 18 + 9, fill, { opacity });
}

/* Highlight a number so it shows on every field: strong fill and a white
   border. The border stays fully opaque (fill-opacity instead of opacity) -
   only then does yellow stand out from the cream field, where a pale area
   alone disappeared. Under the white border lies a wider dark one: white
   alone got lost on the light fields, dark alone on the black ones. MARK is
   only the white border, for areas from bedWedge. */
export const MARK = { stroke: "#ffffff", "stroke-width": 0.01 };
export function markWedge(num, fill, alpha = 0.6, r0 = R.obull, r1 = R.dOut) {
  const i = ORDER.indexOf(num);
  if (i < 0) return null;
  const g = svg("g");
  g.appendChild(wedge(r0, r1, i * 18 - 9, i * 18 + 9, "none", { stroke: "#0b0d12", "stroke-width": 0.026, "stroke-opacity": 0.85 }));
  g.appendChild(wedge(r0, r1, i * 18 - 9, i * 18 + 9, fill, { "fill-opacity": alpha, ...MARK }));
  return g;
}
export function markBull(fill, alpha = 0.65, r = R.obull) {
  const g = svg("g");
  g.appendChild(svg("circle", { r, fill: "none", stroke: "#0b0d12", "stroke-width": 0.026, "stroke-opacity": 0.85 }));
  g.appendChild(svg("circle", { r, fill, "fill-opacity": alpha, stroke: "#ffffff", "stroke-width": 0.012 }));
  return g;
}

/* ---------- Difficulty: which rings count ----------
   For games in which only the number counts. Easy: every ring. Medium: without
   the big (outer) single - that one is too easy to hit. Hard: only double
   and triple, at the bull only the bullseye. An unknown value counts as easy. */
export const RING_LEVELS = [["easy", "easy – everything"], ["medium", "medium – no big single"],
  ["hard", "hard – double/triple"]];
export const ringSetup = (def) => ({ key: "level", type: "select", label: "What counts", options: RING_LEVELS, def });
export const RING_RULE = "What counts: Easy – every ring. Medium – small single, double and triple, not the big single. " +
  "Hard – only double and triple, at the bull only the bullseye. What counts lights up on the board.";

export function ringCounts(t, level) {
  const s = segOf(t), n = s.number || 0, m = s.multiplier || 0;
  if (!n || !m) return false;
  if (level === "hard") return n === 25 ? m === 2 : m >= 2;
  if (level === "medium") return n === 25 || s.bed !== "SingleOuter";
  return true;
}

/* Short addition for the task: "Hit the 7" + ringHint(level). */
export const ringHint = (level) => (level === "hard" ? " – double/triple" : level === "medium" ? " – no big single" : "");

/* The areas of a number (or of the bull, 25) that count at level. */
export function ringShapes(num, level, fill, attrs = {}) {
  if (num === 25) return [svg("circle", { r: level === "hard" ? R.bull : R.obull, fill, ...attrs })];
  const i = ORDER.indexOf(num);
  if (i < 0) return [];
  const bands = level === "hard" ? [[R.tIn, R.tOut], [R.dIn, R.dOut]]
    : level === "medium" ? [[R.obull, R.tOut], [R.dIn, R.dOut]] : [[R.obull, R.dOut]];
  return bands.map(([a, b]) => wedge(a, b, i * 18 - 9, i * 18 + 9, fill, attrs));
}

/* Cover in dark what does not count at level - across the whole board. For
   games in which every number is a target (Four in a Row, Campaign). */
export function ringDim(level, opacity = 0.6) {
  const ring = (r0, r1) => svg("circle", { r: (r0 + r1) / 2, fill: "none", stroke: "#05070a",
    "stroke-width": r1 - r0, opacity });
  if (level === "hard") return [ring(R.bull, R.obull), ring(R.obull, R.tIn), ring(R.tOut, R.dIn)];
  if (level === "medium") return [ring(R.tOut, R.dIn)];
  return [];
}

/* A single bed – number AND ring – as a list of SVG shapes.
   mult 1 = Single (two bands: inner and outer), 2 = Double, 3 = Triple;
   num 25 with mult 1 = outer Bull, with mult 2 = Bullseye. attrs go to
   every shape (e.g. opacity, stroke). Used by games that highlight or
   cover a particular bed (callshot.js, finish.js). */
export function bedWedge(num, mult, fill, attrs = {}) {
  if (num === 25) {
    if (mult === 2) return [svg("circle", { r: R.bull, fill, ...attrs })];
    // The bull ring is drawn as a thick circle line – so a border is added
    // as two thin circles along its edges.
    const { stroke, "stroke-width": sw, ...rest } = attrs;
    const ring = [svg("circle", { r: (R.bull + R.obull) / 2, fill: "none", stroke: fill,
      "stroke-width": R.obull - R.bull, ...rest })];
    if (stroke) [R.bull, R.obull].forEach((r) => ring.push(
      svg("circle", { r, fill: "none", stroke, "stroke-width": sw, ...rest })));
    return ring;
  }
  const i = ORDER.indexOf(num);
  if (i < 0) return [];
  const bands = mult === 3 ? [[R.tIn, R.tOut]]
    : mult === 2 ? [[R.dIn, R.dOut]]
    : [[R.obull, R.tIn], [R.tOut, R.dIn]];
  return bands.map(([r0, r1]) => wedge(r0, r1, i * 18 - 9, i * 18 + 9, fill, attrs));
}

/* New board as SVG. svg.hitLayer is the drawing layer on top. */
export function buildBoard() {
  const c = BOARD.colors;
  const s = svg("svg", { viewBox: HOME.join(" ") });
  s.appendChild(svg("circle", { r: VB, fill: c.bg }));
  ORDER.forEach((num, i) => {
    const a0 = i * 18 - 9, a1 = i * 18 + 9, even = i % 2 === 0;
    const single = even ? c.singleDark : c.singleLight;
    const ring = even ? c.ringDark : c.ringLight;
    s.appendChild(wedge(R.obull, R.tIn, a0, a1, single));
    s.appendChild(wedge(R.tIn, R.tOut, a0, a1, ring));
    s.appendChild(wedge(R.tOut, R.dIn, a0, a1, single));
    s.appendChild(wedge(R.dIn, R.dOut, a0, a1, ring));
    const [tx, ty] = pt(R.dOut + 0.09, i * 18);
    const t = svg("text", { x: tx, y: ty, "font-size": 0.1, fill: c.label,
      "text-anchor": "middle", "dominant-baseline": "central" });
    t.textContent = num;
    s.appendChild(t);
  });
  s.appendChild(svg("circle", { r: R.obull, fill: c.bullOuter }));
  s.appendChild(svg("circle", { r: R.bull, fill: c.bullInner }));
  s.hitLayer = svg("g");
  s.appendChild(s.hitLayer);
  return s;
}

/* Numbered hit marker. */
export function hitMarker(coords, label, fill) {
  const g = svg("g", {  // y points up on the board, down in SVG
    transform: `translate(${coords.x || 0} ${-(coords.y || 0)})`,
  });
  g.dataset.marker = "1";
  g.appendChild(svg("circle", { r: M.r, fill: fill || M.fill, stroke: M.ink, "stroke-width": M.stroke }));
  const t = svg("text", { "font-size": M.font, fill: M.ink,
    "text-anchor": "middle", "dominant-baseline": "central" });
  t.textContent = label;
  g.appendChild(t);
  return g;
}

/* Tag on the board: dark circle with a white number (column, value,
   shields ...). data-tag keeps it as big as it looks when zooming in,
   instead of covering the board (scaleOverlay). */
/* Tag beside a bed (number n, multiplier m) - just off the ring, so it does
   not cover the bed's own highlight. */
export function bedTag(layer, n, m, text, r = 0.072) {
  const rad = n === 25 ? 0.17
    : m === 3 ? R.tIn - 0.115
    : m === 2 ? R.dIn - 0.125
    : (R.tOut + R.dIn) / 2;
  return boardTag(layer, pt(rad, n === 25 ? 0 : ORDER.indexOf(n) * 18), text, { r, font: 0.054 });
}

export function boardTag(layer, [x, y], text, { r = 0.058, font = 0.065 } = {}) {
  const base = `translate(${x} ${y})`;
  const g = svg("g", { transform: base });
  g.dataset.tag = base;
  g.appendChild(svg("circle", { r, fill: "#12141a", opacity: 0.85 }));
  const t = svg("text", { "font-size": font, fill: "#ffffff", "font-weight": "700",
    "text-anchor": "middle", "dominant-baseline": "central" });
  t.textContent = text;
  g.appendChild(t);
  layer.appendChild(g);
  return g;
}

/* Line from a dart to a target point (Boccia). */
export function link(c, target, color) {
  return svg("line", {
    x1: c.x || 0, y1: -(c.y || 0), x2: target.x, y2: -target.y,
    stroke: color, "stroke-width": M.line, "stroke-dasharray": "0.03 0.02",
  });
}

export function drawHits(layer, throws) {
  if (!layer) return;
  layer.innerHTML = "";
  throws.forEach((t, i) => layer.appendChild(hitMarker(t.coords || {}, i + 1)));
  const s = layer.parentNode;
  if (s && s._k) scaleOverlay(s, s._k);
}

/* ---------- Zoom ----------
   Counter-scale the markers so they do not cover the impact when zooming in. */
export function scaleOverlay(s, k) {
  if (!s || !s.hitLayer) return;
  s.hitLayer.querySelectorAll("[data-marker]").forEach((g) => {
    const c = g.querySelector("circle"), t = g.querySelector("text");
    if (c) { c.setAttribute("r", M.r * k); c.setAttribute("stroke-width", M.stroke * k); }
    if (t) t.setAttribute("font-size", M.font * k);
  });
  s.hitLayer.querySelectorAll("line").forEach((l) => l.setAttribute("stroke-width", M.line * k));
  s.hitLayer.querySelectorAll("[data-tag]").forEach((g) => g.setAttribute("transform", `${g.dataset.tag} scale(${k})`));
  const tgt = s.hitLayer.querySelector("[data-target]");
  if (tgt) tgt.setAttribute("opacity", k > 0.85 ? 1 : Math.max(0, (k - 0.5) / 0.35));
  s._k = k;
}

function tween(s, to, ms, token) {
  const from = (s.getAttribute("viewBox") || HOME.join(" ")).split(/\s+/).map(Number);
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  return new Promise((done) => {
    const t0 = performance.now();
    const step = (now) => {
      if (s._zoom !== token) return done(false);
      const k = ease(Math.min(1, (now - t0) / ms));
      const vb = from.map((v, i) => v + (to[i] - v) * k);
      s.setAttribute("viewBox", vb.join(" "));
      scaleOverlay(s, vb[2] / (2 * VB));
      if (k < 1) requestAnimationFrame(step); else done(true);
    };
    requestAnimationFrame(step);
  });
}

/* Briefly zoom on a freshly detected dart and back again. */
export function zoomToHit(s, c) {
  if (!s) return;
  const z = BOARD.zoom, half = z.half;
  const cx = Math.max(-1, Math.min(1, c.x || 0));
  const cy = Math.max(-1, Math.min(1, -(c.y || 0)));
  const token = (s._zoom = (s._zoom || 0) + 1);
  tween(s, [cx - half, cy - half, 2 * half, 2 * half], z.inMs, token)
    .then((ok) => ok && new Promise((r) => setTimeout(() => r(true), z.hold)))
    .then((ok) => ok && tween(s, HOME, z.outMs, token));
}

export function zoomHome(s) {
  if (!s) return;
  const token = (s._zoom = (s._zoom || 0) + 1);
  tween(s, HOME, BOARD.zoom.outMs, token);
}

/* ---------- Throw evaluation ---------- */
export const segOf = (t) => (t && t.segment) || {};
export const scoreOf = (t) => (segOf(t).number || 0) * (segOf(t).multiplier || 0);
export const nameOf = (t) => segOf(t).name || "?";
export const coordsOf = (t) => (t && t.coords) || {};
export const distTo = (c, p) => Math.hypot((c.x || 0) - p.x, (c.y || 0) - p.y);
export const radius = (c) => Math.hypot(c.x || 0, c.y || 0);
export const onBoard = (c) => radius(c) <= R.dOut;
export const mm = (d) => (d === undefined || d === Infinity ? "–" : (d * MM).toFixed(1) + " mm");

export function isMiss(t) {
  const s = segOf(t);
  return (s.multiplier || 0) === 0 || (s.number || 0) === 0 || /out|miss/i.test(s.name || "");
}

/* Segment for a point – for darts placed by hand. */
export function segmentAt(x, y) {
  const r = Math.hypot(x, y);
  if (r > R.dOut) return { name: "OUT", number: 0, bed: "Outside", multiplier: 0 };
  if (r <= R.bull) return { name: "DB", number: 25, bed: "Bull", multiplier: 2 };
  if (r <= R.obull) return { name: "SB", number: 25, bed: "Outside", multiplier: 1 };
  let deg = (Math.atan2(x, y) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  const num = ORDER[Math.round(deg / 18) % 20];
  if (r <= R.tIn) return { name: "S" + num, number: num, bed: "SingleInner", multiplier: 1 };
  if (r <= R.tOut) return { name: "T" + num, number: num, bed: "Triple", multiplier: 3 };
  if (r <= R.dIn) return { name: "S" + num, number: num, bed: "SingleOuter", multiplier: 1 };
  return { name: "D" + num, number: num, bed: "Double", multiplier: 2 };
}

/* Click position in the SVG in board coordinates (y up). */
export function boardCoords(s, ev) {
  const p = s.createSVGPoint();
  p.x = ev.clientX; p.y = ev.clientY;
  const q = p.matrixTransform(s.getScreenCTM().inverse());
  return { x: q.x, y: -q.y };
}

/* New dart: play a sound and briefly zoom in. */

export function announceHit(s, t) {
  play(isMiss(t) ? "miss" : "hit");
  zoomToHit(s, coordsOf(t));
}

export { NS };
