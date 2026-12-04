/* Aus der Spielbeschreibung wird das komplette HTML gebaut: Menue-Kachel und
   Spielansicht (Scheibe, Spielerkarten, Setup-Panel, Wurf-Felder, Knopfzeile).
   Dadurch steht das Layout genau einmal und ein neuer Modus braucht kein HTML.

   ------------------------------------------------------- Element-Ids ---------
   Alle Ids beginnen mit der id des Spiels; die Basis erreicht sie ueber
   this.el(suffix). Bei id "golf" entsteht:

     golfBoard  golfFlash  golfSetup  golfGo      Scheibe, Einblendung, Einstellungen
     golfPhase  golfTurn   golfDarts              Kopfzeile und Wurf-Felder
     golfEnd    golfUndo   golfNew                feste Knoepfe (weiter, zurueck, neu)
     golfWait                                     "Warte auf Host" (nur online, als Gast)
     golfCard0  golfName0  golfCard1  golfName1   Spielerkarten
     golfTotal0 golfInfo0  ...                    je stats-Eintrag + Spielernummer
     golfSide                                     Log oder Tabelle daneben

   ------------------------------------------------ Felder der Beschreibung ----
   icon      Name eines Zeichens aus core/icons.js (z. B. "castle"); es fuellt
             die Kachel als blasses Hintergrundbild. Fehlt er, kommt der Pfeil.
   setup[]   {key, type, label, def, options?, suffix?, min?, max?}
             type "check" (Haken), "select" (Auswahl), "number" (Eingabe).
             key ist zugleich der Name im Spielzustand: this.g[key].
   stats[]   {key, kind, init?, color?}
             kind "big" (grosse Zahl), "small" (Zeile darunter),
             "nums" (Kacheln mit Zahlen, Inhalt als HTML aus stat(p)).
             color: true erlaubt Einfaerben ueber "<key>Color" in stat(p).
   side      {title, kind, player?, cls?}  kind "list" (ol.log) oder "table" (Scorecard);
             player waehlt die Spalte (Standard: links, 0),
             cls haengt eine zusaetzliche CSS-Klasse an die Tabelle.
   buttons[] {key, label, cls?, hidden?, on()}  zusaetzliche Knoepfe in der Zeile.

   Die Klassennamen sind der Vertrag mit style.css – dort stehen sie erklaert. */

import { PLAYERS } from "../config.js";
import { esc } from "./dom.js";
import { iconSvg } from "./icons.js";

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/* Element-Id eines Spielerwerts: x01 + Score + 0 -> "x01Score0" */
export const statId = (id, key, p) => id + cap(key) + p;

/* Ein Setup-Feld. type: "check" | "select" | "number" */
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

/* Ein Wert auf der Spielerkarte. kind: "big" | "small" | "nums" */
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

/* Seitenpanel (Log / Tabelle) – erscheint unter der Karte des angegebenen Spielers. */
function side(spec, p) {
  const s = spec.side;
  if (!s || (s.player ?? 0) !== p) return "";
  const body = s.kind === "table"
    ? `<table id="${spec.id}Side" class="scorecard ${esc(s.cls || "")}"></table>`
    : `<ol id="${spec.id}Side" class="log"></ol>`;
  return `<h3>${esc(s.title)}</h3>${body}`;
}

/* Menue-Kachel. Das Zeichen kommt aus core/icons.js (spec.icon nennt nur den
   Namen, ein fehlender oder unbekannter Name wird zum Pfeil) und liegt als
   grosses, blasses Hintergrundbild in der Kachel – der Text steht darueber. */
export function menuCard(spec) {
  return `<button class="card" data-game="${spec.id}">` +
    iconSvg(spec.icon) +
    (spec.rules ? `<span class="info" data-rules="${spec.id}" title="Regeln">i</span>` : "") +
    `<h2>${esc(spec.title)}</h2><p>${esc(spec.blurb)}</p></button>`;
}

/* Komplette Spielansicht. */
export function gameSection(spec) {
  const id = spec.id;
  const setup = (spec.setup && spec.setup.length)
    ? `<div id="${id}Setup" class="setup"><h2>${esc(spec.title)}</h2>` +
      spec.setup.map((f) => setupField(id, f)).join("") +
      `<button class="go" id="${id}Go">Spiel starten</button>` +
      // Online stellt der Gastgeber ein. Der Gast sieht statt der Felder diesen
      // Satz - die Klasse .waiting am Panel schaltet um (core/game.js).
      `<p class="waitHost">Warte auf Host</p></div>`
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
        <button id="${id}Undo" class="ghost" title="Einen Schritt zurück – erst die Pfeile der laufenden Aufnahme, dann die vorige Aufnahme">zurück</button>
        <button id="${id}End" title="Aufnahme abschließen – der nächste Spieler ist dran">weiter</button>
        ${extra}
        <button id="${id}New" class="ghost">Neues Spiel</button>
        <button class="ghost" data-rules="${id}">Regeln</button>
        <span id="${id}Wait" class="waitTag hidden">Warte auf Host</span>
      </div>
    </div>
  </div>
  <aside class="col">${card(spec, 1)}${side(spec, 1)}</aside>
</div></section>`;
}
