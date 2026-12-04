/* The complete HTML is built from the game description: menu tile and
   game view (board, player cards, setup panel, dart boxes, button row).
   So the layout exists exactly once and a new mode needs no HTML.

   ------------------------------------------------------- Element ids ---------
   Every id starts with the game's id; the base reaches them via
   this.el(suffix). For id "golf" you get:

     golfBoard  golfFlash  golfSetup  golfGo      board, overlay, setup
     golfPhase  golfTurn   golfDarts              header line and dart boxes
     golfEnd    golfUndo   golfNew                fixed buttons (Next, Undo, New game)
     golfWait                                     "Waiting for the host" (online guest only)
     golfCard0  golfName0  golfCard1  golfName1   player cards
     golfTotal0 golfInfo0  ...                    per stats entry + player number
     golfSide                                     log or table beside the board

   ------------------------------------------------ Description fields ----
   icon      name of an icon from core/icons.js (e.g. "castle"); it fills
             the tile as a faint background image. If missing, the dart is used.
   setup[]   {key, type, label, def, options?, suffix?, min?, max?}
             type "check" (tick box), "select" (dropdown), "number" (input).
             key is also the name in the game state: this.g[key].
   stats[]   {key, kind, init?, color?}
             kind "big" (large number), "small" (line below),
             "nums" (tiles with numbers, content as HTML from stat(p)).
             color: true allows colouring via "<key>Color" in stat(p).
   side      {title, kind, player?, cls?}  kind "list" (ol.log) or "table" (scorecard);
             player picks the column (default: left, 0),
             cls adds an extra CSS class to the table.
   buttons[] {key, label, cls?, hidden?, on()}  extra buttons in the row.

   The class names are the contract with style.css – they are explained there. */

import { PLAYERS } from "../config.js";
import { esc } from "./dom.js";
import { iconSvg } from "./icons.js";

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/* Element id of a player value: x01 + Score + 0 -> "x01Score0" */
export const statId = (id, key, p) => id + cap(key) + p;

/* A setup field. type: "check" | "select" | "number" */
function setupField(id, f) {
  const fid = id + cap(f.key);
  if (f.type === "check") {
    return `<label class="opt"><input type="checkbox" id="${fid}"${f.def ? " checked" : ""}> ${esc(f.label)}</label>`;
  }
  if (f.type === "number") {
    return `<label class="opt">${esc(f.label)} <input type="number" id="${fid}" value="${f.def}" min="${f.min ?? 0}" max="${f.max ?? 999}"></label>`;
  }
  const opts = f.options.map((o) => {
    const [v, t] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(v)}"${v == f.def ? " selected" : ""}>${esc(t)}</option>`;
  }).join("");
  return `<label class="opt">${esc(f.label)} <select id="${fid}">${opts}</select>` +
         (f.suffix ? " " + esc(f.suffix) : "") + `</label>`;
}

/* A value on the player card. kind: "big" | "small" | "nums" */
function statEl(id, s, p) {
  const eid = statId(id, s.key, p);
  if (s.kind === "nums") return `<div id="${eid}" class="fieldNums"></div>`;
  if (s.kind === "big" || !s.kind) return `<b id="${eid}">${esc(s.init ?? "0")}</b>`;
  return `<small id="${eid}">${esc(s.init ?? "–")}</small>`;
}

function card(spec, p) {
  return `<div class="pcard p${p}" id="${spec.id}Card${p}">` +
    `<span id="${spec.id}Name${p}">${esc(PLAYERS.names[p])}</span>` +
    (spec.stats || []).map((s) => statEl(spec.id, s, p)).join("") +
    `</div>`;
}

/* Side panel (log / table) – appears under the card of the given player. */
function side(spec, p) {
  const s = spec.side;
  if (!s || (s.player ?? 0) !== p) return "";
  const body = s.kind === "table"
    ? `<table id="${spec.id}Side" class="scorecard ${esc(s.cls || "")}"></table>`
    : `<ol id="${spec.id}Side" class="log"></ol>`;
  return `<h3>${esc(s.title)}</h3>${body}`;
}

/* Menu tile. The icon comes from core/icons.js (spec.icon only gives the
   name, a missing or unknown name becomes the dart) and sits as a
   large, faint background image in the tile – the text lies on top. */
export function menuCard(spec) {
  return `<button class="card" data-game="${spec.id}">` +
    iconSvg(spec.icon) +
    (spec.rules ? `<span class="info" data-rules="${spec.id}" title="Rules">i</span>` : "") +
    `<h2>${esc(spec.title)}</h2><p>${esc(spec.blurb)}</p></button>`;
}

/* Complete game view. */
export function gameSection(spec) {
  const id = spec.id;
  const setup = (spec.setup && spec.setup.length)
    ? `<div id="${id}Setup" class="setup"><h2>${esc(spec.title)}</h2>` +
      spec.setup.map((f) => setupField(id, f)).join("") +
      `<button class="go" id="${id}Go">Start game</button>` +
      // Online the host sets things up. Instead of the fields the guest sees this
      // sentence - the .waiting class on the panel switches it (core/game.js).
      `<p class="waitHost">Waiting for the host</p></div>`
    : "";
  const extra = (spec.buttons || []).map((b) =>
    `<button id="${id}${cap(b.key)}" class="${b.cls || ""}"${b.hidden ? " hidden" : ""}>${esc(b.label)}</button>`).join("");

  return `<section id="${id}" class="view hidden"><div class="playLayout">
  <aside class="col">${card(spec, 0)}${side(spec, 0)}</aside>
  <div class="boardCol">
    <div id="${id}Board" class="boardHost">
      <div id="${id}Flash" class="flash"></div>
      ${setup}
    </div>
    <div class="underBoard">
      <p class="line"><b id="${id}Phase">${esc(spec.title)}</b> <span id="${id}Turn" class="turn">–</span></p>
      <div id="${id}Darts" class="dartrow"></div>
      <div class="row">
        <button id="${id}Undo" class="ghost" title="One step back – first the darts of the current visit, then the previous visit">Undo</button>
        <button id="${id}End" title="End the visit – the next player is up">Next</button>
        ${extra}
        <button id="${id}New" class="ghost">New game</button>
        <button class="ghost" data-rules="${id}">Rules</button>
        <span id="${id}Wait" class="waitTag hidden">Waiting for the host</span>
      </div>
    </div>
  </div>
  <aside class="col">${card(spec, 1)}${side(spec, 1)}</aside>
</div></section>`;
}
