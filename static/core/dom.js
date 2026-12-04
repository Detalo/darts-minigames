/* Winzige DOM-Helfer, die ueberall gebraucht werden. */

export const NS = "http://www.w3.org/2000/svg";
export const $ = (id) => document.getElementById(id);

/* SVG-Element mit Attributen bauen: svg("circle", {r: 1, fill: "#fff"}) */
export function svg(tag, attrs = {}, html) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/* HTML-Element aus Markup. */
export function frag(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

/* Text fuer HTML-Ausgabe entschaerfen. */
export function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
