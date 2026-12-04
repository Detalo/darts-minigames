/* Einstellungsfenster – ein Ort fuer alle Schrauben aus config.js.

   Jeder Eintrag nennt nur den Pfad in der Konfiguration ("UI.flashMs"), die Art
   des Feldes und wann die Aenderung wirkt. Wer eine neue Stellschraube braucht,
   traegt sie in GROUPS ein – Formular, Speichern und Zuruecksetzen kommen von hier.

   effect:
     (leer)   gilt sofort, die Anzeige wird neu gezeichnet
     "board"  die Scheibe wird neu gezeichnet (Farben stecken im gezeichneten SVG)
     "game"   gilt ab dem naechsten Spiel (der laufende Stand bleibt, wie er ist)

   Gespeichert wird nur, was vom Standard abweicht – siehe config.js unten. */
import {
  PLAYERS, defaultSetting, getSetting, resetSettings,
  savedSettings, saveSettings, setSetting,
} from "../config.js";
import { $, esc } from "./dom.js";
import { play } from "./sound.js";
import { THEMES, applyAnim, applyTheme, themeOptions } from "./theme.js";

/* Feld-Kurzschreibweisen. */
const num = (path, label, min, max, step, unit, effect) =>
  ({ path, label, type: "num", min, max, step, unit, effect });
const col = (path, label, effect) => ({ path, label, type: "color", effect });
const chk = (path, label, effect) => ({ path, label, type: "check", effect });
const sel = (path, label, options, effect) => ({ path, label, type: "select", options, effect });
const cue = (key, label) => ({ path: "SOUND.cues." + key, label, type: "cue", key });
/* Eine Zeile, die nichts speichert, sondern etwas ausloest – der Aufrufer
   bekommt den Klick ueber hooks.onAction(key, knopf). */
const act = (key, label, button) => ({ key, label, button, type: "action" });

/* Eine Note ist [Hz, ab s, Dauer s, Wellenform, Lautstaerke, Glide-Hz, Vibrato].
   Gespeichert wird immer die volle Form; play() behandelt 0 und false wie "nicht da". */
const WAVES = ["sine", "triangle", "square", "sawtooth"];
const COLS = [
  { i: 0, head: "Hz", min: 20, max: 4000, step: 1 },
  { i: 1, head: "ab s", min: 0, max: 5, step: 0.01 },
  { i: 2, head: "Dauer s", min: 0.02, max: 5, step: 0.01 },
  { i: 3, head: "Form", wave: true },
  { i: 4, head: "laut", min: 0, max: 1, step: 0.01 },
  { i: 5, head: "Glide", min: 0, max: 4000, step: 1 },
  { i: 6, head: "Vib", flag: true },
];
const normNote = (n) => [
  Number(n[0]) || 0, Number(n[1]) || 0, Number(n[2]) || 0,
  n[3] || "sine", n[4] === undefined ? 0.2 : Number(n[4]), Number(n[5]) || 0, !!n[6],
];
const normCue = (notes) => (notes || []).map(normNote);
const sameCue = (a, b) => JSON.stringify(normCue(a)) === JSON.stringify(normCue(b));

export const GROUPS = [
  {
    title: "Design",
    hint: "Ein Design färbt auch die Scheibe und die beiden Spielerfarben – eigene "
      + "Farben weiter unten werden dabei überschrieben.",
    fields: [
      sel("UI.theme", "Design", themeOptions(), "board"),
      chk("UI.animations", "Bewegung und Animationen"),
    ],
  },
  {
    title: "Einblendungen",
    hint: "Wie lange die großen Meldungen über der Scheibe stehen bleiben.",
    fields: [
      num("UI.flashMs", "Spielerwechsel und Zwischenmeldungen", 500, 20000, 100, "ms"),
      num("UI.resultMs", "Schlussmeldung am Spielende", 500, 40000, 500, "ms"),
      num("UI.chatPopMs", "Eingehende Chatnachricht am Rand", 0, 60000, 500, "ms"),
    ],
  },
  {
    title: "Zoom auf den Treffer",
    hint: "Nach jedem erkannten Pfeil fährt die Scheibe kurz heran.",
    fields: [
      num("BOARD.zoom.hold", "Standzeit im Zoom", 0, 5000, 50, "ms"),
      num("BOARD.zoom.half", "Ausschnitt – kleiner heißt näher", 0.05, 1, 0.05, ""),
      num("BOARD.zoom.inMs", "Hineinfahren", 0, 2000, 20, "ms"),
      num("BOARD.zoom.outMs", "Herausfahren", 0, 2000, 20, "ms"),
    ],
  },
  {
    title: "Spielablauf",
    fields: [
      num("UI.dartsPerTurn", "Pfeile je Aufnahme", 1, 6, 1, "", "game"),
      num("UI.undoSteps", "Wie weit \"zurück\" reicht", 1, 200, 1, ""),
      num("UI.grabRadius", "Fangradius beim Verschieben eines Pfeils", 0.01, 0.25, 0.01, ""),
      num("UI.logLines", "Zeilen im Verlauf neben der Scheibe", 3, 40, 1, ""),
    ],
  },
  {
    title: "Ton",
    hint: "Ein Signal ist eine Folge von Noten – aufklappen zum Bearbeiten. Jede Änderung "
      + "wird gleich vorgespielt; dafür muss der Ton oben in der Leiste an sein (♫).",
    fields: [
      num("SOUND.volume", "Lautstärke", 0, 1, 0.05, ""),
      cue("hit", "Treffer"),
      cue("turn", "Aufnahme fertig / Spielerwechsel"),
      cue("win", "Sieg"),
      cue("hurt", "Treffer beim Gegner (Fightclub)"),
      cue("heal", "Heilung (Fightclub)"),
      cue("miss", "Daneben"),
      cue("chat", "Chatnachricht"),
    ],
  },
  {
    title: "Spielerfarben",
    fields: [
      col("PLAYERS.colors.0", "Spieler A"),
      col("PLAYERS.colors.1", "Spieler B"),
    ],
  },
  {
    title: "Scheibe",
    hint: "Die Farben stecken im gezeichneten Bild – es wird beim Ändern neu gebaut.",
    fields: [
      col("BOARD.colors.bg", "Hintergrund", "board"),
      col("BOARD.colors.singleDark", "Single dunkel", "board"),
      col("BOARD.colors.singleLight", "Single hell", "board"),
      col("BOARD.colors.ringDark", "Double/Triple dunkel", "board"),
      col("BOARD.colors.ringLight", "Double/Triple hell", "board"),
      col("BOARD.colors.bullOuter", "Bull außen", "board"),
      col("BOARD.colors.bullInner", "Bull innen", "board"),
      col("BOARD.colors.label", "Zahlen am Rand", "board"),
      col("BOARD.marker.fill", "Pfeil-Markierung"),
      col("BOARD.marker.ink", "Zahl in der Markierung"),
      num("BOARD.marker.r", "Größe der Markierung", 0.015, 0.09, 0.005, ""),
    ],
  },
  {
    title: "Standardwerte der Spielmodi",
    hint: "Gilt ab dem nächsten Spiel – das Startfenster des Spiels steht dann schon auf diesem Wert und lässt sich dort weiter einzeln umstellen.",
    fields: [
      sel("GAME.x01.start", "x01 – Startpunkte", [301, 501, 701, 1001], "game"),
      chk("GAME.x01.doubleOut", "x01 – Double-Out", "game"),
      sel("GAME.sperre.start", "Sperrzahl – Startpunkte", [301, 501, 701], "game"),
      chk("GAME.sperre.doubleOut", "Sperrzahl – Double-Out", "game"),
      sel("GAME.sperre.penalty", "Sperrzahl – Treffer auf die Sperrzahl",
        [["zero", "zählt nicht"], ["bust", "macht die Aufnahme kaputt"]], "game"),
      sel("GAME.golf.holes", "Golf – Löcher", [9, 18], "game"),
      num("GAME.golf.miss", "Golf – Punkte für ein verfehltes Loch", 1, 12, 1, "", "game"),
      sel("GAME.fight.lives", "Fightclub – Leben", [3, 5, 7, 10, 15], "game"),
      sel("GAME.fight.rotate", "Fightclub – Feldwechsel alle n Runden", [1, 2, 3, 5, 99], "game"),
      num("GAME.boccia.rounds", "Boccia – Runden", 1, 20, 1, "", "game"),
      sel("GAME.farbe.rounds", "Farbschlacht – Runden je Spieler", [2, 3, 4, 5], "game"),
      sel("GAME.erobern.rounds", "Eroberung – Runden je Spieler", [2, 3, 4], "game"),
      sel("GAME.tower.lives", "Turmverteidigung – Burgleben", [10, 15, 20, 30], "game"),
      sel("GAME.tower.winWave", "Turmverteidigung – Wellen bis zum Sieg", [10, 15, 20], "game"),
      sel("GAME.tower.difficulty", "Turmverteidigung – Schwierigkeit",
        [["easy", "Leicht"], ["medium", "Mittel"], ["hard", "Schwer"], ["hell", "Hölle"]], "game"),
      sel("GAME.ansage.target", "Ansage – Zielpunkte", [150, 250, 400, 600], "game"),
      chk("GAME.ansage.lock", "Ansage – getroffene Felder verbrennen", "game"),
      sel("GAME.finish.rounds", "Finish-Duell – Runden", [5, 10, 15, 20], "game"),
      sel("GAME.finish.range", "Finish-Duell – Finish-Bereich",
        [["doppel", "Doppel (2–40)"], ["standard", "Standard (41–98)"],
          ["gross", "Groß (99–170)"], ["gemischt", "Gemischt (2–170)"]], "game"),
      chk("GAME.finish.hint", "Finish-Duell – Weg auf der Scheibe vorschlagen", "game"),
    ],
  },
  {
    title: "Eigenes Spiel",
    hint: "Die Vorlage beschreibt einer KI die Plattform und lässt Platz für die eigene "
      + "Spielidee – kopieren, ausfüllen, abschicken.",
    fields: [act("prompt", "Prompt-Vorlage", "In die Zwischenablage")],
  },
];

const ALL = GROUPS.flatMap((g) => g.fields);
const fieldId = (path) => "set_" + path.replace(/\./g, "_");
const actId = (key) => "act_" + key;

/* Spielerfarben stehen auch im Stylesheet (Kartenrand, Aura, Tabellenkopf).
   Darum gehen sie zusaetzlich als CSS-Variablen an :root – einmal als Hex und
   einmal als "r,g,b" fuer die halbdurchsichtigen Stellen. */
export function applyPlayerColors() {
  PLAYERS.colors.forEach((hex, p) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
    document.documentElement.style.setProperty(`--p${p}`, hex);
    document.documentElement.style.setProperty(`--p${p}rgb`, rgb);
  });
}

/* ---------- Formular ---------- */
/* Ein Signal: zugeklappte Zeile mit Knoepfen, darin eine Zeile je Note. */
function cueHtml(f) {
  const notes = normCue(getSetting(f.path));
  const cell = (n, row, c) => {
    const a = `data-row="${row}" data-col="${c.i}"`;
    if (c.wave) return `<select ${a}>` + WAVES.map((w) =>
      `<option${w === n[3] ? " selected" : ""}>${w}</option>`).join("") + `</select>`;
    if (c.flag) return `<input type="checkbox" ${a}${n[6] ? " checked" : ""}>`;
    return `<input type="number" ${a} value="${n[c.i]}" min="${c.min}" max="${c.max}" step="${c.step}">`;
  };
  return `<details class="cueBox" id="${fieldId(f.path)}">` +
    `<summary><span>${esc(f.label)}</span><span class="cueBtns">` +
    `<button type="button" class="ghost icon" data-act="play" title="Probehören">▶</button>` +
    `<button type="button" class="ghost icon" data-act="add" title="Note anhängen">+</button>` +
    `<button type="button" class="ghost icon" data-act="del" title="Letzte Note löschen">−</button>` +
    `<button type="button" class="ghost icon" data-act="reset" title="Dieses Signal auf Standard">↺</button>` +
    `</span></summary><table class="cueTable"><tr>` +
    COLS.map((c) => `<th>${esc(c.head)}</th>`).join("") + `</tr>` +
    notes.map((n, row) => `<tr>` + COLS.map((c) => `<td>${cell(n, row, c)}</td>`).join("") + `</tr>`).join("") +
    `</table></details>`;
}

function fieldHtml(f, showBadge) {
  if (f.type === "cue") return cueHtml(f);
  if (f.type === "action") {                        // kein <label>: der Knopf soll allein reagieren
    return `<div class="setRow"><span>${esc(f.label)}</span>` +
      `<span class="setIn"><button type="button" id="${actId(f.key)}">${esc(f.button)}</button></span></div>`;
  }
  const id = fieldId(f.path), v = getSetting(f.path);
  const badge = !showBadge ? ""
    : f.effect === "board" ? `<em class="tag">Scheibe neu</em>`
    : f.effect === "game" ? `<em class="tag">ab nächstem Spiel</em>` : "";
  let input;
  if (f.type === "check") {
    input = `<input type="checkbox" id="${id}"${v ? " checked" : ""}>`;
  } else if (f.type === "color") {
    input = `<input type="color" id="${id}" value="${esc(v)}">`;
  } else if (f.type === "select") {
    input = `<select id="${id}">` + f.options.map((o) => {          // o = Wert oder [Wert, Text]
      const [val, text] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(val)}"${val == v ? " selected" : ""}>${esc(text)}</option>`;
    }).join("") + `</select>`;
  } else {
    input = `<input type="number" id="${id}" value="${v}" min="${f.min}" max="${f.max}" step="${f.step}">`;
  }
  return `<label class="setRow" title="Standard: ${esc(defaultSetting(f.path))}">` +
    `<span>${esc(f.label)}${badge}</span>` +
    `<span class="setIn">${input}<i>${esc(f.unit || "")}</i></span></label>`;   // <i> auch leer: haelt die Spalte gerade
}

function formHtml() {
  return GROUPS.map((g) => {
    // Haben alle Felder einer Gruppe dieselbe Wirkung, sagt das der Hinweis darueber –
    // dann bleibt das Abzeichen an jeder Zeile weg.
    const mixed = g.fields.some((f) => f.effect !== g.fields[0].effect);
    return `<section class="setGroup"><h3>${esc(g.title)}</h3>` +
      (g.hint ? `<p class="hint">${esc(g.hint)}</p>` : "") +
      g.fields.map((f) => fieldHtml(f, mixed)).join("") + `</section>`;
  }).join("");
}

/* Wert uebernehmen und nur sichern, was vom Standard abweicht. */
function persistPath(path, v, isCue) {
  setSetting(path, v);
  const map = savedSettings();
  const isDefault = isCue ? sameCue(v, defaultSetting(path)) : v === defaultSetting(path);
  if (isDefault) delete map[path]; else map[path] = v;
  saveSettings(map);
}
const persist = (f, v) => persistPath(f.path, v, f.type === "cue");

/* Die Farben des Designs uebernehmen, die nicht im Stylesheet stehen koennen:
   die gezeichnete Scheibe und die Spielerfarben. Wer danach einzelne Farben
   aendert, behaelt sie – bis zum naechsten Designwechsel. */
function adoptPalette(id) {
  const t = THEMES[id] || {};
  Object.entries(t.board || {}).forEach(([k, hex]) => persistPath("BOARD.colors." + k, hex));
  Object.entries(t.marker || {}).forEach(([k, hex]) => persistPath("BOARD.marker." + k, hex));
  (t.players || []).forEach((hex, p) => persistPath("PLAYERS.colors." + p, hex));
  applyPlayerColors();
}

/* Wert aus dem Feld holen und in den Grenzen halten. */
function readField(f, el) {
  if (f.type === "check") return el.checked;
  if (f.type === "color") return el.value;
  if (f.type === "select") return isNaN(Number(el.value)) ? el.value : Number(el.value);
  const v = Number(el.value);
  if (!isFinite(v)) return getSetting(f.path);
  return Math.min(f.max, Math.max(f.min, v));
}

/* ---------- Oeffentlich ---------- */
/* hooks: {onLive, onBoard} – vom Aufrufer, damit dieses Modul die Spiele nicht kennt. */
export function initSettings(hooks = {}) {
  const box = $("settingsBody");
  box.innerHTML = formHtml();
  applyTheme(getSetting("UI.theme"));
  applyAnim(getSetting("UI.animations"));
  applyPlayerColors();

  ALL.forEach((f) => {
    if (f.type === "cue") return wireCue(f);
    if (f.type === "action") {
      const b = $(actId(f.key));
      b.onclick = () => hooks.onAction && hooks.onAction(f.key, b);
      return;
    }
    const el = $(fieldId(f.path));
    const apply = () => {
      const v = readField(f, el);
      if (f.type !== "color" && f.type !== "check") el.value = v;   // Grenzen zurueckmelden
      persist(f, v);
      if (f.path.startsWith("PLAYERS.colors")) applyPlayerColors();
      if (f.path === "SOUND.volume") play("hit");
      if (f.path === "UI.animations") applyAnim(v);
      if (f.path === "UI.theme") {
        applyTheme(v);
        adoptPalette(v);
        initSettings(hooks);           // Formular zeigt jetzt die Farben des Designs
      }
      if (f.effect === "board") hooks.onBoard && hooks.onBoard();
      else hooks.onLive && hooks.onLive();
    };
    el.onchange = apply;
    if (f.type === "color") el.oninput = apply;
  });

  /* Ein Signal: Felder lesen, sichern, vorspielen. Die Knoepfe bauen die Zeilen
     danach neu auf, darum wird anschliessend frisch verdrahtet. */
  function wireCue(f) {
    const box = $(fieldId(f.path));
    const rows = () => [...box.querySelectorAll("tr")].slice(1);
    const readNotes = () => rows().map((tr) => normNote(COLS.map((c) => {
      const el = tr.querySelector(`[data-col="${c.i}"]`);
      return c.flag ? el.checked : c.wave ? el.value : Number(el.value);
    })));
    const rebuild = (notes) => {
      persist(f, notes);
      box.outerHTML = cueHtml(f);
      $(fieldId(f.path)).open = true;
      wireCue(f);
      play(f.key);
    };

    box.querySelectorAll("input,select").forEach((el) => {
      el.onchange = () => { persist(f, readNotes()); play(f.key); };
    });
    box.querySelectorAll("[data-act]").forEach((b) => {
      b.onclick = (ev) => {
        ev.preventDefault();                       // sonst klappt der Knopf das Signal zu
        const act = b.dataset.act;
        if (act === "play") return play(f.key);
        if (act === "reset") return rebuild(normCue(defaultSetting(f.path)));
        const notes = readNotes();
        if (act === "del") { if (notes.length > 1) notes.pop(); return rebuild(notes); }
        const last = notes[notes.length - 1] || [440, 0, 0.2, "sine", 0.25, 0, false];
        notes.push(normNote([last[0], +(last[1] + last[2] + 0.02).toFixed(2), last[2],
          last[3], last[4], 0, false]));
        rebuild(notes);
      };
    });
  }

  $("settingsReset").onclick = () => {
    resetSettings();
    initSettings(hooks);                 // Formular mit den Standardwerten neu aufbauen
    applyPlayerColors();
    hooks.onBoard && hooks.onBoard();
  };
}

export function openSettings() { $("settings").classList.add("show"); }
