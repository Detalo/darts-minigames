/* Zentrale Einstellungen der Darts-Plattform.
   Hier wird geschraubt – nicht im Spielcode. Jede Zahl, Farbe und jeder
   Standardwert steht genau einmal, alle Module lesen von hier.

   Was hier steht, sind die Standardwerte. Das Einstellungsfenster (core/settings.js)
   legt nur die Abweichungen davon im Browser ab; ganz unten in dieser Datei werden
   sie beim Laden wieder hineingeschrieben – noch bevor ein anderes Modul liest. */

/* ---------- Scheibe ---------- */
export const BOARD = {
  // Zahlen im Uhrzeigersinn, beginnend oben
  order: [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5],
  // Normierte Radien: 1.0 = Aussenkante Double
  r: { bull: 0.0374, obull: 0.0935, tIn: 0.582, tOut: 0.629, dIn: 0.953, dOut: 1.0 },
  mm: 170,            // 1.0 in Board-Koordinaten = 170 mm
  viewBox: 1.15,      // sichtbarer Rand um die Scheibe
  colors: {
    bg: "#0f1117",
    singleDark: "#1d1d1d", singleLight: "#e9dbb8",
    ringDark: "#c8202a",  ringLight: "#1e8f4e",
    label: "#8b93a7",
    bullOuter: "#1e8f4e", bullInner: "#c8202a",
  },
  marker: { r: 0.035, stroke: 0.012, font: 0.05, line: 0.008, ink: "#12141a", fill: "#ffffff" },
  zoom: { half: 0.3, hold: 900, inMs: 320, outMs: 420 },
};

/* ---------- Spieler ---------- */
export const PLAYERS = {
  colors: ["#4ea1ff", "#f0b429"],
  names: ["Spieler A", "Spieler B"],
  count: 2,
};

/* ---------- Bedienung / Anzeige ---------- */
export const UI = {
  defaultHost: "192.168.0.10:3180",
  pollMs: 350,           // Takt, in dem der Browser das Board direkt abfragt
  theme: "klassisch",    // Design – Liste in core/theme.js, Farben in style.css
  animations: true,      // Bewegung in der Oberflaeche
  dartsPerTurn: 3,       // Pfeile je Aufnahme
  flashMs: 4800,         // Dauer einer Einblendung (Spielerwechsel, Zwischenmeldungen)
  resultMs: 8000,        // Dauer der Schlussmeldung
  chatPopMs: 10000,      // wie lange eine eingehende Chatnachricht aufpoppt
  grabRadius: 0.06,      // Fangradius beim Verschieben eines Pfeils
  logLines: 12,
  undoSteps: 30,         // wie viele Aufnahmen der Knopf "zurueck" zurueckgehen kann
  good: "#3ecf7a", bad: "#ef4b4b", accent: "#ffb020",
};

/* ---------- Toene ----------
   Ein Ton ist [Frequenz, Startzeit s, Dauer s, Wellenform, Lautstaerke].
   Neue Signale einfach hier ergaenzen und mit play("name") abrufen. */
export const SOUND = {
  on: true,                       // Startwert, per Knopf umschaltbar
  volume: 1,                      // Gesamtlautstaerke 0 .. 1
  cues: {
    hit:   [[880, 0, 0.16, "triangle", 0.25, 220]],            // 6. Wert: Zielfrequenz (Glide)
    turn:  [[784, 0, 0.22, "triangle", 0.3], [1047, 0.15, 0.40, "triangle", 0.3]],
    win:   [[660, 0, 0.14], [880, 0.12, 0.14], [1175, 0.24, 0.42]],
    hurt:  [[233, 0.14, 0.18, "sawtooth", 0.26], [155, 0.28, 0.34, "sawtooth", 0.26]],
    heal:  [[523, 0.14, 0.14, "sine", 0.22], [784, 0.25, 0.14, "sine", 0.22], [1047, 0.36, 0.30, "sine", 0.22]],
    // Kurzes Klopfen, wenn eine Chatnachricht ankommt – leise, es spielt ja
    // jemand. Nur fremde Nachrichten klopfen, die eigenen nicht.
    chat:  [[660, 0, 0.07, "sine", 0.14], [880, 0.07, 0.10, "sine", 0.14]],
    // "Maep-maep-maeaeaep" fuer einen Wurf neben die Scheibe
    miss:  [[233.1, 0, 0.20, "sawtooth", 0.2, 219.1], [207.7, 0.22, 0.20, "sawtooth", 0.2, 195.2],
            [185.0, 0.44, 0.65, "sawtooth", 0.2, 173.9, true]],   // 7. Wert: Vibrato
  },
};

/* ---------- Standardwerte der Spielmodi ----------
   Jeder Schluessel landet automatisch im Spielzustand (this.g). Was hier steht,
   kann ein Setup-Feld im Spiel ueberschreiben. */
export const GAME = {
  x01:     { start: 501, doubleOut: true },
  sperre:  { start: 501, doubleOut: true, penalty: "zero" },
  boccia:  { rounds: 10, targetMax: 0.9 },
  farbe:   { rounds: 3, blobR: 0.2, px: 400, blobPoints: 40, opacity: 0.72 },
  erobern: { rounds: 3, px: 300, opacity: 0.62 },
  fight:   { lives: 5, rotate: 2, fieldOpacity: 0.5 },
  golf:    { holes: 18, miss: 7 },
  tower:   { lives: 20, winWave: 15, difficulty: "medium" },
  ansage:  { target: 250, lock: true },
  finish:  { rounds: 10, range: "standard", hint: true },
};

/* ---------- Gespeicherte Abweichungen ----------
   Das Einstellungsfenster speichert {"UI.flashMs": 6000, ...} unter STORE_KEY.
   Weil das hier ganz unten passiert – und config.js das erste Modul ist, das jedes
   andere laedt – gelten die Werte auch dort, wo ein Modul sie nur einmal liest. */
export const STORE_KEY = "darts.settings";

const ROOTS = { BOARD, PLAYERS, UI, SOUND, GAME };
const DEFAULTS = JSON.parse(JSON.stringify(ROOTS));   // Stand vor allen Abweichungen

/* "BOARD.colors.bg" -> {o: BOARD.colors, k: "bg"}; auch Zahlen als Pfadstueck
   ("PLAYERS.colors.0") funktionieren, Arrays sind hier nichts Besonderes. */
function ref(root, path) {
  const k = String(path).split(".");
  let o = root;
  for (let i = 0; i < k.length - 1 && o; i++) o = o[k[i]];
  return o && k[k.length - 1] in o ? { o, k: k[k.length - 1] } : null;
}

export function getSetting(path) { const r = ref(ROOTS, path); return r ? r.o[r.k] : undefined; }
export function defaultSetting(path) { const r = ref(DEFAULTS, path); return r ? r.o[r.k] : undefined; }
export function setSetting(path, v) { const r = ref(ROOTS, path); if (r) r.o[r.k] = v; }

export function savedSettings() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
}
export function saveSettings(map) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(map)); } catch (e) { /* voll / privat */ }
}
/* Alles auf die Werte oben zuruecksetzen. */
export function resetSettings() {
  Object.keys(savedSettings()).forEach((p) => setSetting(p, defaultSetting(p)));
  saveSettings({});
}

for (const [path, v] of Object.entries(savedSettings())) setSetting(path, v);
