/* Die Scheibe: zeichnen, Koordinaten umrechnen, Treffer markieren, zoomen.
   Alles rein geometrisch – kein Spiel, keine Regeln. */
import { BOARD } from "../config.js";
import { NS, svg } from "./dom.js";
import { play } from "./sound.js";

export const ORDER = BOARD.order;
export const R = BOARD.r;
export const MM = BOARD.mm;
const VB = BOARD.viewBox;
const M = BOARD.marker;
const HOME = [-VB, -VB, 2 * VB, 2 * VB];

/* Punkt auf der Scheibe: deg 0 = oben, im Uhrzeigersinn. */
export function pt(r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/* Ringsegment zwischen zwei Radien und zwei Winkeln. */
export function wedge(r0, r1, a0, a1, fill, attrs = {}) {
  const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1);
  const [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
  return svg("path", {
    d: `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`,
    fill, ...attrs,
  });
}

/* Ein komplettes Feld (Zahl) markieren – von Fightclub und Golf genutzt. */
export function numberWedge(num, r0, r1, fill, opacity) {
  const i = ORDER.indexOf(num);
  if (i < 0) return null;
  return wedge(r0, r1, i * 18 - 9, i * 18 + 9, fill, { opacity });
}

/* Ein einzelnes Feld – Zahl UND Ring – als Liste von SVG-Formen.
   mult 1 = Single (zwei Baender: innen und aussen), 2 = Double, 3 = Triple;
   num 25 mit mult 1 = aeusseres Bull, mit mult 2 = Bullseye. attrs gehen an
   jede Form (z. B. opacity, stroke). Genutzt von Spielen, die ein bestimmtes
   Feld hervorheben oder abdecken (ansage.js, finish.js). */
export function bedWedge(num, mult, fill, attrs = {}) {
  if (num === 25) {
    if (mult === 2) return [svg("circle", { r: R.bull, fill, ...attrs })];
    // Der Bull-Ring wird als dicke Kreislinie gezeichnet – ein Rand kommt
    // darum als zwei duenne Kreise an seinen Kanten dazu.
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

/* Neue Scheibe als SVG. svg.hitLayer ist die Zeichenflaeche darueber. */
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

/* Nummerierter Trefferpunkt. */
export function hitMarker(coords, label, fill) {
  const g = svg("g", {  // y zeigt im Board nach oben, im SVG nach unten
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

/* Linie von einem Pfeil zu einem Zielpunkt (Boccia). */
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
   Marker gegenskalieren, damit sie beim Heranfahren den Einschlag nicht verdecken. */
export function scaleOverlay(s, k) {
  if (!s || !s.hitLayer) return;
  s.hitLayer.querySelectorAll("[data-marker]").forEach((g) => {
    const c = g.querySelector("circle"), t = g.querySelector("text");
    if (c) { c.setAttribute("r", M.r * k); c.setAttribute("stroke-width", M.stroke * k); }
    if (t) t.setAttribute("font-size", M.font * k);
  });
  s.hitLayer.querySelectorAll("line").forEach((l) => l.setAttribute("stroke-width", M.line * k));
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

/* Kurz auf einen frisch erkannten Pfeil zoomen und wieder zurueck. */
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

/* ---------- Wurf-Auswertung ---------- */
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

/* Segment zu einem Punkt – fuer manuell gesetzte Pfeile. */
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

/* Klickposition im SVG in Board-Koordinaten (y nach oben). */
export function boardCoords(s, ev) {
  const p = s.createSVGPoint();
  p.x = ev.clientX; p.y = ev.clientY;
  const q = p.matrixTransform(s.getScreenCTM().inverse());
  return { x: q.x, y: -q.y };
}

/* Neuer Pfeil: Ton geben und kurz heranzoomen. */
export function announceHit(s, t) {
  play(isMiss(t) ? "miss" : "hit");
  zoomToHit(s, coordsOf(t));
}

export { NS };
