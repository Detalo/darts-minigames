/* The complete HTML is built from the game description: menu tile and
   game view (board, player cards, setup panel, dart boxes, control bar).
   So the layout exists exactly once and a new mode needs no HTML.

   ------------------------------------------------------- Element ids ---------
   Every id starts with the game's id; the base reaches them via
   this.el(suffix). For id "golf" you get:

     golfBoard  golfFlash  golfSetup  golfGo      board, overlay, setup
     golfPhase  golfTurn   golfDarts              header line and dart boxes
     golfEnd    golfUndo   golfNew                fixed buttons (Next, Undo, New game) in the
                                                  control bar .controls under the board
     golfWait                                     "Waiting for the host" (online guest only)
     golfGone                                     "browser gone" bar (online only)
     golfCard0  golfName0  …  golfCard3           player cards A–D; A and C on the left,
                                                  B and D on the right, unused ones hidden
     golfTotal0 golfInfo0  ...                    per stats entry + player number
     golfSide                                     log or table beside the board

   ------------------------------------------------ Description fields ----
   icon      name of an icon from core/icons.js (e.g. "castle"); it fills
             the tile as a faint background image. If missing, the dart is used.
   setup[]   {key, type, label, def, options?, suffix?, min?, max?}
             type "check" (tick box), "select" (choice), "number" (input).
             key is also the name in the game state: this.g[key].
   stats[]   {key, kind, init?, color?}
             kind "big" (large number), "small" (line below),
             "nums" (tiles with numbers, content as HTML from stat(p)).
             color: true allows colouring via "<key>Color" in stat(p).
   side      {title, kind, player?, cls?}  kind "list" (ol.log) or "table" (scorecard);
             player picks the column (default: left, 0),
             cls adds an extra CSS class to the table.
   stage     {first?}  The game has its own playing field (ladder board, Four in
             a Row ...) that may take the middle, large. Then there is the
             "Swap view" button: the playing field sits in the middle (element
             <id>Stage), the board small at the top right (<id>Mini) – that is
             enough for corrections. first: true = the game starts like this.
             What is on the playing field comes from stageHtml() (default: the
             side table, large); drawing happens only in <id>StageBody, because
             the stage itself then also holds the overlay and the setup panel.
   buttons[] {key, label, cls?, hidden?, on()}  extra buttons in the row.
   players   [min, max] number of players, default [1, 4]; shown on the menu tile
             and in the rules.

   The class names are the contract with style.css – they are explained there. */

import { PLAYERS } from "../config.js";
import { esc } from "./dom.js";
import { iconSvg } from "./icons.js";

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/* Element id of a player value: x01 + Score + 0 -> "x01Score0" */
export const statId = (id, key, p) => id + cap(key) + p;

/* A setup field. type: "check" | "select" | "number"

   A choice is shown as a row of large buttons (.seg), not as a dropdown
   list - you see every option at a glance and can hit them on a phone
   too. Behind it the hidden <select> is still there: the base
   (core/game.js) only reads and sets that, the buttons mirror it
   (syncSetup). A tick box is drawn as a switch but stays an
   <input type="checkbox">. */
function setupField(id, f) {
  const fid = id + cap(f.key);
  const lbl = `<span class="optLbl">${esc(f.label)}</span>`;
  if (f.type === "check") {
    return `<label class="opt optCheck">${lbl}` +
      `<input type="checkbox" class="switch" id="${fid}"${f.def ? " checked" : ""}></label>`;
  }
  if (f.type === "number") {
    return `<label class="opt">${lbl}<input type="number" id="${fid}" value="${f.def}" min="${f.min ?? 0}" max="${f.max ?? 999}"></label>`;
  }
  const list = f.options.map((o) => (Array.isArray(o) ? o : [o, o]));
  const opts = list.map(([v, t]) =>
    `<option value="${esc(v)}"${v == f.def ? " selected" : ""}>${esc(t)}</option>`).join("");
  const seg = list.map(([v, t]) =>
    `<button type="button" class="segBtn${v == f.def ? " on" : ""}" data-v="${esc(v)}">${esc(t)}</button>`).join("");
  return `<div class="opt">${lbl}<div class="segRow"><div class="seg" data-for="${fid}">${seg}</div>` +
    (f.suffix ? `<span class="optSuffix">${esc(f.suffix)}</span>` : "") +
    `</div><select id="${fid}" hidden>${opts}</select></div>`;
}

/* A value on the player card. kind: "big" | "small" | "nums" */
function statEl(id, s, p) {
  const eid = statId(id, s.key, p);
  if (s.kind === "nums") return `<div id="${eid}" class="fieldNums"></div>`;
  if (s.kind === "big" || !s.kind) return `<b id="${eid}">${esc(s.init ?? "0")}</b>`;
  return `<small id="${eid}">${esc(s.init ?? "")}</small>`;
}

function card(spec, p) {
  return `<div class="pcard p${p}${p >= 2 ? " hidden" : ""}" id="${spec.id}Card${p}">` +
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
  // A log first shows only the last three entries; "all" expands it.
  const more = s.kind === "table" ? ""
    : `<button type="button" class="ghost sideMore" id="${spec.id}SideMore" hidden>all</button>`;
  return `<div class="sideBox"><h3 class="sideHead">${esc(s.title)}${more}</h3>${body}</div>`;
}

/* Number of players of a game: [min, max], default 1–4. */
export function playersOf(spec) {
  const [a, b] = spec.players || [1, PLAYERS.max || 4];
  return { min: a, max: b, text: (a === b ? `${a}` : `${a}–${b}`) + " players" };
}

/* Menu tile. The icon comes from core/icons.js (spec.icon only gives the
   name, a missing or unknown name becomes the dart) and sits as a
   large, faint background image in the tile – the text lies on top.
   Below it: how many can play. */
export function menuCard(spec) {
  return `<button class="card" data-game="${spec.id}">` +
    iconSvg(spec.icon) +
    (spec.rules ? `<span class="info" data-rules="${spec.id}" title="Rules">i</span>` : "") +
    `<h2>${esc(spec.title)}</h2><p>${esc(spec.blurb)}</p>` +
    `<span class="pcount">${esc(playersOf(spec).text)}</span></button>`;
}

/* Complete game view.

   Four areas in the .playLayout grid: left column (A, C), board, right
   column (B, D) and .underBoard (whose turn it is, dart boxes, control bar).
   On wide screens .underBoard sits under the cards of the right column,
   so the board gets the full height; on narrow ones it sits under the
   board. style.css does the arranging (grid-template-areas). */
export function gameSection(spec) {
  const id = spec.id;
  const setup = (spec.setup && spec.setup.length)
    ? `<div id="${id}Setup" class="setup">` +
      `<div class="setupHead">${iconSvg(spec.icon)}<div><h2>${esc(spec.title)}</h2>` +
      `<p class="setupBlurb">${esc(spec.blurb || "")}</p></div></div>` +
      `<div class="setupOpts">${spec.setup.map((f) => setupField(id, f)).join("")}</div>` +
      `<button class="go" id="${id}Go">Start game</button>` +
      // Online the host sets things up. Instead of the fields the guest sees this
      // sentence - the .waiting class on the panel switches it (core/game.js).
      `<p class="waitHost">Waiting for the host</p></div>`
    : "";
  // Extra buttons of the modes ("New leg") sit next to "Next": when they
  // appear, they are the next step.
  const extra = (spec.buttons || []).map((b) =>
    `<button id="${id}${cap(b.key)}" class="ctl ctlExtra ${b.cls || ""}"${b.hidden ? " hidden" : ""}>${esc(b.label)}</button>`).join("");

  return `<section id="${id}" class="view hidden"><div class="playLayout" id="${id}Layout">
  <aside class="col colL">${card(spec, 0)}${card(spec, 2)}${side(spec, 0)}</aside>
  <div class="boardCol">
    <div id="${id}Board" class="boardHost">
      <div id="${id}Flash" class="flash" role="status" aria-live="polite"></div>
      ${setup}
    </div>
    ${spec.stage ? `<div id="${id}Stage" class="stage"><div id="${id}StageBody" class="stageBody"></div></div>` : ""}
  </div>
  <aside class="col colR"><div id="${id}Mini" class="miniBoard"></div>${card(spec, 1)}${card(spec, 3)}${side(spec, 1)}</aside>
  <div class="underBoard">
    <div id="${id}Gone" class="goneBar hidden"></div>
    <p class="line"><b id="${id}Phase">${esc(spec.title)}</b> <span id="${id}Turn" class="turn">–</span></p>
    <div id="${id}Darts" class="dartrow"></div>
    <div class="controls">
      <div class="ctlMain">
        <button id="${id}Undo" class="ctl ctlBack" title="One step back – first the darts of the current visit, then the previous visit (Backspace)"><span class="ico" aria-hidden="true">↶</span>Undo</button>
        <button id="${id}End" class="ctl ctlGo" title="End the visit – the next player is up (Enter)">Next<span class="ico" aria-hidden="true">→</span></button>
        ${extra}
      </div>
      <div class="ctlMore">
        <button id="${id}New" class="ghost ctlSmall">New game</button>
        ${spec.stage ? `<button id="${id}Swap" class="ghost ctlSmall" title="Swap playing field and board">Swap view</button>` : ""}
        <button class="ghost ctlInfo" data-rules="${id}" title="Rules" aria-label="Rules">i</button>
        <span id="${id}Wait" class="waitTag hidden">Waiting for the host</span>

      </div>
    </div>
  </div>
</div></section>`;
}
