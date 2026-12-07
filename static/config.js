/* Central settings of the darts platform.
   Tune things here – not in the game code. Every number, colour and
   default value appears exactly once, and every module reads from here.

   What is here are the defaults. The settings window (core/settings.js) only
   stores the deviations from them in the browser; at the very bottom of this file
   they are written back in on load – before any other module reads them. */

/* ---------- Board ---------- */
export const BOARD = {
  // Numbers clockwise, starting at the top
  order: [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5],
  // Normalised radii: 1.0 = outer edge of the double
  r: { bull: 0.0374, obull: 0.0935, tIn: 0.582, tOut: 0.629, dIn: 0.953, dOut: 1.0 },
  mm: 170,            // 1.0 in board coordinates = 170 mm
  viewBox: 1.15,      // visible margin around the board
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

/* ---------- Players ---------- */
/* Up to four players. count is the default for a game at one board;
   online, the host sets the number by handing out seats in the lobby.
   Colours C and D are chosen to stand out from the board (red, green,
   black, beige), from A and B and from the dark blue of the burnt
   segments in "Call Shot". */
export const PLAYERS = {
  colors: ["#4ea1ff", "#f0b429", "#e05ad8", "#34d1bf"],
  names: ["Player A", "Player B", "Player C", "Player D"],
  count: 2,
  max: 4,
};

/* ---------- Controls / display ---------- */
export const UI = {
  defaultHost: "192.168.0.10:3180",
  pollMs: 350,           // interval at which the browser polls the board directly
  theme: "classic",    // theme – list in core/theme.js, colours in style.css
  animations: true,      // motion in the interface
  wakeLock: true,        // keep the screen on while a game is open (core/awake.js)
  dartsPerTurn: 3,       // darts per visit
  flashMs: 4800,         // how long an overlay stays (player change, interim messages)
  resultMs: 8000,        // how long the final message stays
  chatPopMs: 10000,      // how long an incoming chat message pops up
  grabRadius: 0.06,      // grab radius when moving a dart
  logLines: 12,
  logKeep: 60,           // entries a game log keeps at most (the "all" view shows them)
  undoSteps: 30,         // how many visits the "Undo" button can go back
  good: "#3ecf7a", bad: "#ef4b4b", accent: "#ffb020",
};

/* ---------- Sounds ----------
   A note is [frequency, start time s, duration s, waveform, volume].
   Add new cues here and play them with play("name"). */
export const SOUND = {
  on: true,                       // initial value, toggled by a button
  volume: 1,                      // master volume 0 .. 1
  cues: {
    hit:   [[880, 0, 0.16, "triangle", 0.25, 220]],            // 6th value: target frequency (glide)
    turn:  [[784, 0, 0.22, "triangle", 0.3], [1047, 0.15, 0.40, "triangle", 0.3]],
    win:   [[660, 0, 0.14], [880, 0.12, 0.14], [1175, 0.24, 0.42]],
    hurt:  [[233, 0.14, 0.18, "sawtooth", 0.26], [155, 0.28, 0.34, "sawtooth", 0.26]],
    heal:  [[523, 0.14, 0.14, "sine", 0.22], [784, 0.25, 0.14, "sine", 0.22], [1047, 0.36, 0.30, "sine", 0.22]],
    // A short knock when a chat message arrives – quiet, someone is playing
    // after all. Only other people's messages knock, not your own.
    chat:  [[660, 0, 0.07, "sine", 0.14], [880, 0.07, 0.10, "sine", 0.14]],
    // "Wah-wah-waaah" for a throw that misses the board
    miss:  [[233.1, 0, 0.20, "sawtooth", 0.2, 219.1], [207.7, 0.22, 0.20, "sawtooth", 0.2, 195.2],
            [185.0, 0.44, 0.65, "sawtooth", 0.2, 173.9, true]],   // 7th value: vibrato
  },
};

/* ---------- Game mode defaults ----------
   Every key lands in the game state (this.g) automatically. A setup field in
   the game can override what is set here. */
export const GAME = {
  x01:     { start: 501, doubleOut: true },
  lockout:  { start: 501, doubleOut: true, penalty: "zero" },
  boccia:  { rounds: 10, targetMax: 0.9 },
  paint:   { rounds: 3, blobR: 0.2, px: 400, blobPoints: 40, opacity: 0.72 },
  conquest: { rounds: 3, px: 300, opacity: 0.62 },
  fight:   { lives: 5, rotate: 2, fieldOpacity: 0.5 },
  golf:    { holes: 18, miss: 7 },
  tower:   { lives: 20, winWave: 15, difficulty: "medium" },
  callshot:  { target: 250, lock: true },
  finish:  { rounds: 10, range: "standard", hint: true },
  blockparty: { cycleMs: 2500 },
  zombies: { speed: "normal", horde: 20, lives: 10 },
  kaiju:   { floors: 5, rounds: 8 },
  bubbles: { limit: 30, rounds: 5 },
  bomb:    { level: "easy", secs: 25, lives: 3, rounds: 5 },
  quiz:    { secs: 25, rounds: 5 },
  tugofwar:{ goal: 250, rounds: 7 },
  campaign: { rounds: 8, level: "easy" },
  billiards: { level: "easy" },
  horserace: { goal: 15, level: "easy" },
  testmatch:{ wickets: 10 },
  vault:   { safe: "bank", rounds: 8 },
  highscore:{ rounds: 10 },
  clock:   { jump: false, bull: false, level: "easy" },
  connect4: { level: "easy" },
  shanghai:{ rounds: 7 },
  tictactoe: { legs: 2, level: "medium" },
};

/* ---------- Saved deviations ----------
   The settings window stores {"UI.flashMs": 6000, ...} under STORE_KEY.
   Because that happens down here – and config.js is the first module every
   other one loads – the values also apply where a module reads them only once. */
export const STORE_KEY = "darts.settings";

const ROOTS = { BOARD, PLAYERS, UI, SOUND, GAME };
const DEFAULTS = JSON.parse(JSON.stringify(ROOTS));   // state before any deviations

/* "BOARD.colors.bg" -> {o: BOARD.colors, k: "bg"}; numbers work as path segments
   too ("PLAYERS.colors.0"), arrays are nothing special here. */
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
  try { localStorage.setItem(STORE_KEY, JSON.stringify(map)); } catch (e) { /* full / private mode */ }
}
/* Reset everything to the values above. */
export function resetSettings() {
  Object.keys(savedSettings()).forEach((p) => setSetting(p, defaultSetting(p)));
  saveSettings({});
}

for (const [path, v] of Object.entries(savedSettings())) setSetting(path, v);
